import { settlementDate, toMilliOdds } from '@stakehouse/core';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin } from '../auth.ts';
import { config } from '../config.ts';
import { transaction } from '../db.ts';
import { ApiError, parse } from '../http.ts';
import { loadFixtures } from './fixtures.ts';

const Odds = z.number().gt(1).lt(1000);

const CreateFixture = z.object({
  home: z.string().trim().min(1).max(60),
  away: z.string().trim().min(1).max(60),
  kickoff: z.iso.datetime().optional(),
  odds: z.object({ home: Odds, draw: Odds, away: Odds }),
});

const Settle = z.object({
  result: z.enum(['home', 'draw', 'away']),
  /** When the result was confirmed. Defaults to now; lets tests pin the clock. */
  settledAt: z.iso.datetime().optional(),
});

export function adminRoutes(app: FastifyInstance): void {
  app.post('/api/admin/fixtures', { preHandler: requireAdmin }, async (request, reply) => {
    const input = parse(CreateFixture, request.body);
    const kickoff = input.kickoff ? new Date(input.kickoff) : new Date(Date.now() + 86_400_000);
    const fixture = await transaction(async (client) => {
      const { rows } = await client.query<{ id: number }>(
        'INSERT INTO fixtures (home, away, kickoff) VALUES ($1, $2, $3) RETURNING id',
        [input.home, input.away, kickoff],
      );
      const id = rows[0]?.id;
      for (const outcome of ['home', 'draw', 'away'] as const) {
        await client.query(
          'INSERT INTO selections (fixture_id, outcome, odds_milli) VALUES ($1, $2, $3)',
          [id, outcome, toMilliOdds(input.odds[outcome])],
        );
      }
      return (await loadFixtures(client, 'f.id = $1', [id]))[0];
    });
    return reply.status(201).send(fixture);
  });

  /**
   * Settles a fixture: marks every leg on it won or lost, then settles each bet whose
   * outcome is now known. A lost leg loses the bet at once; a bet is won only when every
   * leg has won, and its payout is credited to the ledger.
   */
  app.post<{ Params: { id: string } }>(
    '/api/admin/fixtures/:id/settle',
    { preHandler: requireAdmin },
    async (request) => {
      const fixtureId = Number(request.params.id);
      const input = parse(Settle, request.body);
      const settledAt = input.settledAt ? new Date(input.settledAt) : new Date();
      const bookedOn = settlementDate(settledAt, config.serverTimeZone);

      return transaction(async (client) => {
        const { rows } = await client.query<{ status: string }>(
          'SELECT status FROM fixtures WHERE id = $1 FOR UPDATE',
          [fixtureId],
        );
        if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'No such fixture');
        if (rows[0].status !== 'open') {
          throw new ApiError(409, 'ALREADY_SETTLED', 'This fixture has already been settled');
        }

        await client.query(
          "UPDATE fixtures SET status = 'settled', result = $2, settled_at = $3 WHERE id = $1",
          [fixtureId, input.result, settledAt],
        );
        await client.query(
          `UPDATE bet_legs l SET result = CASE WHEN s.outcome = $2 THEN 'won' ELSE 'lost' END
             FROM selections s WHERE s.id = l.selection_id AND l.fixture_id = $1`,
          [fixtureId, input.result],
        );

        // Lock the open bets on this fixture first (FOR UPDATE can't sit on a GROUP BY).
        await client.query(
          `SELECT id FROM bets WHERE status = 'open'
              AND id IN (SELECT bet_id FROM bet_legs WHERE fixture_id = $1) FOR UPDATE`,
          [fixtureId],
        );
        const { rows: bets } = await client.query<{
          id: number;
          user_id: number;
          potential_payout: number;
          lost: number;
          pending: number;
        }>(
          `SELECT b.id, b.user_id, b.potential_payout,
                  COUNT(*) FILTER (WHERE l.result = 'lost')::INT AS lost,
                  COUNT(*) FILTER (WHERE l.result = 'pending')::INT AS pending
             FROM bets b JOIN bet_legs l ON l.bet_id = b.id
            WHERE b.status = 'open' AND b.id IN (SELECT bet_id FROM bet_legs WHERE fixture_id = $1)
            GROUP BY b.id`,
          [fixtureId],
        );

        let won = 0;
        let lost = 0;
        for (const bet of bets) {
          if (bet.lost > 0) {
            lost++;
            await client.query(
              "UPDATE bets SET status = 'lost', settled_at = $2, settlement_date = $3 WHERE id = $1",
              [bet.id, settledAt, bookedOn],
            );
          } else if (bet.pending === 0) {
            won++;
            await client.query(
              "UPDATE bets SET status = 'won', settled_at = $2, settlement_date = $3 WHERE id = $1",
              [bet.id, settledAt, bookedOn],
            );
            await client.query(
              `INSERT INTO ledger (user_id, type, amount, reference, business_date)
               VALUES ($1, 'payout', $2, $3, $4)`,
              [bet.user_id, bet.potential_payout, `bet:${String(bet.id)}`, bookedOn],
            );
          }
        }
        return { fixtureId, result: input.result, settlementDate: bookedOn, won, lost };
      });
    },
  );
}

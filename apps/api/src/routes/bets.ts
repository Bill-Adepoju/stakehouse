import {
  bug,
  businessDate,
  checkStake,
  combinedOdds,
  MAX_SELECTIONS,
  MAX_STAKE,
  potentialPayout,
} from '@stakehouse/core';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { requireUser } from '../auth.ts';
import { balanceOf, lockUser, pool, transaction } from '../db.ts';
import { ApiError, idempotencyKey, parse } from '../http.ts';
import { assertNotExcluded } from './account.ts';

const PlaceBet = z.object({
  stake: z.number().int(),
  selectionIds: z.array(z.number().int().positive()).min(1).max(MAX_SELECTIONS),
});

/** Stake rules. Bug "negative-stake-api": the API only checks the upper bound. */
function validateStake(stake: number): void {
  if (bug('negative-stake-api')) {
    if (stake > MAX_STAKE) throw new ApiError(422, 'STAKE_TOO_LARGE', 'Stake is above the maximum');
    return;
  }
  const check = checkStake(stake);
  if (!check.ok) {
    const code = check.reason === 'too-large' ? 'STAKE_TOO_LARGE' : 'STAKE_TOO_SMALL';
    throw new ApiError(422, code, 'Stake must be at least ₦1 and at most ₦1,000,000');
  }
}

async function betById(db: pg.PoolClient | pg.Pool, betId: number) {
  const { rows } = await db.query(
    `SELECT b.id, b.stake, b.combined_odds AS "combinedOdds", b.potential_payout AS "potentialPayout",
            b.status, b.placed_at AS "placedAt", b.settled_at AS "settledAt",
            b.settlement_date AS "settlementDate",
            json_agg(json_build_object('selectionId', l.selection_id, 'fixtureId', l.fixture_id,
                     'odds', l.odds_milli, 'result', l.result,
                     'outcome', s.outcome, 'home', f.home, 'away', f.away) ORDER BY l.selection_id) AS legs
       FROM bets b JOIN bet_legs l ON l.bet_id = b.id
       JOIN selections s ON s.id = l.selection_id JOIN fixtures f ON f.id = l.fixture_id
      WHERE b.id = $1 GROUP BY b.id`,
    [betId],
  );
  return rows[0] as Record<string, unknown>;
}

export function betRoutes(app: FastifyInstance): void {
  app.post('/api/bets', { preHandler: requireUser }, async (request, reply) => {
    const key = idempotencyKey(request);
    const input = parse(PlaceBet, request.body);
    validateStake(input.stake);

    const result = await transaction(async (client) => {
      await lockUser(client, request.userId);

      // Bug "bet-double-submit": ignores the Idempotency-Key, so a retried or
      // double-clicked submission places the same bet twice.
      const storedKey = bug('bet-double-submit') ? null : key;
      if (storedKey) {
        const { rows } = await client.query<{ id: number }>(
          'SELECT id FROM bets WHERE user_id = $1 AND idempotency_key = $2',
          [request.userId, storedKey],
        );
        if (rows[0]) return { replayed: true, bet: await betById(client, rows[0].id) };
      }

      await assertNotExcluded(client, request.userId);

      const ids = [...new Set(input.selectionIds)];
      const { rows: legs } = await client.query<{
        id: number;
        fixture_id: number;
        odds_milli: number;
      }>(
        `SELECT s.id, s.fixture_id, s.odds_milli FROM selections s JOIN fixtures f ON f.id = s.fixture_id
          WHERE s.id = ANY($1::BIGINT[]) AND f.status = 'open' AND f.kickoff > now()`,
        [ids],
      );
      if (legs.length !== input.selectionIds.length) {
        throw new ApiError(
          422,
          'SELECTION_UNAVAILABLE',
          'A selection is unknown, repeated or closed',
        );
      }
      if (new Set(legs.map((l) => l.fixture_id)).size !== legs.length) {
        throw new ApiError(422, 'SAME_FIXTURE', 'An accumulator can include each match only once');
      }
      if ((await balanceOf(client, request.userId)) < input.stake) {
        throw new ApiError(422, 'INSUFFICIENT_FUNDS', 'Your balance is too low for this stake');
      }

      const odds = legs.map((l) => l.odds_milli);
      const { rows: bets } = await client.query<{ id: number }>(
        `INSERT INTO bets (user_id, stake, combined_odds, potential_payout, idempotency_key)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          request.userId,
          input.stake,
          combinedOdds(odds),
          potentialPayout(input.stake, odds),
          storedKey,
        ],
      );
      const betId = bets[0]?.id ?? 0;
      for (const leg of legs) {
        await client.query(
          'INSERT INTO bet_legs (bet_id, selection_id, fixture_id, odds_milli) VALUES ($1, $2, $3, $4)',
          [betId, leg.id, leg.fixture_id, leg.odds_milli],
        );
      }
      await client.query(
        `INSERT INTO ledger (user_id, type, amount, reference, business_date)
         VALUES ($1, 'stake', $2, $3, $4)`,
        [request.userId, -input.stake, `bet:${String(betId)}`, businessDate(new Date())],
      );
      return { replayed: false, bet: await betById(client, betId) };
    });

    return reply.status(result.replayed ? 200 : 201).send(result.bet);
  });

  app.get('/api/bets', { preHandler: requireUser }, async (request) => {
    const { rows } = await pool.query<{ id: number }>(
      'SELECT id FROM bets WHERE user_id = $1 ORDER BY id DESC LIMIT 100',
      [request.userId],
    );
    return Promise.all(rows.map((r) => betById(pool, r.id)));
  });
}

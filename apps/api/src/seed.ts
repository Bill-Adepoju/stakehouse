/**
 * Seeds the odds list with upcoming football fixtures (only if there are none yet).
 * Odds like 1.833 and 2.375 are deliberate: they are where per-leg rounding goes wrong.
 */
import { toMilliOdds } from '@stakehouse/core';
import { pool, transaction } from './db.ts';

type Odds = [home: number, draw: number, away: number];

export const SEED_FIXTURES: { home: string; away: string; inHours: number; odds: Odds }[] = [
  { home: 'Lagos Lions', away: 'Abuja Eagles', inHours: 26, odds: [1.833, 3.4, 4.25] },
  { home: 'Kano Pillars', away: 'Enugu Rangers', inHours: 28, odds: [2.375, 3.1, 2.9] },
  { home: 'Ibadan Hawks', away: 'Port Harcourt Sharks', inHours: 30, odds: [1.909, 3.25, 3.8] },
  { home: 'Benin Royals', away: 'Kaduna United', inHours: 50, odds: [2.15, 3.0, 3.2] },
  { home: 'Jos Highlanders', away: 'Calabar Tide', inHours: 52, odds: [1.444, 4.0, 6.5] },
  { home: 'Owerri Stars', away: 'Akure Sunshine', inHours: 74, odds: [2.625, 3.2, 2.55] },
];

const OUTCOMES = ['home', 'draw', 'away'] as const;

export async function seed(): Promise<number> {
  const { rows } = await pool.query<{ count: number }>(
    'SELECT COUNT(*)::INT AS count FROM fixtures',
  );
  if ((rows[0]?.count ?? 0) > 0) return 0;

  await transaction(async (client) => {
    for (const f of SEED_FIXTURES) {
      const kickoff = new Date(Date.now() + f.inHours * 3_600_000);
      const { rows: inserted } = await client.query<{ id: number }>(
        'INSERT INTO fixtures (home, away, kickoff) VALUES ($1, $2, $3) RETURNING id',
        [f.home, f.away, kickoff],
      );
      const fixtureId = inserted[0]?.id;
      for (const [i, outcome] of OUTCOMES.entries()) {
        await client.query(
          'INSERT INTO selections (fixture_id, outcome, odds_milli) VALUES ($1, $2, $3)',
          [fixtureId, outcome, toMilliOdds(f.odds[i] ?? 2)],
        );
      }
    }
  });
  return SEED_FIXTURES.length;
}

if (import.meta.main) {
  const count = await seed();
  console.log(count ? `seeded ${String(count)} fixtures` : 'fixtures already present');
  await pool.end();
}

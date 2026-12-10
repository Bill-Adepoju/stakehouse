import type { FastifyInstance } from 'fastify';
import type { Db } from '../db.ts';
import { pool } from '../db.ts';

export interface FixtureView {
  id: number;
  home: string;
  away: string;
  kickoff: string;
  status: 'open' | 'settled';
  result: 'home' | 'draw' | 'away' | null;
  selections: { id: number; outcome: 'home' | 'draw' | 'away'; odds: number }[];
}

/** Fixtures with their selections; odds are integer thousandths (1833 = 1.833). */
export async function loadFixtures(db: Db, where = "f.status = 'open'", params: unknown[] = []) {
  const { rows } = await db.query<{
    id: number;
    home: string;
    away: string;
    kickoff: Date;
    status: 'open' | 'settled';
    result: FixtureView['result'];
    selections: FixtureView['selections'];
  }>(
    `SELECT f.id, f.home, f.away, f.kickoff, f.status, f.result,
            json_agg(json_build_object('id', s.id, 'outcome', s.outcome, 'odds', s.odds_milli)
                     ORDER BY array_position(ARRAY['home','draw','away'], s.outcome)) AS selections
       FROM fixtures f JOIN selections s ON s.fixture_id = f.id
      WHERE ${where}
      GROUP BY f.id ORDER BY f.kickoff, f.id`,
    params,
  );
  return rows.map((r): FixtureView => ({ ...r, kickoff: r.kickoff.toISOString() }));
}

export function fixtureRoutes(app: FastifyInstance): void {
  app.get('/api/fixtures', () => loadFixtures(pool, "f.status = 'open' AND f.kickoff > now()"));
}

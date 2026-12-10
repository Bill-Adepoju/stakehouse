import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.ts';
import type { Db } from '../db.ts';
import { pool } from '../db.ts';
import { ApiError, parse } from '../http.ts';

const DepositLimit = z.object({
  dailyLimit: z.number().int().positive().nullable(),
});

const SelfExclusion = z.object({
  days: z.number().int().min(1).max(365),
});

/** Responsible gaming: a self-excluded player can't bet or deposit until it ends. */
export async function assertNotExcluded(db: Db, userId: number): Promise<void> {
  const { rows } = await db.query<{ excluded_until: Date | null }>(
    'SELECT excluded_until FROM users WHERE id = $1',
    [userId],
  );
  const until = rows[0]?.excluded_until;
  if (until && until > new Date()) {
    throw new ApiError(403, 'SELF_EXCLUDED', `You are self-excluded until ${until.toISOString()}`);
  }
}

export function accountRoutes(app: FastifyInstance): void {
  app.put('/api/account/deposit-limit', { preHandler: requireUser }, async (request) => {
    const { dailyLimit } = parse(DepositLimit, request.body);
    await pool.query('UPDATE users SET daily_deposit_limit = $2 WHERE id = $1', [
      request.userId,
      dailyLimit,
    ]);
    return { dailyDepositLimit: dailyLimit };
  });

  app.post('/api/account/self-exclusion', { preHandler: requireUser }, async (request) => {
    const { days } = parse(SelfExclusion, request.body);
    // GREATEST: a new, shorter exclusion can never cut an existing one short.
    const { rows } = await pool.query<{ excluded_until: Date }>(
      `UPDATE users SET excluded_until = GREATEST(COALESCE(excluded_until, now()), now() + make_interval(days => $2))
        WHERE id = $1 RETURNING excluded_until`,
      [request.userId, days],
    );
    return { excludedUntil: rows[0]?.excluded_until.toISOString() };
  });
}

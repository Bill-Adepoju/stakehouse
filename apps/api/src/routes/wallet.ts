import { businessDate, MIN_DEPOSIT, withinDailyLimit } from '@stakehouse/core';
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { requireUser } from '../auth.ts';
import { config } from '../config.ts';
import { balanceOf, lockUser, pool, transaction } from '../db.ts';
import { ApiError, idempotencyKey, parse } from '../http.ts';
import { assertNotExcluded } from './account.ts';

const Amount = z.object({ amount: z.number().int().positive() });

const DEPOSIT_COLUMNS = `id, amount, status, business_date AS "businessDate",
  created_at AS "createdAt", completed_at AS "completedAt"`;

interface Deposit {
  id: number;
  amount: number;
  status: 'pending' | 'succeeded' | 'failed';
}

async function depositById(db: pg.Pool | pg.PoolClient, userId: number, id: number) {
  const { rows } = await db.query<Deposit>(
    `SELECT ${DEPOSIT_COLUMNS} FROM deposits WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  return rows[0];
}

/** Asks the payment provider to charge the player; it confirms later through the webhook. */
async function requestCharge(deposit: Deposit): Promise<void> {
  const res = await fetch(`${config.paymentsUrl}/charges`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reference: String(deposit.id),
      amount: deposit.amount,
      callbackUrl: config.webhookUrl,
    }),
  });
  if (!res.ok) throw new Error(`Payment provider answered ${String(res.status)}`);
}

export function walletRoutes(app: FastifyInstance): void {
  app.get('/api/wallet', { preHandler: requireUser }, async (request) => ({
    balance: await balanceOf(pool, request.userId),
  }));

  app.get('/api/wallet/transactions', { preHandler: requireUser }, async (request) => {
    const { rows } = await pool.query<{
      id: number;
      type: 'deposit' | 'withdrawal' | 'stake' | 'payout';
      amount: number;
      reference: string;
      businessDate: string;
      createdAt: Date;
    }>(
      `SELECT id, type, amount, reference, business_date AS "businessDate", created_at AS "createdAt"
         FROM ledger WHERE user_id = $1 ORDER BY id DESC LIMIT 100`,
      [request.userId],
    );
    return rows;
  });

  app.post('/api/wallet/deposits', { preHandler: requireUser }, async (request, reply) => {
    const key = idempotencyKey(request);
    const { amount } = parse(Amount, request.body);
    if (amount < MIN_DEPOSIT) {
      throw new ApiError(422, 'DEPOSIT_TOO_SMALL', 'The minimum deposit is ₦100');
    }

    const outcome = await transaction(async (client) => {
      await lockUser(client, request.userId);
      const { rows: existing } = await client.query<{ id: number }>(
        'SELECT id FROM deposits WHERE user_id = $1 AND idempotency_key = $2',
        [request.userId, key],
      );
      if (existing[0]) {
        return {
          replayed: true,
          deposit: await depositById(client, request.userId, existing[0].id),
        };
      }

      await assertNotExcluded(client, request.userId);

      const today = businessDate(new Date());
      const { rows: limits } = await client.query<{ limit: number | null; today: number }>(
        `SELECT u.daily_deposit_limit AS "limit",
                COALESCE((SELECT SUM(d.amount) FROM deposits d WHERE d.user_id = u.id
                  AND d.business_date = $2 AND d.status IN ('pending', 'succeeded')), 0)::BIGINT AS today
           FROM users u WHERE u.id = $1`,
        [request.userId, today],
      );
      const { limit = null, today: depositedToday = 0 } = limits[0] ?? {};
      if (!withinDailyLimit(amount, depositedToday, limit)) {
        throw new ApiError(
          422,
          'DAILY_LIMIT_EXCEEDED',
          'This deposit would exceed your daily limit',
          {
            dailyLimit: limit,
            depositedToday,
            remaining: Math.max(0, (limit ?? 0) - depositedToday),
          },
        );
      }

      const { rows } = await client.query<Deposit>(
        `INSERT INTO deposits (user_id, amount, idempotency_key, business_date)
         VALUES ($1, $2, $3, $4) RETURNING ${DEPOSIT_COLUMNS}`,
        [request.userId, amount, key, today],
      );
      return { replayed: false, deposit: rows[0] };
    });

    const deposit = outcome.deposit;
    if (!deposit) throw new ApiError(500, 'INTERNAL', 'Deposit was not recorded');
    if (outcome.replayed) return reply.status(200).send(deposit);

    try {
      await requestCharge(deposit);
    } catch (error) {
      request.log.error(error);
      await pool.query(
        "UPDATE deposits SET status = 'failed', completed_at = now() WHERE id = $1",
        [deposit.id],
      );
      throw new ApiError(
        502,
        'PAYMENT_PROVIDER_UNAVAILABLE',
        'The payment provider is unavailable',
      );
    }
    return reply.status(202).send(deposit);
  });

  app.get<{ Params: { id: string } }>(
    '/api/wallet/deposits/:id',
    { preHandler: requireUser },
    async (request) => {
      const deposit = await depositById(pool, request.userId, Number(request.params.id));
      if (!deposit) throw new ApiError(404, 'NOT_FOUND', 'No such deposit');
      return deposit;
    },
  );

  app.post('/api/wallet/withdrawals', { preHandler: requireUser }, async (request, reply) => {
    const { amount } = parse(Amount, request.body);
    const result = await transaction(async (client) => {
      await lockUser(client, request.userId);
      const balance = await balanceOf(client, request.userId);
      if (balance < amount) {
        throw new ApiError(422, 'INSUFFICIENT_FUNDS', 'You cannot withdraw more than your balance');
      }
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO ledger (user_id, type, amount, reference, business_date)
         VALUES ($1, 'withdrawal', $2, 'withdrawal', $3) RETURNING id`,
        [request.userId, -amount, businessDate(new Date())],
      );
      return { id: rows[0]?.id, amount, balance: balance - amount };
    });
    return reply.status(201).send(result);
  });
}

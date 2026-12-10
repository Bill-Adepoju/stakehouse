import { createHmac, timingSafeEqual } from 'node:crypto';
import { businessDate } from '@stakehouse/core';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import { transaction } from '../db.ts';
import { ApiError, parse } from '../http.ts';

const PaymentEvent = z.object({
  reference: z.string(),
  status: z.enum(['succeeded', 'failed']),
  amount: z.number().int().positive(),
});

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
  }
}

/** Signature is HMAC-SHA256 of the exact raw body, sent as `X-Signature: sha256=<hex>`. */
export function sign(body: string, secret = config.webhookSecret): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

function verify(request: FastifyRequest): void {
  const given = Buffer.from(String(request.headers['x-signature'] ?? ''));
  const expected = Buffer.from(sign(request.rawBody ?? ''));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new ApiError(401, 'BAD_SIGNATURE', 'Webhook signature does not match');
  }
}

export function webhookRoutes(app: FastifyInstance): void {
  app.post('/api/webhooks/payments', async (request, reply) => {
    verify(request);
    const event = parse(PaymentEvent, request.body);

    await transaction(async (client) => {
      const { rows } = await client.query<{
        id: number;
        user_id: number;
        amount: number;
        status: string;
      }>('SELECT id, user_id, amount, status FROM deposits WHERE id = $1 FOR UPDATE', [
        Number(event.reference),
      ]);
      const deposit = rows[0];
      if (!deposit) throw new ApiError(404, 'NOT_FOUND', 'Unknown deposit reference');
      // Providers retry webhooks. Only the first event for a deposit changes anything.
      if (deposit.status !== 'pending') return;
      if (deposit.amount !== event.amount) {
        throw new ApiError(422, 'AMOUNT_MISMATCH', 'Webhook amount does not match the deposit');
      }

      await client.query('UPDATE deposits SET status = $2, completed_at = now() WHERE id = $1', [
        deposit.id,
        event.status,
      ]);
      if (event.status === 'succeeded') {
        await client.query(
          `INSERT INTO ledger (user_id, type, amount, reference, business_date)
           VALUES ($1, 'deposit', $2, $3, $4)`,
          [
            deposit.user_id,
            deposit.amount,
            `deposit:${String(deposit.id)}`,
            businessDate(new Date()),
          ],
        );
      }
    });
    return reply.status(204).send();
  });
}

/**
 * A stand-in for a card payment provider. Like a real one, it answers a charge request
 * straight away (202 Accepted) and reports the outcome later through a signed webhook.
 *
 * Test controls:
 *   - an amount ending in 13 kobo (e.g. ₦500.13) is always declined
 *   - WEBHOOK_DELAY_MS sets how long it "processes" before calling back (default 300)
 *   - POST /charges/:id/resend repeats the webhook, to test duplicate deliveries
 */
import { createHmac, randomUUID } from 'node:crypto';
import Fastify from 'fastify';

const port = Number(process.env.PORT ?? 4100);
const secret = process.env.WEBHOOK_SECRET ?? 'dev-webhook-secret';
const delayMs = Number(process.env.WEBHOOK_DELAY_MS ?? 300);

interface Charge {
  id: string;
  reference: string;
  amount: number;
  callbackUrl: string;
  status: 'succeeded' | 'failed';
}

const charges = new Map<string, Charge>();
const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? 'info' } });

async function sendWebhook(charge: Charge): Promise<void> {
  const body = JSON.stringify({
    reference: charge.reference,
    status: charge.status,
    amount: charge.amount,
  });
  const signature = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  try {
    const res = await fetch(charge.callbackUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Signature': signature },
      body,
    });
    app.log.info({ charge: charge.id, status: res.status }, 'webhook delivered');
  } catch (error) {
    app.log.error({ charge: charge.id, error }, 'webhook failed');
  }
}

app.post<{ Body: { reference?: string; amount?: number; callbackUrl?: string } }>(
  '/charges',
  async (request, reply) => {
    const { reference, amount, callbackUrl } = request.body;
    if (!reference || !Number.isInteger(amount) || !amount || amount <= 0 || !callbackUrl) {
      return reply.status(400).send({ error: 'reference, amount and callbackUrl are required' });
    }
    const charge: Charge = {
      id: randomUUID(),
      reference,
      amount,
      callbackUrl,
      status: amount % 100 === 13 ? 'failed' : 'succeeded',
    };
    charges.set(charge.id, charge);
    setTimeout(() => void sendWebhook(charge), delayMs);
    return reply.status(202).send({ id: charge.id, status: 'processing' });
  },
);

app.post<{ Params: { id: string } }>('/charges/:id/resend', async (request, reply) => {
  const charge = charges.get(request.params.id);
  if (!charge) return reply.status(404).send({ error: 'unknown charge' });
  await sendWebhook(charge);
  return reply.status(202).send({ id: charge.id, resent: true });
});

app.get('/charges', () => [...charges.values()]);
app.get('/health', () => ({ status: 'ok' }));

await app.listen({ host: '0.0.0.0', port });

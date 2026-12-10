import { createHmac } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { naira } from '@stakehouse/core';
import { as, expectError, expectSchema } from './helpers/client.ts';
import type { Deposit } from './helpers/stack.ts';
import {
  API,
  balanceOf,
  chargesFor,
  createPlayer,
  fund,
  newKey,
  PAYMENTS,
  waitForDeposit,
} from './helpers/stack.ts';

const deposit = (auth: Record<string, string>, amount: number, key = newKey()) =>
  as(auth, { 'Idempotency-Key': key }).post('api/wallet/deposits', { amount }).promise();

describe('Deposits', () => {
  it('@smoke credits the wallet once the provider confirms by webhook', async () => {
    const player = await createPlayer();

    const res = await deposit(player.auth, naira(5000.5));
    expect(res.status).toBe(202);
    expectSchema('deposit', res.json);
    expect(res.json).toMatchObject({ amount: 500_050, status: 'pending' });

    const done = await waitForDeposit(player, (res.json as Deposit).id);
    expect(done.status).toBe('succeeded');
    expect(await balanceOf(player)).toBe(500_050);
  });

  it('replays the original deposit for a repeated Idempotency-Key, charging once', async () => {
    const player = await createPlayer();
    const key = newKey();

    const first = await deposit(player.auth, naira(1000), key);
    const second = await deposit(player.auth, naira(1000), key);

    expect(second.status).toBe(200);
    expect((second.json as Deposit).id).toBe((first.json as Deposit).id);
    await waitForDeposit(player, (first.json as Deposit).id);
    expect(await chargesFor((first.json as Deposit).id)).toHaveLength(1);
    expect(await balanceOf(player)).toBe(naira(1000));
  });

  it('requires an Idempotency-Key', async () => {
    const player = await createPlayer();
    const res = await as(player.auth)
      .post('api/wallet/deposits', { amount: naira(1000) })
      .promise();

    expectError(res, 400, 'IDEMPOTENCY_KEY_REQUIRED');
  });

  it('marks a declined card payment as failed and credits nothing', async () => {
    const player = await createPlayer();
    // The mock provider declines amounts ending in 13 kobo.
    const res = await deposit(player.auth, 50_013);

    const done = await waitForDeposit(player, (res.json as Deposit).id);
    expect(done.status).toBe('failed');
    expect(await balanceOf(player)).toBe(0);
  });

  it.each([
    ['below the ₦100 minimum', naira(99.99), 422, 'DEPOSIT_TOO_SMALL'],
    ['zero', 0, 422, 'VALIDATION_FAILED'],
    ['negative', -naira(500), 422, 'VALIDATION_FAILED'],
    ['fractional kobo', 1000.5, 422, 'VALIDATION_FAILED'],
  ])('rejects an amount %s', async (_label, amount, status, code) => {
    const player = await createPlayer();
    expectError(await deposit(player.auth, amount), status, code);
  });
});

describe('Payment webhooks', () => {
  const post = (body: string, signature: string) =>
    fetch(`${API}/api/webhooks/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Signature': signature },
      body,
    });

  it('rejects a webhook with a forged signature', async () => {
    const body = JSON.stringify({ reference: '1', status: 'succeeded', amount: naira(1_000_000) });
    const forged = `sha256=${createHmac('sha256', 'wrong-secret').update(body).digest('hex')}`;

    expect((await post(body, forged)).status).toBe(401);
  });

  it('ignores a duplicate delivery: the deposit is credited once', async () => {
    const player = await createPlayer();
    const done = await fund(player, naira(2500));
    const [charge] = await chargesFor(done.id);

    await fetch(`${PAYMENTS}/charges/${charge?.id ?? ''}/resend`, { method: 'POST' });

    expect(await balanceOf(player)).toBe(naira(2500));
  });
});

describe('Withdrawals and history', () => {
  it('pays out up to the balance and refuses more', async () => {
    const player = await createPlayer();
    await fund(player, naira(3000));

    const tooMuch = await as(player.auth)
      .post('api/wallet/withdrawals', { amount: naira(3000) + 1 })
      .promise();
    expectError(tooMuch, 422, 'INSUFFICIENT_FUNDS');

    const ok = await as(player.auth)
      .post('api/wallet/withdrawals', { amount: naira(3000) })
      .promise();
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ amount: naira(3000), balance: 0 });
  });

  it('lists every movement, newest first, with signed amounts', async () => {
    const player = await createPlayer();
    await fund(player, naira(1000));
    await as(player.auth)
      .post('api/wallet/withdrawals', { amount: naira(400) })
      .promise();

    const res = await as(player.auth).get('api/wallet/transactions').promise();

    expectSchema('ledger', res.json);
    expect((res.json as { type: string; amount: number }[]).map((t) => [t.type, t.amount])).toEqual(
      [
        ['withdrawal', -naira(400)],
        ['deposit', naira(1000)],
      ],
    );
  });
});

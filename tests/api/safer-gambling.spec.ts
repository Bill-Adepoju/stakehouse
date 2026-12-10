import { describe, expect, it } from '@jest/globals';
import { naira } from '@stakehouse/core';
import { as, expectError } from './helpers/client.ts';
import { createFixture, createPlayer, fund, newKey } from './helpers/stack.ts';

const setLimit = (auth: Record<string, string>, dailyLimit: number | null) =>
  as(auth).put('api/account/deposit-limit', { dailyLimit }).promise();

const deposit = (auth: Record<string, string>, amount: number) =>
  as(auth, { 'Idempotency-Key': newKey() }).post('api/wallet/deposits', { amount }).promise();

describe('Daily deposit limit', () => {
  it('allows deposits up to exactly the limit', async () => {
    const player = await createPlayer();
    await setLimit(player.auth, naira(5000));

    expect((await deposit(player.auth, naira(3000))).status).toBe(202);
    expect((await deposit(player.auth, naira(2000))).status).toBe(202);
  });

  it('@bug:deposit-limit-off-by-one refuses a deposit of limit + ₦1', async () => {
    const player = await createPlayer();
    await setLimit(player.auth, naira(5000));

    const res = await deposit(player.auth, naira(5001));

    expectError(res, 422, 'DAILY_LIMIT_EXCEEDED');
    expect((res.json as { error: { details: unknown } }).error.details).toEqual({
      dailyLimit: naira(5000),
      depositedToday: 0,
      remaining: naira(5000),
    });
  });

  it('@bug:deposit-limit-off-by-one counts earlier deposits today against the limit', async () => {
    const player = await createPlayer();
    await setLimit(player.auth, naira(5000));
    await fund(player, naira(4000));

    expectError(await deposit(player.auth, naira(1001)), 422, 'DAILY_LIMIT_EXCEEDED');
  });

  it('can be removed', async () => {
    const player = await createPlayer();
    await setLimit(player.auth, naira(100));

    expect((await setLimit(player.auth, null)).json).toEqual({ dailyDepositLimit: null });
    expect((await deposit(player.auth, naira(10_000))).status).toBe(202);
  });

  it('rejects a zero or negative limit', async () => {
    const player = await createPlayer();
    expectError(await setLimit(player.auth, 0), 422, 'VALIDATION_FAILED');
    expectError(await setLimit(player.auth, -100), 422, 'VALIDATION_FAILED');
  });
});

describe('Self-exclusion', () => {
  it('@smoke blocks bets and deposits but still allows withdrawals', async () => {
    const player = await createPlayer();
    await fund(player, naira(2000));
    const fixture = await createFixture();

    const excluded = await as(player.auth)
      .post('api/account/self-exclusion', { days: 7 })
      .promise();
    expect(excluded.status).toBe(200);

    const bet = await as(player.auth, { 'Idempotency-Key': newKey() })
      .post('api/bets', { stake: naira(100), selectionIds: [fixture.home] })
      .promise();
    expectError(bet, 403, 'SELF_EXCLUDED');
    expectError(await deposit(player.auth, naira(500)), 403, 'SELF_EXCLUDED');

    const withdrawal = await as(player.auth)
      .post('api/wallet/withdrawals', { amount: naira(2000) })
      .promise();
    expect(withdrawal.status).toBe(201);
  });

  it('cannot be shortened by a later, shorter exclusion', async () => {
    const player = await createPlayer();
    const long = await as(player.auth).post('api/account/self-exclusion', { days: 30 }).promise();
    const short = await as(player.auth).post('api/account/self-exclusion', { days: 1 }).promise();

    expect((short.json as { excludedUntil: string }).excludedUntil).toBe(
      (long.json as { excludedUntil: string }).excludedUntil,
    );
  });

  it.each([0, 366, 2.5])('rejects %p days', async (days) => {
    const player = await createPlayer();
    const res = await as(player.auth).post('api/account/self-exclusion', { days }).promise();
    expectError(res, 422, 'VALIDATION_FAILED');
  });
});

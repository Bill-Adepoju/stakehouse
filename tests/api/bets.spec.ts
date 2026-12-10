import { describe, expect, it } from '@jest/globals';
import { naira } from '@stakehouse/core';
import { as, expectError, expectSchema, frisby } from './helpers/client.ts';
import { balanceOf, createFixture, createPlayer, fund, newKey } from './helpers/stack.ts';
import type { Player } from './helpers/stack.ts';

interface Bet {
  id: number;
  stake: number;
  combinedOdds: number;
  potentialPayout: number;
}

const bet = (player: Player, stake: number, selectionIds: number[], key = newKey()) =>
  as(player.auth, { 'Idempotency-Key': key }).post('api/bets', { stake, selectionIds }).promise();

async function fundedPlayer(amount = naira(10_000)): Promise<Player> {
  const player = await createPlayer();
  await fund(player, amount);
  return player;
}

describe('Odds list', () => {
  it('@smoke lists open fixtures with three prices each', async () => {
    const res = await frisby.get('api/fixtures').expect('status', 200).promise();
    expectSchema('fixtures', res.json);
    expect((res.json as unknown[]).length).toBeGreaterThan(0);
  });
});

describe('Placing bets', () => {
  it('@smoke places a single and takes the stake', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture({ home: 1.833, draw: 3.4, away: 4.2 });

    const res = await bet(player, naira(1000), [fixture.home]);

    expect(res.status).toBe(201);
    expectSchema('bet', res.json);
    expect(res.json).toMatchObject({
      stake: naira(1000),
      combinedOdds: 1833,
      potentialPayout: naira(1833),
    });
    expect(await balanceOf(player)).toBe(naira(9000));
  });

  it('@bug:acca-rounding prices an accumulator from the exact product of its legs', async () => {
    const player = await fundedPlayer();
    const a = await createFixture({ home: 1.833, draw: 3.4, away: 4.2 });
    const b = await createFixture({ home: 2.375, draw: 3, away: 3 });

    const res = await bet(player, naira(1000), [a.home, b.home]);

    expect(res.status).toBe(201);
    // 1.833 × 2.375 = 4.353375 → returns ₦4,353.38
    expect(res.json).toMatchObject({ combinedOdds: 4353, potentialPayout: 435_338 });
  });

  it('@bug:bet-double-submit places one bet for a repeated Idempotency-Key', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();
    const key = newKey();

    const first = await bet(player, naira(500), [fixture.home], key);
    const retry = await bet(player, naira(500), [fixture.home], key);

    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect((retry.json as Bet).id).toBe((first.json as Bet).id);
    expect(await balanceOf(player)).toBe(naira(9500));
  });

  it('@bug:negative-stake-api rejects a negative stake sent straight to the API', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();

    expectError(await bet(player, -naira(50), [fixture.home]), 422, 'STAKE_TOO_SMALL');
    expect(await balanceOf(player)).toBe(naira(10_000));
  });

  it.each([
    ['zero', 0],
    ['below ₦1', 99],
  ])('@bug:negative-stake-api rejects a %s stake', async (_label, stake) => {
    const player = await fundedPlayer();
    const fixture = await createFixture();
    expectError(await bet(player, stake, [fixture.home]), 422, 'STAKE_TOO_SMALL');
  });

  it('rejects a stake above ₦1,000,000', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();
    expectError(await bet(player, naira(1_000_000) + 1, [fixture.home]), 422, 'STAKE_TOO_LARGE');
  });

  it('refuses a stake above the balance', async () => {
    const player = await fundedPlayer(naira(100));
    const fixture = await createFixture();

    expectError(await bet(player, naira(100) + 1, [fixture.home]), 422, 'INSUFFICIENT_FUNDS');
  });

  it('refuses two selections from the same match in one accumulator', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();

    expectError(await bet(player, naira(100), [fixture.home, fixture.away]), 422, 'SAME_FIXTURE');
  });

  it('refuses an unknown or repeated selection', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();

    expectError(await bet(player, naira(100), [999_999_999]), 422, 'SELECTION_UNAVAILABLE');
    expectError(
      await bet(player, naira(100), [fixture.home, fixture.home]),
      422,
      'SELECTION_UNAVAILABLE',
    );
  });

  it('requires a session and an Idempotency-Key', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();

    const anonymous = await frisby
      .post('api/bets', { stake: 100, selectionIds: [fixture.home] })
      .promise();
    expectError(anonymous, 401, 'UNAUTHENTICATED');

    const noKey = await as(player.auth)
      .post('api/bets', { stake: 100, selectionIds: [fixture.home] })
      .promise();
    expectError(noKey, 400, 'IDEMPOTENCY_KEY_REQUIRED');
  });

  it("lists only the player's own bets", async () => {
    const alice = await fundedPlayer();
    const bob = await fundedPlayer();
    const fixture = await createFixture();
    await bet(alice, naira(100), [fixture.home]);

    const mine = await as(bob.auth).get('api/bets').expect('status', 200).promise();
    expect(mine.json).toEqual([]);
  });
});

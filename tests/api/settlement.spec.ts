import { describe, expect, it } from '@jest/globals';
import { naira } from '@stakehouse/core';
import { as, expectError, frisby } from './helpers/client.ts';
import { balanceOf, createFixture, createPlayer, fund, placeBet, settle } from './helpers/stack.ts';
import type { Player } from './helpers/stack.ts';

interface BetView {
  id: number;
  status: string;
  settlementDate: string | null;
}

async function fundedPlayer(): Promise<Player> {
  const player = await createPlayer();
  await fund(player, naira(10_000));
  return player;
}

const myBet = async (player: Player, id: number): Promise<BetView | undefined> =>
  ((await as(player.auth).get('api/bets').promise()).json as BetView[]).find((b) => b.id === id);

describe('Settlement', () => {
  it('@smoke pays a winning single and credits the payout', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture({ home: 2.5, draw: 3, away: 3 });
    const placed = await placeBet(player, naira(1000), [fixture.home]);

    const result = await settle(fixture.id, 'home');

    expect(result).toMatchObject({ won: 1, lost: 0 });
    expect((await myBet(player, placed.id))?.status).toBe('won');
    expect(await balanceOf(player)).toBe(naira(9000) + naira(2500));
  });

  it('pays nothing on a losing single', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();
    const placed = await placeBet(player, naira(1000), [fixture.home]);

    await settle(fixture.id, 'away');

    expect((await myBet(player, placed.id))?.status).toBe('lost');
    expect(await balanceOf(player)).toBe(naira(9000));
  });

  it('pays an accumulator only when every leg has won', async () => {
    const player = await fundedPlayer();
    const a = await createFixture({ home: 2, draw: 3, away: 4 });
    const b = await createFixture({ home: 1.5, draw: 3, away: 4 });
    const placed = await placeBet(player, naira(1000), [a.home, b.home]);

    await settle(a.id, 'home');
    expect((await myBet(player, placed.id))?.status).toBe('open');
    expect(await balanceOf(player)).toBe(naira(9000));

    await settle(b.id, 'home');
    expect((await myBet(player, placed.id))?.status).toBe('won');
    expect(await balanceOf(player)).toBe(naira(9000) + naira(3000));
  });

  it('loses an accumulator as soon as one leg loses', async () => {
    const player = await fundedPlayer();
    const a = await createFixture();
    const b = await createFixture();
    const placed = await placeBet(player, naira(1000), [a.home, b.home]);

    await settle(a.id, 'draw');

    expect((await myBet(player, placed.id))?.status).toBe('lost');
  });

  it('@bug:settlement-timezone books a result settled at 23:30 UTC on the next Lagos day', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();
    const placed = await placeBet(player, naira(100), [fixture.home]);

    const result = await settle(fixture.id, 'home', '2026-12-10T23:30:00.000Z');

    expect(result.settlementDate).toBe('2026-12-11');
    expect((await myBet(player, placed.id))?.settlementDate).toBe('2026-12-11');
  });

  it('refuses to settle the same fixture twice', async () => {
    const fixture = await createFixture();
    await settle(fixture.id, 'home');

    const again = await frisby
      .setup({ request: { headers: { 'x-admin-token': 'dev-admin-token' } } })
      .post(`api/admin/fixtures/${String(fixture.id)}/settle`, { result: 'away' })
      .promise();
    expectError(again, 409, 'ALREADY_SETTLED');
  });

  it('is admin-only', async () => {
    const fixture = await createFixture();
    const player = await createPlayer();

    const res = await as(player.auth)
      .post(`api/admin/fixtures/${String(fixture.id)}/settle`, { result: 'home' })
      .promise();
    expectError(res, 403, 'FORBIDDEN');
  });

  it('closes a settled fixture to new bets', async () => {
    const player = await fundedPlayer();
    const fixture = await createFixture();
    await settle(fixture.id, 'home');

    const res = await as(player.auth, { 'Idempotency-Key': 'late-bet' })
      .post('api/bets', { stake: naira(100), selectionIds: [fixture.home] })
      .promise();
    expectError(res, 422, 'SELECTION_UNAVAILABLE');
  });
});

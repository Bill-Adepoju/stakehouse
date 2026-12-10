import { describe, expect, it } from '@jest/globals';
import { checkStake, MAX_STAKE, MIN_STAKE, naira, withinDailyLimit } from '@stakehouse/core';

describe('checkStake', () => {
  it.each([
    [MIN_STAKE, true],
    [MIN_STAKE - 1, false],
    [0, false],
    [-500, false],
    [MAX_STAKE, true],
    [MAX_STAKE + 1, false],
    [150.5, false],
  ])('stake %p kobo is valid: %p', (stake, valid) => {
    expect(checkStake(stake).ok).toBe(valid);
  });

  it('explains why a stake is rejected', () => {
    expect(checkStake(-1)).toEqual({ ok: false, reason: 'too-small' });
    expect(checkStake(MAX_STAKE + 1)).toEqual({ ok: false, reason: 'too-large' });
    expect(checkStake(1.5)).toEqual({ ok: false, reason: 'not-integer' });
  });
});

describe('withinDailyLimit', () => {
  const limit = naira(5000);

  it('allows anything when the player has no limit', () => {
    expect(withinDailyLimit(naira(1_000_000), naira(1_000_000), null)).toBe(true);
  });

  it('allows a deposit that lands exactly on the limit', () => {
    expect(withinDailyLimit(naira(2000), naira(3000), limit)).toBe(true);
  });

  it('@bug:deposit-limit-off-by-one refuses a deposit ₦1 over the limit', () => {
    expect(withinDailyLimit(naira(2001), naira(3000), limit)).toBe(false);
    expect(withinDailyLimit(naira(5001), 0, limit)).toBe(false);
  });

  it('@bug:deposit-limit-off-by-one refuses a deposit 1 kobo over the limit', () => {
    expect(withinDailyLimit(naira(2000) + 1, naira(3000), limit)).toBe(false);
  });

  it('@bug:deposit-limit-off-by-one refuses any deposit once the limit is used up', () => {
    expect(withinDailyLimit(1, limit, limit)).toBe(false);
  });
});

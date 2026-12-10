import { describe, expect, it } from '@jest/globals';
import { combinedOdds, formatOdds, naira, potentialPayout, toMilliOdds } from '@stakehouse/core';

describe('formatOdds', () => {
  it.each([
    [1833, '1.833'],
    [2500, '2.5'],
    [3000, '3'],
    [1010, '1.01'],
  ])('formats %i as %s', (milli, expected) => {
    expect(formatOdds(milli)).toBe(expected);
  });

  it('converts decimal odds to thousandths', () => {
    expect(toMilliOdds(1.833)).toBe(1833);
    expect(toMilliOdds(2.375)).toBe(2375);
  });
});

describe('potentialPayout', () => {
  it('pays stake × odds on a single', () => {
    expect(potentialPayout(naira(1000), [1833])).toBe(naira(1833));
  });

  it('pays stake × the product of every leg on an accumulator', () => {
    // 1.5 × 2 × 3 = 9
    expect(potentialPayout(naira(100), [1500, 2000, 3000])).toBe(naira(900));
  });

  it('@bug:acca-rounding uses the exact product of 3-decimal legs, rounded once', () => {
    // 1.833 × 2.375 = 4.353375 → ₦1,000 returns ₦4,353.38 (not 1.83 × 2.38 = 4.3554)
    expect(potentialPayout(naira(1000), [1833, 2375])).toBe(435_338);
    expect(combinedOdds([1833, 2375])).toBe(4353);
  });

  it('@bug:acca-rounding does not compound rounding over many legs', () => {
    // 1.909^5 = 25.3530166... → ₦100 returns ₦2,535.30
    expect(potentialPayout(naira(100), [1909, 1909, 1909, 1909, 1909])).toBe(253_530);
  });

  it('rounds half a kobo up', () => {
    // 1 kobo × 1.5 = 1.5 kobo → 2 kobo
    expect(potentialPayout(1, [1500])).toBe(2);
  });

  it('refuses a bet with no selections', () => {
    expect(() => potentialPayout(naira(10), [])).toThrow('at least one selection');
  });
});

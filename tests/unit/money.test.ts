import { describe, expect, it } from '@jest/globals';
import { formatNaira, naira, parseNaira } from '@stakehouse/core';

describe('formatNaira', () => {
  it.each([
    [0, '₦0.00'],
    [5, '₦0.05'],
    [50, '₦0.50'],
    [100, '₦1.00'],
    [123_450, '₦1,234.50'],
    [100_000_000, '₦1,000,000.00'],
    [-2_500, '-₦25.00'],
  ])('@bug:currency-no-kobo formats %i kobo as %s', (kobo, expected) => {
    expect(formatNaira(kobo)).toBe(expected);
  });

  it('@bug:currency-no-kobo always shows the kobo, even when they are zero', () => {
    expect(formatNaira(500_050)).toBe('₦5,000.50');
    expect(formatNaira(500_000)).toBe('₦5,000.00');
  });
});

describe('parseNaira', () => {
  it.each([
    ['1234.5', 123_450],
    ['1,234.50', 123_450],
    ['₦ 500', 50_000],
    ['0.01', 1],
    ['-5', -500],
  ])('parses %s as %i kobo', (input, kobo) => {
    expect(parseNaira(input)).toBe(kobo);
  });

  it.each(['', 'ten', '1.234', '1.2.3', '12abc', '--5'])('rejects %p', (input) => {
    expect(parseNaira(input)).toBeNull();
  });

  it('@bug:currency-no-kobo round-trips with formatNaira', () => {
    expect(parseNaira(formatNaira(987_654_321))).toBe(987_654_321);
  });
});

describe('naira', () => {
  it('converts naira to integer kobo without float drift', () => {
    expect(naira(0.1) + naira(0.2)).toBe(naira(0.3));
    expect(naira(1234.56)).toBe(123_456);
  });
});

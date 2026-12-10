import { describe, expect, it } from '@jest/globals';
import { ageOn, businessDate, isAdult, isIsoDate, settlementDate } from '@stakehouse/core';

describe('businessDate (Lagos, UTC+1)', () => {
  it('is the next day from 23:00 UTC onwards', () => {
    expect(businessDate(new Date('2026-12-10T22:59:59Z'))).toBe('2026-12-10');
    expect(businessDate(new Date('2026-12-10T23:00:00Z'))).toBe('2026-12-11');
  });
});

describe('settlementDate', () => {
  it('@bug:settlement-timezone books a 23:30 UTC result on the next Lagos day', () => {
    // The server runs on UTC; the business day is Lagos time.
    expect(settlementDate(new Date('2026-12-10T23:30:00Z'), 'UTC')).toBe('2026-12-11');
  });

  it('books a midday result on the same day', () => {
    expect(settlementDate(new Date('2026-12-10T12:00:00Z'), 'UTC')).toBe('2026-12-10');
  });
});

describe('age gate', () => {
  it.each([
    ['2008-12-10', '2026-12-10', 18],
    ['2008-12-11', '2026-12-10', 17],
    ['2008-02-29', '2026-02-28', 17],
    ['2008-02-29', '2026-03-01', 18],
    ['1990-06-15', '2026-12-10', 36],
  ])('born %s is %i on %s', (dob, on, age) => {
    expect(ageOn(dob, on)).toBe(age);
  });

  it('lets in a player on their 18th birthday, in Lagos time', () => {
    // 23:30 UTC on the 9th is already the 10th in Lagos.
    expect(isAdult('2008-12-10', new Date('2026-12-09T23:30:00Z'))).toBe(true);
  });

  it('keeps out a player the day before their 18th birthday', () => {
    expect(isAdult('2008-12-11', new Date('2026-12-10T12:00:00Z'))).toBe(false);
  });
});

describe('isIsoDate', () => {
  it.each(['2026-12-10', '2024-02-29'])('accepts %s', (value) => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each(['2026-02-30', '2026-13-01', '10/12/2026', '2026-1-1', ''])('rejects %p', (value) => {
    expect(isIsoDate(value)).toBe(false);
  });
});

import { bug } from './bugs.ts';
import type { Kobo } from './money.ts';

/**
 * Decimal odds are stored as integer thousandths ("milli-odds"): 1.833 → 1833.
 * Payouts are computed with BigInt from the exact product of all legs and rounded once,
 * at the end, to the nearest kobo.
 */
export type MilliOdds = number;

const SCALE = 1000n;

export const toMilliOdds = (decimal: number): MilliOdds => Math.round(decimal * 1000);

/** "1.833", "2.5", "3": trailing zeros trimmed. */
export function formatOdds(milli: MilliOdds): string {
  return (milli / 1000).toFixed(3).replace(/\.?0+$/, '');
}

/** Rounds the non-negative fraction num/den half-up to an integer. */
const roundHalfUp = (num: bigint, den: bigint): bigint => (num * 2n + den) / (den * 2n);

/** Bug "acca-rounding": on accumulators, rounds EACH leg to 2 dp before multiplying. */
const legsUsed = (legs: readonly MilliOdds[]): readonly MilliOdds[] =>
  bug('acca-rounding') && legs.length > 1 ? legs.map((leg) => Math.round(leg / 10) * 10) : legs;

/** Combined odds of a bet in milli-odds: the product of every leg, rounded once. */
export function combinedOdds(legs: readonly MilliOdds[]): MilliOdds {
  if (legs.length === 0) throw new Error('A bet needs at least one selection');
  let num = SCALE;
  let den = 1n;
  for (const leg of legsUsed(legs)) {
    num *= BigInt(leg);
    den *= SCALE;
  }
  return Number(roundHalfUp(num, den));
}

/** Potential payout (kobo) for a stake (kobo) across one or more legs. */
export function potentialPayout(stake: Kobo, legs: readonly MilliOdds[]): Kobo {
  if (legs.length === 0) throw new Error('A bet needs at least one selection');
  let num = BigInt(stake);
  let den = 1n;
  for (const leg of legsUsed(legs)) {
    num *= BigInt(leg);
    den *= SCALE;
  }
  return Number(roundHalfUp(num, den));
}

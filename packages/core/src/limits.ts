import { bug } from './bugs.ts';
import type { Kobo } from './money.ts';

export const MIN_STAKE: Kobo = 100; // ₦1
export const MAX_STAKE: Kobo = 100_000_000; // ₦1,000,000
export const MIN_DEPOSIT: Kobo = 10_000; // ₦100
export const MAX_SELECTIONS = 10;

export type StakeCheck =
  { ok: true } | { ok: false; reason: 'not-integer' | 'too-small' | 'too-large' };

/** Validates a stake in kobo. */
export function checkStake(stake: Kobo): StakeCheck {
  if (!Number.isInteger(stake)) return { ok: false, reason: 'not-integer' };
  if (stake < MIN_STAKE) return { ok: false, reason: 'too-small' };
  if (stake > MAX_STAKE) return { ok: false, reason: 'too-large' };
  return { ok: true };
}

/**
 * Responsible gaming: can this deposit go through under the player's daily limit?
 * `depositedToday` counts today's (WAT) deposits that are pending or succeeded.
 */
export function withinDailyLimit(
  amount: Kobo,
  depositedToday: Kobo,
  dailyLimit: Kobo | null,
): boolean {
  if (dailyLimit === null) return true;
  // Bug "deposit-limit-off-by-one": lets through a deposit that exceeds the limit by ₦1.
  const allowance = bug('deposit-limit-off-by-one') ? dailyLimit + 100 : dailyLimit;
  return depositedToday + amount <= allowance;
}

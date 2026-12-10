/**
 * The planted-bug switch. With BUGS=on the app runs with exactly seven known defects
 * (see BUGS.md), so the test suite can prove it catches each one.
 *
 * Every bug has its own id and is checked at the exact line where the correct and the
 * buggy behaviour differ. Nothing else changes between the two modes.
 */
export const BUG_IDS = [
  'acca-rounding',
  'deposit-limit-off-by-one',
  'bet-double-submit',
  'negative-stake-api',
  'settlement-timezone',
  'currency-no-kobo',
  'stake-input-label',
] as const;

export type BugId = (typeof BUG_IDS)[number];

let enabled = false;

/** Turns all planted bugs on or off. Apps call this once at start-up from BUGS=on|off. */
export function setBugs(on: boolean): void {
  enabled = on;
}

export function bugsEnabled(): boolean {
  return enabled;
}

/** True when the given planted bug is active. */
export function bug(id: BugId): boolean {
  return enabled && BUG_IDS.includes(id);
}

/** Reads BUGS from an environment value: only the exact string "on" enables bugs. */
export const bugsFromEnv = (value: string | undefined): boolean => value === 'on';

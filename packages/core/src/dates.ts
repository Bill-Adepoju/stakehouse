import { bug } from './bugs.ts';

/** The business time zone. Days, deposit limits and settlements all follow Lagos time. */
export const BUSINESS_TZ = 'Africa/Lagos';

/** Calendar date (YYYY-MM-DD) of an instant in a time zone. */
export function dateIn(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

/** The WAT business date of an instant. */
export const businessDate = (instant: Date): string => dateIn(instant, BUSINESS_TZ);

/** The business date a settlement is booked on. */
export function settlementDate(settledAt: Date, serverTimeZone = 'UTC'): string {
  // Bug "settlement-timezone": uses the server's time zone instead of WAT, so a result
  // settled between 23:00 and 00:00 UTC is booked on the previous day.
  if (bug('settlement-timezone')) return dateIn(settledAt, serverTimeZone);
  return businessDate(settledAt);
}

/** Whole years between a date of birth and a calendar date (both YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, onDate: string): number {
  const [by = 0, bm = 0, bd = 0] = dateOfBirth.split('-').map(Number);
  const [y = 0, m = 0, d = 0] = onDate.split('-').map(Number);
  const hadBirthday = m > bm || (m === bm && d >= bd);
  return y - by - (hadBirthday ? 0 : 1);
}

export const MIN_AGE = 18;

/** Age gate: 18 or older on today's date in Lagos. */
export const isAdult = (dateOfBirth: string, now: Date = new Date()): boolean =>
  ageOn(dateOfBirth, businessDate(now)) >= MIN_AGE;

/** A valid real calendar date in YYYY-MM-DD form. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value);
}

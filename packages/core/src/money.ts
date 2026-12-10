import { bug } from './bugs.ts';

/**
 * Money is always an integer number of kobo (₦1 = 100 kobo). There are no fractional
 * naira anywhere in the app, so floating-point rounding errors cannot creep in.
 */
export type Kobo = number;

export const KOBO_PER_NAIRA = 100;

export const naira = (amount: number): Kobo => Math.round(amount * KOBO_PER_NAIRA);

/** Parses user input like "1,234.50" or "1234.5" into kobo. Returns null if invalid. */
export function parseNaira(input: string): Kobo | null {
  const cleaned = input.replace(/[₦,\s]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const negative = cleaned.startsWith('-');
  const [whole = '0', frac = ''] = cleaned.replace('-', '').split('.');
  const kobo = Number(whole) * KOBO_PER_NAIRA + Number(frac.padEnd(2, '0'));
  return negative ? -kobo : kobo;
}

/** Formats kobo as Nigerian naira with kobo precision: 123450 → "₦1,234.50". */
export function formatNaira(kobo: Kobo): string {
  const sign = kobo < 0 ? '-' : '';
  const abs = Math.abs(kobo);
  const whole = Math.floor(abs / KOBO_PER_NAIRA).toLocaleString('en-NG');
  const frac = String(abs % KOBO_PER_NAIRA).padStart(2, '0');
  // Bug "currency-no-kobo": drops the kobo, so ₦1,234.50 shows as ₦1,234.
  if (bug('currency-no-kobo')) return `${sign}₦${whole}`;
  return `${sign}₦${whole}.${frac}`;
}

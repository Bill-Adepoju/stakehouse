/**
 * Browser client for the Stakehouse API. The session lives in an httpOnly cookie set by
 * the API, so every call sends credentials and the page never touches the token.
 */
/** Read per call (Next inlines it at build time; contract tests point it at a mock). */
export const apiUrl = (): string => process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
  idempotencyKey?: string;
}

export async function api<T>(
  path: string,
  { method = 'GET', body, idempotencyKey }: Options = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const res = await fetch(`${apiUrl()}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as
    (T & { error?: { code: string; message: string; details?: unknown } }) | null;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.error?.code ?? 'ERROR',
      data?.error?.message ?? 'Request failed',
      data?.error?.details,
    );
  }
  return data as T;
}

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong';

export type Outcome = 'home' | 'draw' | 'away';

export interface Profile {
  id: number;
  name: string;
  email: string;
  dateOfBirth: string;
  balance: number;
  dailyDepositLimit: number | null;
  depositedToday: number;
  excludedUntil: string | null;
}

export interface Selection {
  id: number;
  outcome: Outcome;
  odds: number;
}

export interface Fixture {
  id: number;
  home: string;
  away: string;
  kickoff: string;
  selections: Selection[];
}

export interface Bet {
  id: number;
  stake: number;
  combinedOdds: number;
  potentialPayout: number;
  status: 'open' | 'won' | 'lost';
  placedAt: string;
  settlementDate: string | null;
  legs: {
    selectionId: number;
    outcome: Outcome;
    odds: number;
    result: 'pending' | 'won' | 'lost';
    home: string;
    away: string;
  }[];
}

export interface LedgerEntry {
  id: number;
  type: 'deposit' | 'withdrawal' | 'stake' | 'payout';
  amount: number;
  reference: string;
  businessDate: string;
  createdAt: string;
}

export interface Deposit {
  id: number;
  amount: number;
  status: 'pending' | 'succeeded' | 'failed';
}

/** A text field's value from a form; file inputs and missing fields read as ''. */
export function formText(form: HTMLFormElement, name: string): string {
  const value = new FormData(form).get(name);
  return typeof value === 'string' ? value : '';
}

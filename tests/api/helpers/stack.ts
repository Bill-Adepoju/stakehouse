/**
 * Arranges test data through the real API, so every test starts from its own player and
 * its own fixtures and never depends on another test or on the seed data.
 *
 * Specs use Frisby for the request under test and these helpers for everything before it.
 */
import { randomUUID } from 'node:crypto';

export const API = (process.env.API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
export const PAYMENTS = (process.env.PAYMENTS_URL ?? 'http://localhost:4100').replace(/\/$/, '');
export const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? 'dev-admin-token';

export interface Player {
  id: number;
  email: string;
  password: string;
  token: string;
  /** Headers that authenticate as this player. */
  auth: Record<string, string>;
}

interface CallInit {
  method?: 'GET' | 'POST' | 'PUT';
  headers?: Record<string, string>;
  body?: string;
}

async function call<T>(path: string, init: CallInit = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(`Setup ${init.method ?? 'GET'} ${path} → ${String(res.status)} ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}

export const newKey = (): string => randomUUID();

export async function createPlayer(dateOfBirth = '1995-05-05'): Promise<Player> {
  const email = `p_${randomUUID()}@example.test`;
  const password = 'Passw0rd!';
  const { user, token } = await call<{ user: { id: number }; token: string }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Test Player', email, dateOfBirth, password }),
  });
  return { id: user.id, email, password, token, auth: { Authorization: `Bearer ${token}` } };
}

export interface Deposit {
  id: number;
  amount: number;
  status: 'pending' | 'succeeded' | 'failed';
}

/** Polls a deposit until the payment provider's webhook has settled it. */
export async function waitForDeposit(player: Player, id: number): Promise<Deposit> {
  for (let i = 0; i < 40; i++) {
    const d = await call<Deposit>(`/api/wallet/deposits/${String(id)}`, { headers: player.auth });
    if (d.status !== 'pending') return d;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Deposit ${String(id)} still pending after 6s`);
}

/** Deposits through the real flow (API → provider → signed webhook) and waits for it. */
export async function fund(player: Player, amount: number): Promise<Deposit> {
  const started = await call<Deposit>('/api/wallet/deposits', {
    method: 'POST',
    headers: { ...player.auth, 'Idempotency-Key': newKey() },
    body: JSON.stringify({ amount }),
  });
  const done = await waitForDeposit(player, started.id);
  if (done.status !== 'succeeded') throw new Error(`Funding deposit ${done.status}`);
  return done;
}

export const balanceOf = async (player: Player): Promise<number> =>
  (await call<{ balance: number }>('/api/wallet', { headers: player.auth })).balance;

export interface Fixture {
  id: number;
  selections: { id: number; outcome: 'home' | 'draw' | 'away'; odds: number }[];
}

const admin = { 'x-admin-token': ADMIN_TOKEN };

/** A fresh match, kicking off tomorrow, with the given decimal odds. */
export async function createFixture(
  odds: { home: number; draw: number; away: number } = { home: 2, draw: 3, away: 4 },
): Promise<Fixture & { home: number; draw: number; away: number }> {
  const fixture = await call<Fixture>('/api/admin/fixtures', {
    method: 'POST',
    headers: admin,
    body: JSON.stringify({ home: 'Test Home FC', away: 'Test Away FC', odds }),
  });
  const pick = (outcome: string) => fixture.selections.find((s) => s.outcome === outcome)?.id ?? 0;
  return { ...fixture, home: pick('home'), draw: pick('draw'), away: pick('away') };
}

export async function settle(
  fixtureId: number,
  result: 'home' | 'draw' | 'away',
  settledAt?: string,
): Promise<{ settlementDate: string; won: number; lost: number }> {
  return call(`/api/admin/fixtures/${String(fixtureId)}/settle`, {
    method: 'POST',
    headers: admin,
    body: JSON.stringify(settledAt ? { result, settledAt } : { result }),
  });
}

export async function placeBet(
  player: Player,
  stake: number,
  selectionIds: number[],
): Promise<{ id: number; potentialPayout: number }> {
  return call('/api/bets', {
    method: 'POST',
    headers: { ...player.auth, 'Idempotency-Key': newKey() },
    body: JSON.stringify({ stake, selectionIds }),
  });
}

/** Charges the mock provider has seen, to find one by deposit reference. */
export async function chargesFor(reference: number): Promise<{ id: string }[]> {
  const res = await fetch(`${PAYMENTS}/charges`);
  const all = (await res.json()) as { id: string; reference: string }[];
  return all.filter((c) => c.reference === String(reference));
}

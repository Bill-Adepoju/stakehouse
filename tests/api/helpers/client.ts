import { expect } from '@jest/globals';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import frisby from 'frisby';
import bet from '../schemas/bet.json' with { type: 'json' };
import deposit from '../schemas/deposit.json' with { type: 'json' };
import error from '../schemas/error.json' with { type: 'json' };
import fixtures from '../schemas/fixtures.json' with { type: 'json' };
import ledger from '../schemas/ledger.json' with { type: 'json' };
import profile from '../schemas/profile.json' with { type: 'json' };
import { API } from './stack.ts';

// Trailing slash + relative paths: `new URL('/x', base)` would drop any base path.
frisby.globalSetup({
  request: { baseUrl: `${API}/`, headers: { Accept: 'application/json' }, timeout: 15_000 },
});

export { frisby };

/** A Frisby request authenticated as a player, optionally with an Idempotency-Key. */
export const as = (auth: Record<string, string>, extra: Record<string, string> = {}) =>
  frisby.setup({ request: { headers: { ...auth, ...extra } } });

const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true });
addFormats.default(ajv);

const validators = {
  bet: ajv.compile(bet),
  deposit: ajv.compile(deposit),
  error: ajv.compile(error),
  fixtures: ajv.compile(fixtures),
  ledger: ajv.compile(ledger),
  profile: ajv.compile(profile),
};

/** Asserts `data` matches the named JSON Schema; Ajv's errors become the failure message. */
export function expectSchema(name: keyof typeof validators, data: unknown): void {
  const validate = validators[name];
  expect(validate(data) ? [] : validate.errors).toEqual([]);
}

/** Asserts an error response: the right status, the shared error shape and the code. */
export function expectError(
  res: { status: number; json: unknown },
  status: number,
  code: string,
): void {
  expect(res.status).toBe(status);
  expectSchema('error', res.json);
  expect((res.json as { error: { code: string } }).error.code).toBe(code);
}

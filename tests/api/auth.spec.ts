import { randomUUID } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { businessDate } from '@stakehouse/core';
import { as, expectError, expectSchema, frisby } from './helpers/client.ts';
import { createPlayer } from './helpers/stack.ts';

const email = () => `a_${randomUUID()}@example.test`;
const signUp = (dateOfBirth: string, address = email()) =>
  frisby
    .post('api/auth/signup', {
      name: 'Ada Okafor',
      email: address,
      dateOfBirth,
      password: 'Passw0rd!',
    })
    .promise();

/** The date of birth of someone who turns `age` on `today` (Lagos), offset by days. */
function bornYearsAgo(age: number, offsetDays = 0): string {
  const [y = 0, m = 1, d = 1] = businessDate(new Date()).split('-').map(Number);
  const dob = new Date(Date.UTC(y - age, m - 1, d + offsetDays));
  return dob.toISOString().slice(0, 10);
}

describe('Sign-up and login', () => {
  it('@smoke signs up a new player with a zero balance and a session', async () => {
    const res = await signUp('1995-05-05');

    expect(res.status).toBe(201);
    const body = res.json as { user: unknown; token: string };
    expectSchema('profile', body.user);
    expect(body.user).toMatchObject({ balance: 0, dailyDepositLimit: null, depositedToday: 0 });
    expect(body.token).toMatch(/^[\w-]{40,}$/);
    expect(res.headers.get('set-cookie')).toMatch(/sh_session=.*HttpOnly.*SameSite=Lax/i);
  });

  it('lets a player in on their 18th birthday', async () => {
    expect((await signUp(bornYearsAgo(18))).status).toBe(201);
  });

  it('turns away a player who is 18 tomorrow', async () => {
    expectError(await signUp(bornYearsAgo(18, 1)), 422, 'UNDERAGE');
  });

  it('rejects an email that is already registered', async () => {
    const address = email();
    await signUp('1990-01-01', address);

    expectError(await signUp('1990-01-01', address.toUpperCase()), 409, 'EMAIL_TAKEN');
  });

  it.each([
    ['an invalid email', { email: 'not-an-email' }],
    ['a short password', { password: 'short' }],
    ['an impossible date of birth', { dateOfBirth: '2001-02-30' }],
    ['a missing name', { name: '' }],
  ])('rejects %s with every problem listed', async (_label, override) => {
    const res = await frisby
      .post('api/auth/signup', {
        name: 'A',
        email: email(),
        dateOfBirth: '1990-01-01',
        password: 'Passw0rd!',
        ...override,
      })
      .promise();

    expectError(res, 422, 'VALIDATION_FAILED');
  });

  it('logs in with the right password and refuses the wrong one', async () => {
    const player = await createPlayer();

    const ok = await frisby
      .post('api/auth/login', { email: player.email, password: player.password })
      .promise();
    expect(ok.status).toBe(200);
    expectSchema('profile', (ok.json as { user: unknown }).user);

    const bad = await frisby
      .post('api/auth/login', { email: player.email, password: 'wrong-password' })
      .promise();
    expectError(bad, 401, 'INVALID_CREDENTIALS');
  });

  it('protects /api/me without a session, and serves it with one', async () => {
    expectError(await frisby.get('api/me').promise(), 401, 'UNAUTHENTICATED');

    const player = await createPlayer();
    const me = await as(player.auth).get('api/me').promise();
    expect(me.status).toBe(200);
    expectSchema('profile', me.json);
  });

  it('ends the session on logout', async () => {
    const player = await createPlayer();
    expect((await as(player.auth).post('api/auth/logout').promise()).status).toBe(204);

    expectError(await as(player.auth).get('api/me').promise(), 401, 'UNAUTHENTICATED');
  });
});

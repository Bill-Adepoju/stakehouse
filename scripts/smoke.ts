/**
 * Smoke check for a running stack: every service answers, the API runs in the expected
 * bug mode, and a new player can sign up and see the odds.
 *
 * Run: node scripts/smoke.ts            (expects BUGS=off)
 *      EXPECT_BUGS=on node scripts/smoke.ts
 */
const api = process.env.API_URL ?? 'http://localhost:4000';
const web = process.env.WEB_URL ?? 'http://localhost:3000';
const expectBugs = process.env.EXPECT_BUGS === 'on';

function check(ok: boolean, message: string): void {
  if (!ok) {
    console.error(`✗ ${message}`);
    process.exit(1);
  }
  console.log(`✓ ${message}`);
}

const health = (await (await fetch(`${api}/health`)).json()) as { status: string; bugs: boolean };
check(health.status === 'ok', 'api is healthy');
check(health.bugs === expectBugs, `api runs with BUGS=${expectBugs ? 'on' : 'off'}`);

const page = await fetch(`${web}/`);
check(page.ok && (await page.text()).includes('Stakehouse'), 'web serves the odds page');

const signup = await fetch(`${api}/api/auth/signup`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'Smoke Test',
    email: `smoke_${String(Date.now())}@example.test`,
    dateOfBirth: '1990-01-01',
    password: 'Passw0rd!',
  }),
});
check(signup.status === 201, 'a new player can sign up');

const fixtures = (await (await fetch(`${api}/api/fixtures`)).json()) as unknown[];
check(fixtures.length > 0, `odds list has ${String(fixtures.length)} fixtures`);

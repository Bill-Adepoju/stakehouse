/**
 * Load test: bet placement under a steady 20 bets/second for 30 seconds.
 *
 * setup() creates 20 funded players (through the real deposit + webhook flow) and one
 * fresh fixture, so the test never touches seed data. Each iteration places a ₦100 single
 * with its own Idempotency-Key, as the web app would.
 *
 * Thresholds (the test fails if any is broken):
 *   - 95% of bet placements answer within 500 ms
 *   - fewer than 1% of bet placements fail
 *
 * Run: k6 run tests/perf/bet-placement.ts   (API_URL defaults to http://localhost:4000)
 */
import { check, fail, sleep } from 'k6';
import exec from 'k6/execution';
import http from 'k6/http';
import type { Options } from 'k6/options';

const API = __ENV.API_URL ?? 'http://localhost:4000';
const ADMIN = { 'x-admin-token': __ENV.ADMIN_TOKEN ?? 'dev-admin-token' };
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const PLAYERS = 20;

export const options: Options = {
  scenarios: {
    bets: {
      executor: 'constant-arrival-rate',
      rate: 20,
      timeUnit: '1s',
      duration: '30s',
      preAllocatedVUs: 20,
      maxVUs: 60,
    },
  },
  thresholds: {
    'http_req_duration{name:place-bet}': ['p(95)<500'],
    'http_req_failed{name:place-bet}': ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

interface SetupData {
  tokens: string[];
  selectionId: number;
}

export function setup(): SetupData {
  const tokens: string[] = [];
  for (let i = 0; i < PLAYERS; i++) {
    const signup = http.post(
      `${API}/api/auth/signup`,
      JSON.stringify({
        name: `Load Player ${String(i)}`,
        email: `k6_${String(Date.now())}_${String(i)}@example.test`,
        dateOfBirth: '1990-01-01',
        password: 'Passw0rd!',
      }),
      { headers: JSON_HEADERS },
    );
    if (signup.status !== 201) fail(`signup failed: ${String(signup.status)}`);
    const token = (signup.json() as { token: string }).token;
    const auth = { ...JSON_HEADERS, Authorization: `Bearer ${token}` };

    const deposit = http.post(
      `${API}/api/wallet/deposits`,
      JSON.stringify({ amount: 10_000_000 }),
      {
        headers: { ...auth, 'Idempotency-Key': `k6-fund-${String(i)}-${String(Date.now())}` },
      },
    );
    const depositId = (deposit.json() as { id: number }).id;
    for (let attempt = 0; attempt < 40; attempt++) {
      const status = (
        http.get(`${API}/api/wallet/deposits/${String(depositId)}`, { headers: auth }).json() as {
          status: string;
        }
      ).status;
      if (status === 'succeeded') break;
      if (status === 'failed' || attempt === 39) fail(`funding deposit ${status}`);
      sleep(0.15);
    }
    tokens.push(token);
  }

  const fixture = http.post(
    `${API}/api/admin/fixtures`,
    JSON.stringify({
      home: 'Load FC',
      away: 'Stress United',
      odds: { home: 1.9, draw: 3.4, away: 4 },
    }),
    { headers: { ...JSON_HEADERS, ...ADMIN } },
  );
  const selectionId = (fixture.json() as { selections: { id: number }[] }).selections[0]?.id ?? 0;
  return { tokens, selectionId };
}

export default function placeBet(data: SetupData): void {
  const iteration = exec.scenario.iterationInTest;
  const token = data.tokens[iteration % data.tokens.length] ?? '';
  const res = http.post(
    `${API}/api/bets`,
    JSON.stringify({ stake: 10_000, selectionIds: [data.selectionId] }),
    {
      headers: {
        ...JSON_HEADERS,
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': `k6-bet-${String(iteration)}-${String(Date.now())}`,
      },
      tags: { name: 'place-bet' },
    },
  );
  check(res, {
    'bet placed (201)': (r) => r.status === 201,
    'payout returned': (r) =>
      r.status === 201 && (r.json() as { potentialPayout: number }).potentialPayout === 19_000,
  });
}

interface Metric {
  values: Record<string, number>;
  thresholds?: Record<string, { ok: boolean }>;
}

/** Writes a small HTML report and the raw JSON, plus a one-screen text summary. */
export function handleSummary(data: { metrics: Record<string, Metric> }) {
  const ms = (n: number | undefined) => `${(n ?? 0).toFixed(0)} ms`;
  const duration = data.metrics['http_req_duration{name:place-bet}']?.values ?? {};
  const failed = data.metrics['http_req_failed{name:place-bet}']?.values.rate ?? 0;
  const count = data.metrics.iterations?.values.count ?? 0;
  const thresholds = Object.entries(data.metrics).flatMap(([name, m]) =>
    Object.entries(m.thresholds ?? {}).map(([rule, t]) => ({ name, rule, ok: t.ok })),
  );
  const passed = thresholds.every((t) => t.ok);

  const rows = [
    ['Bets placed', String(count)],
    ['Rate', '20 bets/s for 30 s'],
    ['Median', ms(duration.med)],
    ['p(90)', ms(duration['p(90)'])],
    ['p(95)', ms(duration['p(95)'])],
    ['Max', ms(duration.max)],
    ['Failed requests', `${(failed * 100).toFixed(2)}%`],
  ];
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Load test · stakehouse</title><style>
body{margin:0;padding:40px 16px;background:#f3f2ee;color:#121418;font:14px/1.6 ui-monospace,monospace}main{max-width:720px;margin:0 auto}
table{width:100%;border-collapse:collapse;background:#fff;margin:16px 0}td,th{padding:8px 12px;border-bottom:1px solid #d3d0c6;text-align:left}
.ok{color:#1e7a4c;font-weight:700}.bad{color:#c0352a;font-weight:700}</style></head><body><main>
<h1>Bet placement under load: <span class="${passed ? 'ok' : 'bad'}">${passed ? '✓ thresholds met' : '✗ thresholds broken'}</span></h1>
<table>${rows.map(([k, v]) => `<tr><th>${k ?? ''}</th><td>${v ?? ''}</td></tr>`).join('')}</table>
<h2>Thresholds</h2><table>${thresholds.map((t) => `<tr><td>${t.name}</td><td>${t.rule}</td><td class="${t.ok ? 'ok' : 'bad'}">${t.ok ? '✓' : '✗'}</td></tr>`).join('')}</table>
<p>Generated ${new Date().toISOString()}</p></main></body></html>`;

  return {
    'reports/perf/index.html': html,
    'reports/raw/k6-summary.json': JSON.stringify(data, null, 2),
    stdout: `\nbet placement: ${String(count)} bets, p(95) ${ms(duration['p(95)'])}, failed ${(failed * 100).toFixed(2)}% → ${passed ? 'thresholds met' : 'THRESHOLDS BROKEN'}\n`,
  };
}

/**
 * Builds one HTML report per test layer from the raw results:
 *   reports/unit/index.html, reports/api/index.html, reports/e2e/index.html
 *
 * Jest's JSON and Cypress's Mochawesome JSON are normalised by results.ts, then rendered
 * with mochawesome-report-generator so every layer's report looks the same.
 *
 * Run: node scripts/report.ts
 */
import { randomUUID } from 'node:crypto';
import marge from 'mochawesome-report-generator';
import { readResults } from './results.ts';
import type { Layer, TestResult } from './results.ts';

const TITLES: Record<Layer, string> = {
  unit: 'Unit tests · core rules',
  api: 'API tests · Frisby + JSON Schema',
  contract: 'Contract tests · Pact (web ↔ API)',
  e2e: 'End-to-end tests · Cypress + axe',
  visual: 'Visual regression · Cypress snapshots',
};

function toMochawesome(results: TestResult[]) {
  const byFile = Map.groupBy(results, (r) => r.file);
  const suites = [...byFile].map(([file, tests]) => {
    const uuid = randomUUID();
    const mapped = tests.map((t) => ({
      title: t.title,
      fullTitle: t.title,
      timedOut: false,
      duration: t.durationMs,
      state: t.state === 'skipped' ? 'pending' : t.state,
      speed: 'fast',
      pass: t.state === 'passed',
      fail: t.state === 'failed',
      pending: t.state === 'skipped',
      context: null,
      code: '',
      err: t.error ? { message: t.error.split('\n')[0], estack: t.error } : {},
      uuid: randomUUID(),
      parentUUID: uuid,
      isHook: false,
      skipped: false,
    }));
    const ids = (s: string) => mapped.filter((t) => t.state === s).map((t) => t.uuid);
    return {
      uuid,
      title: file,
      fullFile: file,
      file,
      beforeHooks: [],
      afterHooks: [],
      tests: mapped,
      suites: [],
      passes: ids('passed'),
      failures: ids('failed'),
      pending: ids('pending'),
      skipped: [],
      duration: mapped.reduce((sum, t) => sum + t.duration, 0),
      root: false,
      rootEmpty: false,
      _timeout: 0,
    };
  });
  const count = (s: TestResult['state']) => results.filter((r) => r.state === s).length;
  const now = new Date().toISOString();
  return {
    stats: {
      suites: suites.length,
      tests: results.length,
      passes: count('passed'),
      pending: count('skipped'),
      failures: count('failed'),
      start: now,
      end: now,
      duration: results.reduce((sum, r) => sum + r.durationMs, 0),
      testsRegistered: results.length,
      passPercent: results.length ? (count('passed') * 100) / results.length : 0,
      pendingPercent: results.length ? (count('skipped') * 100) / results.length : 0,
      other: 0,
      hasOther: false,
      skipped: 0,
      hasSkipped: false,
    },
    results: [
      {
        uuid: randomUUID(),
        title: '',
        fullFile: '',
        file: '',
        beforeHooks: [],
        afterHooks: [],
        tests: [],
        suites,
        passes: [],
        failures: [],
        pending: [],
        skipped: [],
        duration: 0,
        root: true,
        rootEmpty: true,
        _timeout: 0,
      },
    ],
  };
}

const all = readResults();
for (const layer of ['unit', 'api', 'contract', 'e2e', 'visual'] as const) {
  const results = all.filter((r) => r.layer === layer);
  if (results.length === 0) continue;
  await marge.create(toMochawesome(results), {
    reportDir: `reports/${layer}`,
    reportFilename: 'index',
    reportTitle: `stakehouse · ${TITLES[layer]}`,
    reportPageTitle: `stakehouse ${layer} report`,
    inline: true,
    charts: true,
    code: false,
  });
  const failed = results.filter((r) => r.state === 'failed').length;
  console.log(
    `reports/${layer}/index.html → ${String(results.length)} tests, ${String(failed)} failed`,
  );
}

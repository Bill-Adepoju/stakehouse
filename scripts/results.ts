/**
 * Reads test results from every layer into one shape: Jest's `--json` output (unit, API)
 * and Mochawesome JSON (Cypress). Used by the bug-proof check and the HTML reports.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Layer = 'unit' | 'api' | 'contract' | 'e2e' | 'visual';

export interface TestResult {
  layer: Layer;
  title: string;
  file: string;
  state: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  error?: string;
}

export const RAW = 'reports/raw';

interface JestJson {
  testResults: {
    name: string;
    assertionResults: {
      fullName: string;
      status: string;
      duration?: number | null;
      failureMessages: string[];
    }[];
  }[];
}

interface MochaTest {
  fullTitle: string;
  state: string | null;
  pass: boolean;
  fail: boolean;
  duration: number;
  err: { message?: string };
}

interface MochaSuite {
  file: string;
  tests: MochaTest[];
  suites: MochaSuite[];
}

// eslint-disable-next-line no-control-regex
const stripAnsi = (text: string): string => text.replace(/\u001b\[[0-9;]*m/g, '');

function fromJest(layer: Layer, path: string): TestResult[] {
  if (!existsSync(path)) return [];
  const json = JSON.parse(readFileSync(path, 'utf8')) as JestJson;
  return json.testResults.flatMap((file) =>
    file.assertionResults.map((a) => ({
      layer,
      title: a.fullName,
      file: file.name.replace(/^.*?(tests[\\/])/, '$1').replaceAll('\\', '/'),
      state: a.status === 'passed' ? 'passed' : a.status === 'failed' ? 'failed' : 'skipped',
      durationMs: a.duration ?? 0,
      error: a.failureMessages.length ? stripAnsi(a.failureMessages.join('\n')) : undefined,
    })),
  );
}

function fromMochawesome(dir: string, layer: Layer): TestResult[] {
  if (!existsSync(dir)) return [];
  const results: TestResult[] = [];
  const walk = (suite: MochaSuite, file: string): void => {
    for (const t of suite.tests) {
      results.push({
        layer,
        title: t.fullTitle,
        file: suite.file || file,
        state: t.fail ? 'failed' : t.pass ? 'passed' : 'skipped',
        durationMs: t.duration,
        error: t.err.message,
      });
    }
    for (const s of suite.suites) walk(s, suite.file || file);
  };
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const json = JSON.parse(readFileSync(join(dir, name), 'utf8')) as { results: MochaSuite[] };
    for (const root of json.results) walk(root, root.file);
  }
  return results;
}

export function readResults(): TestResult[] {
  return [
    ...fromJest('unit', join(RAW, 'unit.json')),
    ...fromJest('api', join(RAW, 'api.json')),
    ...fromJest('contract', join(RAW, 'contract-consumer.json')),
    ...fromJest('contract', join(RAW, 'contract-provider.json')),
    ...fromMochawesome(join(RAW, 'e2e'), 'e2e'),
    ...fromMochawesome(join(RAW, 'visual'), 'visual'),
  ];
}

/** The planted-bug ids a test claims to catch, from `@bug:<id>` in its title. */
export const bugTags = (title: string): string[] =>
  [...title.matchAll(/@bug:([a-z-]+)/g)].map((m) => m[1] ?? '');

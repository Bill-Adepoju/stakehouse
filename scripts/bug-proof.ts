/**
 * The bug-proof check: proves the test suite catches every planted bug.
 *
 *   node scripts/bug-proof.ts            run the @bug tests against BUGS=on, then judge
 *   node scripts/bug-proof.ts --judge    only judge results already in reports/raw
 *
 * For each of the 7 bug ids, at least one test tagged `@bug:<id>` must FAIL. A bug with no
 * failing test means the suite would have let it ship. The opposite check (everything
 * passes with BUGS=off) is the normal test run.
 *
 * Writes reports/bug-proof/index.html and, in GitHub Actions, the job summary.
 */
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { BUG_IDS } from '@stakehouse/core';
import type { BugId } from '@stakehouse/core';
import { bugTags, RAW, readResults } from './results.ts';
import type { TestResult } from './results.ts';

const api = process.env.API_URL ?? 'http://localhost:4000';

function run(command: string, env: Record<string, string> = {}): void {
  console.log(`\n$ ${command}`);
  const childEnv = { ...process.env, ...env };
  // Set by VS Code-based terminals; Cypress's Electron binary refuses to start with it.
  delete childEnv.ELECTRON_RUN_AS_NODE;
  // Failing tests are the point here, so exit codes are ignored; the judge decides.
  spawnSync(command, { shell: true, stdio: 'inherit', env: childEnv });
}

async function runTaggedTests(): Promise<void> {
  const health = (await (await fetch(`${api}/health`)).json()) as { bugs: boolean };
  if (!health.bugs) {
    console.error('The stack is running with BUGS=off. Start it with `npm run app:up:bugs` first.');
    process.exit(2);
  }
  rmSync(RAW, { recursive: true, force: true });
  mkdirSync(RAW, { recursive: true });
  run(`npx jest --selectProjects unit -t "@bug:" --json --outputFile=${RAW}/unit.json`, {
    BUGS: 'on',
  });
  run(`npx jest --selectProjects api -t "@bug:" --json --outputFile=${RAW}/api.json`);
  run(
    'npx cypress run --config retries=0 --expose grep=@bug:,grepFilterSpecs=true,grepOmitFiltered=true',
  );
}

interface Verdict {
  bug: BugId;
  tagged: TestResult[];
  failed: TestResult[];
}

function judge(results: TestResult[]): Verdict[] {
  return BUG_IDS.map((bug) => {
    const tagged = results.filter((r) => bugTags(r.title).includes(bug) && r.state !== 'skipped');
    return { bug, tagged, failed: tagged.filter((r) => r.state === 'failed') };
  });
}

const escape = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

function writeReports(verdicts: Verdict[], caught: number): void {
  const layers = (v: Verdict): string =>
    [...new Set(v.failed.map((f) => f.layer))].join(', ') || '—';
  const markdown = [
    `## Bug-proof: ${String(caught)}/${String(BUG_IDS.length)} planted bugs caught`,
    '',
    '| Bug | Caught | Failing tests | Layers |',
    '| --- | --- | --- | --- |',
    ...verdicts.map(
      (v) =>
        `| \`${v.bug}\` | ${v.failed.length ? '✓' : '✗ MISSED'} | ${String(v.failed.length)}/${String(v.tagged.length)} | ${layers(v)} |`,
    ),
  ].join('\n');

  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);

  const rows = verdicts
    .map((v) => {
      const tests = v.tagged
        .map(
          (t) =>
            `<li class="${t.state}">${t.state === 'failed' ? '✗' : '✓'} <b>${t.layer}</b> ${escape(t.title)}</li>`,
        )
        .join('');
      return `<tr class="${v.failed.length ? 'caught' : 'missed'}"><td><code>${v.bug}</code></td><td>${v.failed.length ? '✓ caught' : '✗ missed'}</td><td>${escape(layers(v))}</td><td><ul>${tests}</ul></td></tr>`;
    })
    .join('\n');

  mkdirSync('reports/bug-proof', { recursive: true });
  writeFileSync(
    'reports/bug-proof/index.html',
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bug-proof · stakehouse</title>
<style>
body{margin:0;padding:40px 16px;background:#f3f2ee;color:#121418;font:14px/1.6 ui-monospace,'JetBrains Mono',monospace}
main{max-width:1000px;margin:0 auto}h1{font-size:28px;margin:0 0 4px}p{color:#5a5d64}
table{width:100%;border-collapse:collapse;background:#fff}td,th{padding:10px;border-bottom:1px solid #d3d0c6;vertical-align:top;text-align:left}
.caught td:nth-child(2){color:#1e7a4c;font-weight:700}.missed td:nth-child(2){color:#c0352a;font-weight:700}
ul{margin:0;padding-left:16px}li.failed{color:#9a2a20}li.passed{color:#5a5d64}.wrap{overflow-x:auto}
</style></head><body><main>
<h1>${String(caught)}/${String(BUG_IDS.length)} planted bugs caught</h1>
<p>Run with BUGS=on. A bug counts as caught when at least one test tagged with its id fails. ✗ marks the failing tests that caught it. Generated ${new Date().toISOString()}.</p>
<div class="wrap"><table><thead><tr><th>Bug</th><th>Result</th><th>Caught in</th><th>Tagged tests</th></tr></thead><tbody>
${rows}
</tbody></table></div></main></body></html>
`,
  );
  console.log(`\n${markdown}\n\nreports/bug-proof/index.html written`);
}

if (!process.argv.includes('--judge')) await runTaggedTests();

const verdicts = judge(readResults());
const caught = verdicts.filter((v) => v.failed.length > 0).length;
writeReports(verdicts, caught);

const untested = verdicts.filter((v) => v.tagged.length === 0).map((v) => v.bug);
if (untested.length) console.error(`No tests are tagged for: ${untested.join(', ')}`);
if (caught < BUG_IDS.length) {
  console.error(`✗ ${String(BUG_IDS.length - caught)} planted bug(s) were NOT caught.`);
  process.exit(1);
}
console.log(`✓ All ${String(BUG_IDS.length)} planted bugs were caught.`);

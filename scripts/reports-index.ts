/**
 * Writes reports/index.html: a landing page linking every report folder under reports/.
 *
 * Each repo's CI drops its reports into reports/<name>/ (for example reports/e2e/,
 * reports/api/). This page ties them together so the GitHub Pages root is never a 404.
 *
 * Run: node scripts/reports-index.ts
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const root = 'reports';
mkdirSync(root, { recursive: true });

const reports = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'index.html')))
  .map((entry) => entry.name)
  .sort();

const repo = process.env.GITHUB_REPOSITORY ?? basename(process.cwd());
const sha = process.env.GITHUB_SHA?.slice(0, 7) ?? 'local';
const builtAt = new Date().toISOString();

const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);

const rows =
  reports.length > 0
    ? reports.map((name) => `<li><a href="./${escape(name)}/">${escape(name)}</a></li>`).join('\n')
    : '<li class="none">○ no reports published yet</li>';

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Reports · ${escape(repo)}</title>
<style>
  body { margin: 0; padding: 40px 16px; background: #f3f2ee; color: #121418;
         font: 14px/1.6 ui-monospace, 'JetBrains Mono', monospace; }
  main { max-width: 720px; margin: 0 auto; }
  h1 { font-size: 28px; margin: 0 0 4px; }
  p { color: #5a5d64; margin: 0 0 24px; }
  ul { list-style: none; padding: 0; margin: 0; border-top: 1px solid #d3d0c6; }
  li { border-bottom: 1px solid #d3d0c6; padding: 12px 0; }
  a { color: #121418; } a:hover { color: #1e7a4c; }
  .none { color: #8a6200; }
</style>
</head>
<body>
<main>
  <h1>${escape(repo)}</h1>
  <p>commit ${escape(sha)} · built ${escape(builtAt)}</p>
  <ul>
${rows}
  </ul>
</main>
</body>
</html>
`;

writeFileSync(join(root, 'index.html'), html);
console.log(
  `reports/index.html → ${String(reports.length)} report(s): ${reports.join(', ') || 'none'}`,
);

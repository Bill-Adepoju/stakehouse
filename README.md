# qa-template

[![ci](https://github.com/Bill-Adepoju/qa-template/actions/workflows/ci.yml/badge.svg)](https://github.com/Bill-Adepoju/qa-template/actions/workflows/ci.yml)

The GitHub template every test repo in this portfolio starts from, so all of them share one set of
conventions: TypeScript, linting, conventional commits, CI and report publishing.

## What it tests

The template's own toolchain, so a repo created from it starts green:

- formatting (Prettier), linting (ESLint, type-aware) and type checking (TypeScript, strict)
- commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
- `uniqueId()`, the shared test-data helper, has unit tests

## Run it

```sh
npm ci
npm run lint && npm run typecheck && npm test
```

To start a new repo: **Use this template** on GitHub, then copy
[`docs/README_TEMPLATE.md`](docs/README_TEMPLATE.md) over this README.

## Architecture

```mermaid
flowchart LR
  dev[git commit] -->|husky| hooks[lint-staged + commitlint]
  hooks --> pr[Pull request]
  pr --> ci[ci.yml: commitlint, format, lint, typecheck, test]
  main[push to main] --> pages[pages.yml]
  pages --> idx[reports index] --> gh[GitHub Pages]
```

## CI

| Workflow | Runs                                                  | When              |
| -------- | ----------------------------------------------------- | ----------------- |
| `ci`     | commitlint (PRs), format check, lint, typecheck, test | every PR and push |
| `pages`  | builds `reports/index.html`, publishes `reports/`     | push to `main`    |

Repos made from this template add a `nightly` workflow for `@regression` at 02:00 UTC. `@smoke`
tests run on every PR.

**Retries** are for infrastructure flake only (`retries: { runMode: 1, openMode: 0 }`). A test that
needs a retry to pass is a bug to fix, not a pass.

## Reports

Live at **https://bill-adepoju.github.io/qa-template/**. In this repo the page only lists report
folders; in the test repos it links real HTML reports.

## Design decisions

- **Node 24 LTS, not Node 20.** Node 20 reached end of life in April 2026, and current ESLint,
  commitlint and lint-staged need Node 22.12 or newer. Node 24 is supported until April 2028.
- **TypeScript runs directly, with no build step.** Node 24 strips types natively, so scripts and
  tests run as `.ts` files. `erasableSyntaxOnly` keeps out the few TS features (enums, namespaces)
  that would need compiling.
- **Type-aware linting (`strictTypeChecked`).** It catches unhandled promises and unsafe `any`,
  the bugs that make tests flaky or falsely green, and plain linting can't see types.
- **Prettier formats, ESLint finds problems.** `eslint-config-prettier` turns off ESLint's style
  rules so the two tools never argue.
- **Commit rules are checked twice.** Husky checks commits locally, but `--no-verify` skips hooks,
  so CI runs commitlint over every commit in a PR as well.
- **Reports go to Pages, not to git.** `reports/` is git-ignored and published as a Pages artifact,
  so history stays small and the report always matches the commit that produced it.
- **`uniqueId()` lives in the template.** Every test creates its own data, and every repo needs the
  same collision-safe naming (`qa_<timestamp>_<rand>`).
- **LF line endings everywhere** (`.gitattributes`). Work happens on Windows and CI runs on Linux;
  without this, Prettier would flag every file in CI.

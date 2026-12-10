# <repo-name>

[![ci](https://github.com/Bill-Adepoju/<repo-name>/actions/workflows/ci.yml/badge.svg)](https://github.com/Bill-Adepoju/<repo-name>/actions/workflows/ci.yml)

<!-- One sentence: what this repo proves. -->

## What it tests

<!-- The app under test and the areas covered. A short list beats a paragraph. -->

## Run it

```sh
npm ci
npm test
```

<!-- Three commands at most. If more are needed, wrap them in an npm script. -->

## Architecture

```mermaid
flowchart LR
  specs[Specs] --> helpers[Page objects / helpers] --> app[App under test]
  specs --> report[Report]
```

## CI

| Workflow  | Runs                          | When              |
| --------- | ----------------------------- | ----------------- |
| `ci`      | lint, typecheck, `@smoke`     | every PR and push |
| `nightly` | `@regression`                 | 02:00 UTC         |
| `pages`   | publishes `reports/` to Pages | push to `main`    |

**Retries** are for infrastructure flake only (`retries: { runMode: 1, openMode: 0 }`). A test that
needs a retry to pass is a bug to fix, not a pass.

## Reports

Live at **https://bill-adepoju.github.io/<repo-name>/**

## Design decisions

<!-- 5–8 bullets. Each one says what was chosen AND why. -->

- **Decision** — why.

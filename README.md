# stakehouse

[![ci](https://github.com/Bill-Adepoju/stakehouse/actions/workflows/ci.yml/badge.svg)](https://github.com/Bill-Adepoju/stakehouse/actions/workflows/ci.yml)

A small iGaming app, a sportsbook with a naira wallet, built to be tested. It runs correctly
by default, and with `BUGS=on` it runs with **seven planted bugs** ([BUGS.md](BUGS.md)) that
the test suite must catch.

## What it does

- **Sign-up with an 18+ age gate** (date of birth checked against today in Lagos)
- **Wallet in NGN** with kobo precision (`₦1,234.50`): deposits go through a mock card
  provider that confirms by **signed webhook**; deposits are idempotent; withdrawals
- **Odds and a bet slip**: singles and accumulators, with the potential return shown live
- **Settlement**: an admin endpoint (standing in for a results feed) settles a match and pays winners
- **Transaction history**, booked by business date in Lagos time (WAT)
- **Safer gambling**: a daily deposit limit and self-exclusion, which blocks bets and deposits

## Run it

Needs Docker.

```sh
npm ci
npm run app:up          # http://localhost:3000 (bugs off)
npm run app:up:bugs     # same stack with the 7 planted bugs on
```

`npm run smoke` checks a running stack. `npm run app:down` stops it and wipes the database.

## What it tests

| Layer         | Tool                   | Tests | Covers                                                                                          |
| ------------- | ---------------------- | ----- | ----------------------------------------------------------------------------------------------- |
| Unit          | Jest                   | 62    | Money formatting and parsing, odds and payouts, stake and deposit limits, dates, age gate       |
| API           | Jest + Frisby + Ajv    | 54    | Sign-up, wallet, webhooks, safer gambling, bets, settlement; schemas and error codes            |
| E2E           | Cypress                | 17    | The full journey (sign-up → deposit → bet → settle → withdraw), bet slip, money display, limits |
| Accessibility | Cypress + axe-core     | 5     | WCAG 2.2 A/AA on every page, including an open bet slip                                         |
| Bug-proof     | `scripts/bug-proof.ts` | 7/7   | With `BUGS=on`, each planted bug must be caught by a failing `@bug:<id>` test                   |

```sh
npm run test:unit                  # no stack needed
npm run app:up && npm run test:api && npm run test:e2e
npm run app:up:bugs && npm run bug-proof
```

`npm run report` turns the results into HTML reports under `reports/<layer>/`.

## Architecture

```mermaid
flowchart LR
  browser[Browser] -->|httpOnly session cookie| web[web<br/>Next.js]
  browser -->|fetch, CORS| api[api<br/>Fastify]
  api --> db[(Postgres<br/>ledger in kobo)]
  api -->|POST /charges| pay[payments-mock]
  pay -->|signed webhook| api
  core[packages/core<br/>money · odds · limits · dates · bugs] -.-> api
  core -.-> web
```

| Workspace            | What it is                                                             |
| -------------------- | ---------------------------------------------------------------------- |
| `packages/core`      | Pure business rules (money, odds, limits, dates) and the bug switch    |
| `apps/api`           | REST API: accounts, wallet, bets, settlement, webhooks                 |
| `apps/payments-mock` | Fake card provider: answers 202, then confirms via HMAC-signed webhook |
| `apps/web`           | Next.js front end: odds, bet slip, wallet, my bets, safer gambling     |

## CI

| Job                   | Runs                                                                    | When              |
| --------------------- | ----------------------------------------------------------------------- | ----------------- |
| `quality`             | commitlint, format, lint, typecheck, web build, unit tests              | every PR and push |
| `tests (BUGS=off)`    | Docker stack, then smoke, all API tests and `@smoke` E2E; must pass     | every PR and push |
| `bug-proof (BUGS=on)` | Docker stack with bugs, every `@bug` test; each of the 7 must be caught | every PR and push |

**Retries** are for infrastructure flake only (`retries: { runMode: 1, openMode: 0 }`), and the
bug-proof run uses none: a planted bug must fail first time.

## Reports

The test reports will be published to **https://bill-adepoju.github.io/stakehouse/**.

## Design decisions

- **Money is integer kobo everywhere.** No floats in prices, balances or the database
  (`BIGINT`), so ₦0.10 + ₦0.20 is always ₦0.30.
- **Odds as integer thousandths, payout computed once.** 1.833 is stored as `1833`. A payout
  is the exact product of all legs times the stake (BigInt), rounded to the kobo once at the
  end. Planted bug #1 is what happens when you round too early.
- **A ledger, not a balance column.** The balance is the sum of the player's ledger rows. It
  can't drift from the history, and every movement has a reference (`bet:42`, `deposit:7`).
- **Every money movement locks the player's row.** `SELECT … FOR UPDATE` serialises a
  player's concurrent requests, so two bets can't both spend the same naira.
- **Idempotency keys on deposits and bets.** Clients send an `Idempotency-Key`; a retry
  returns the original result instead of charging again. The web app makes one key per
  intended bet, so a double-click is harmless.
- **The payment provider is asynchronous, like a real one.** It answers `202`, then calls a
  webhook signed with HMAC-SHA256 over the raw body. The API rejects bad signatures and
  ignores duplicate deliveries.
- **Lagos time for business rules, UTC on the server.** Days, deposit limits and
  settlement dates use `Africa/Lagos`; containers run on UTC like production hosts. That gap
  is where bug #5 lives.
- **One switch, seven exact lines.** `BUGS=on` changes behaviour only at seven
  `bug('<id>')` checks, so "correct" and "buggy" are the same build. The test suite's
  bug-proof job runs against both.
- **Prove each bug is caught, not just that "something failed".** Tests name the bug they
  target (`@bug:<id>`), and the bug-proof check fails if any single bug has no failing test.
  A suite that only goes red overall could be catching one bug seven times.
- **Every test makes its own data.** API and E2E tests create their own player, money and
  fixtures through the API (admin endpoints create fixtures and settle them), so tests run in
  any order and never depend on the seed.
- **axe-core without a plugin.** `cypress-axe` doesn't support Cypress 16 yet, so
  `cy.checkA11y` injects axe-core itself and fails with every rule and element listed.

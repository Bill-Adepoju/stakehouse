# Planted bugs

Stakehouse ships with seven realistic bugs behind one switch. With `BUGS=off` (the default)
the app is correct; with `BUGS=on` all seven are live. The test suite has to pass against
the first and catch every bug in the second. That is how this repo proves its tests find
real defects instead of just running green.

Each bug is one `bug('<id>')` check at the exact line where correct and buggy behaviour
split (`packages/core/src/bugs.ts`). Search the code for the id to find it.

Every test that targets a bug has `@bug:<id>` in its title. `npm run bug-proof` runs those tests
against `BUGS=on` and fails unless **each** bug is caught by at least one failing test; CI runs it
on every PR and the result is published at `/reports/bug-proof/`.

| #   | Id                         | Layer | What goes wrong                                                  | Where                             | Caught by               |
| --- | -------------------------- | ----- | ---------------------------------------------------------------- | --------------------------------- | ----------------------- |
| 1   | `acca-rounding`            | Core  | Accumulator odds round each leg to 2 dp before multiplying       | `packages/core/src/odds.ts`       | unit · API · E2E        |
| 2   | `deposit-limit-off-by-one` | Core  | The daily deposit limit lets through limit + ₦1                  | `packages/core/src/limits.ts`     | unit · API              |
| 3   | `bet-double-submit`        | API   | Bet placement ignores the Idempotency-Key, so a retry bets twice | `apps/api/src/routes/bets.ts`     | API                     |
| 4   | `negative-stake-api`       | API   | The API accepts a negative stake (the UI blocks it)              | `apps/api/src/routes/bets.ts`     | API                     |
| 5   | `settlement-timezone`      | Core  | Settlement books the server's (UTC) date instead of Lagos time   | `packages/core/src/dates.ts`      | unit · API              |
| 6   | `currency-no-kobo`         | Core  | Money shows without kobo: `₦1,234` instead of `₦1,234.50`        | `packages/core/src/money.ts`      | unit · E2E              |
| 7   | `stake-input-label`        | UI    | The bet slip's stake field has no accessible label               | `apps/web/components/BetSlip.tsx` | E2E (label check + axe) |

## How each one shows up

1. **Acca rounding.** ₦1,000 on 1.833 × 2.375 should pay **₦4,353.38** (odds 4.353). With the
   bug, the legs become 1.83 × 2.38 and it pays ₦4,355.40 (4.355). Players get paid more than
   the prices they were shown, on every accumulator with a 3-decimal leg.
2. **Deposit limit.** With a ₦5,000 daily limit, a single ₦5,001 deposit should be refused
   (`422 DAILY_LIMIT_EXCEEDED`). With the bug it is accepted. That's a responsible-gaming
   control failing at its boundary, which a regulator would treat as serious.
3. **Double submit.** Two `POST /api/bets` with the same `Idempotency-Key` should place one
   bet (`201`, then `200` with the same bet). With the bug, both return `201` and the stake is
   taken twice.
4. **Negative stake.** `POST /api/bets` with `stake: -5000` should be `422 STAKE_TOO_SMALL`.
   With the bug it's accepted, and the "stake" credits the player ₦50. The UI never sends
   this, so only API-level tests can catch it.
5. **Settlement time zone.** A result settled at 23:30 UTC on 10 Dec is 00:30 on 11 Dec in
   Lagos and must be booked on **11 Dec**. With the bug it's booked on 10 Dec. It only shows
   when the server isn't on WAT. The Docker image runs on UTC like most cloud hosts, which is
   exactly how this kind of bug hides from local testing on a Lagos laptop.
6. **No kobo.** Every amount in the UI should show kobo (`₦5,000.50`). With the bug it shows
   `₦5,000`, so balances and payouts look wrong to the player.
7. **Missing label.** The stake field should be announced as "Stake (₦)". With the bug it
   has no accessible name (WCAG 2.2, 4.1.2 and 1.3.1), so a screen-reader user can't tell
   what to type.

## Test controls

- `BUGS=on|off` on the `api` and `web` services (`npm run app:up:bugs` / `npm run app:up`).
- `POST /api/admin/fixtures` creates a fresh fixture for a test; `POST /api/admin/fixtures/:id/settle`
  accepts an optional `settledAt` so tests can pin the clock (header `x-admin-token`).
- The mock payment provider declines any amount ending in 13 kobo (e.g. ₦500.13).

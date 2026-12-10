/**
 * Consumer contract: what the web app's API client (apps/web/lib/api.ts) needs from the API.
 *
 * Each test drives the real client against Pact's mock server. The recorded interactions
 * become pacts/stakehouse-web-stakehouse-api.json, which the provider test then replays
 * against the real API. If the API changes a field the web app relies on, verification fails.
 */
import { describe, expect, it } from '@jest/globals';
import { MatchersV3, PactV4 } from '@pact-foundation/pact';
import { api, ApiError } from '../../apps/web/lib/api.ts';
import type { Bet, Fixture, LedgerEntry, Profile } from '../../apps/web/lib/api.ts';

const { eachLike, fromProviderState, integer, like, regex, string, datetime } = MatchersV3;

const pact = new PactV4({
  consumer: 'stakehouse-web',
  provider: 'stakehouse-api',
  dir: 'pacts',
  logLevel: 'warn',
});

const ISO = "yyyy-MM-dd'T'HH:mm:ss.SSSX";

/** Points the real client at the mock server for the duration of one interaction. */
async function withMock<T>(url: string, call: () => Promise<T>): Promise<T> {
  process.env.NEXT_PUBLIC_API_URL = url;
  return call();
}

const profile = {
  id: integer(1),
  name: string('Amaka Obi'),
  email: string('amaka@example.test'),
  dateOfBirth: regex(/^\d{4}-\d{2}-\d{2}$/, '1993-07-21'),
  balance: integer(1_000_000),
  dailyDepositLimit: null,
  depositedToday: integer(0),
  excludedUntil: null,
};

describe('stakehouse-web → stakehouse-api', () => {
  it('lists open fixtures with their prices', async () => {
    await pact
      .addInteraction()
      .given('an open fixture')
      .uponReceiving('a request for the odds list')
      .withRequest('GET', '/api/fixtures')
      .willRespondWith(200, (res) =>
        res.jsonBody(
          eachLike({
            id: integer(1),
            home: string('Lagos Lions'),
            away: string('Abuja Eagles'),
            kickoff: datetime(ISO, '2026-12-12T15:00:00.000Z'),
            selections: eachLike(
              {
                id: integer(10),
                outcome: regex(/^(home|draw|away)$/, 'home'),
                odds: integer(1833),
              },
              3,
            ),
          }),
        ),
      )
      .executeTest(async (mock) => {
        const fixtures = await withMock(mock.url, () => api<Fixture[]>('/api/fixtures'));
        expect(fixtures[0]?.selections).toHaveLength(3);
      });
  });

  it("returns the logged-in player's profile", async () => {
    await pact
      .addInteraction()
      .given('a logged-in player')
      .uponReceiving('a request for the current player')
      .withRequest('GET', '/api/me')
      .willRespondWith(200, (res) => res.jsonBody(profile))
      .executeTest(async (mock) => {
        const me = await withMock(mock.url, () => api<Profile>('/api/me'));
        expect(typeof me.balance).toBe('number');
      });
  });

  it('places a bet and returns it with the potential payout', async () => {
    await pact
      .addInteraction()
      .given('a funded player and an open fixture')
      .uponReceiving('a bet on one selection')
      .withRequest('POST', '/api/bets', (req) =>
        req
          .headers({
            'Content-Type': 'application/json',
            'Idempotency-Key': like('contract-bet-1'),
          })
          .jsonBody({
            stake: integer(100_000),
            selectionIds: [fromProviderState('${selectionId}', 10)],
          }),
      )
      .willRespondWith(201, (res) =>
        res.jsonBody({
          id: integer(1),
          stake: integer(100_000),
          combinedOdds: integer(2000),
          potentialPayout: integer(200_000),
          status: regex(/^(open|won|lost)$/, 'open'),
          placedAt: datetime(ISO, '2026-12-10T12:00:00.000Z'),
          settledAt: null,
          settlementDate: null,
          legs: eachLike({
            selectionId: integer(10),
            fixtureId: integer(1),
            odds: integer(2000),
            result: string('pending'),
            outcome: string('home'),
            home: string('Lagos Lions'),
            away: string('Abuja Eagles'),
          }),
        }),
      )
      .executeTest(async (mock) => {
        const bet = await withMock(mock.url, () =>
          api<Bet>('/api/bets', {
            method: 'POST',
            idempotencyKey: 'contract-bet-1',
            body: { stake: 100_000, selectionIds: [10] },
          }),
        );
        expect(bet.status).toBe('open');
      });
  });

  it('explains a refused bet with an error code the slip can show', async () => {
    await pact
      .addInteraction()
      .given('a player with no money and an open fixture')
      .uponReceiving('a bet larger than the balance')
      .withRequest('POST', '/api/bets', (req) =>
        req
          .headers({
            'Content-Type': 'application/json',
            'Idempotency-Key': like('contract-bet-2'),
          })
          .jsonBody({
            stake: integer(100_000),
            selectionIds: [fromProviderState('${selectionId}', 10)],
          }),
      )
      .willRespondWith(422, (res) =>
        res.jsonBody({
          error: {
            code: 'INSUFFICIENT_FUNDS',
            message: string('Your balance is too low for this stake'),
          },
        }),
      )
      .executeTest(async (mock) => {
        const error = await withMock(mock.url, () =>
          api('/api/bets', {
            method: 'POST',
            idempotencyKey: 'contract-bet-2',
            body: { stake: 100_000, selectionIds: [10] },
          }),
        ).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiError);
        expect((error as ApiError).code).toBe('INSUFFICIENT_FUNDS');
      });
  });

  it('starts a deposit and reports it as pending', async () => {
    await pact
      .addInteraction()
      .given('a logged-in player')
      .uponReceiving('a deposit request')
      .withRequest('POST', '/api/wallet/deposits', (req) =>
        req
          .headers({
            'Content-Type': 'application/json',
            'Idempotency-Key': like('contract-deposit-1'),
          })
          .jsonBody({ amount: integer(500_000) }),
      )
      .willRespondWith(202, (res) =>
        res.jsonBody({
          id: integer(1),
          amount: integer(500_000),
          status: 'pending',
          businessDate: regex(/^\d{4}-\d{2}-\d{2}$/, '2026-12-10'),
          createdAt: datetime(ISO, '2026-12-10T12:00:00.000Z'),
          completedAt: null,
        }),
      )
      .executeTest(async (mock) => {
        const deposit = await withMock(mock.url, () =>
          api('/api/wallet/deposits', {
            method: 'POST',
            idempotencyKey: 'contract-deposit-1',
            body: { amount: 500_000 },
          }),
        );
        expect(deposit).toMatchObject({ status: 'pending' });
      });
  });

  it('lists the wallet history', async () => {
    await pact
      .addInteraction()
      .given('a funded player and an open fixture')
      .uponReceiving('a request for the transaction history')
      .withRequest('GET', '/api/wallet/transactions')
      .willRespondWith(200, (res) =>
        res.jsonBody(
          eachLike({
            id: integer(1),
            type: regex(/^(deposit|withdrawal|stake|payout)$/, 'deposit'),
            amount: integer(1_000_000),
            reference: string('deposit:1'),
            businessDate: regex(/^\d{4}-\d{2}-\d{2}$/, '2026-12-10'),
            createdAt: datetime(ISO, '2026-12-10T12:00:00.000Z'),
          }),
        ),
      )
      .executeTest(async (mock) => {
        const history = await withMock(mock.url, () =>
          api<LedgerEntry[]>('/api/wallet/transactions'),
        );
        expect(history.length).toBeGreaterThan(0);
      });
  });

  it('saves a daily deposit limit', async () => {
    await pact
      .addInteraction()
      .given('a logged-in player')
      .uponReceiving('a new daily deposit limit')
      .withRequest('PUT', '/api/account/deposit-limit', (req) =>
        req
          .headers({ 'Content-Type': 'application/json' })
          .jsonBody({ dailyLimit: integer(500_000) }),
      )
      .willRespondWith(200, (res) => res.jsonBody({ dailyDepositLimit: integer(500_000) }))
      .executeTest(async (mock) => {
        const saved = await withMock(mock.url, () =>
          api('/api/account/deposit-limit', { method: 'PUT', body: { dailyLimit: 500_000 } }),
        );
        expect(saved).toEqual({ dailyDepositLimit: 500_000 });
      });
  });
});

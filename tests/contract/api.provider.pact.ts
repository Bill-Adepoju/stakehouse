/**
 * Provider verification: replays every interaction in the web app's pact against the real,
 * running API. Provider states create real data through the API (players, money,
 * fixtures), and a request filter logs the replayed request in as that state's player.
 */
import { describe, expect, it } from '@jest/globals';
import { Verifier } from '@pact-foundation/pact';
import { API, createFixture, createPlayer, fund } from '../api/helpers/stack.ts';

let token = '';

async function playerState(funded: boolean): Promise<Record<string, number>> {
  const player = await createPlayer();
  if (funded) await fund(player, 1_000_000);
  token = player.token;
  const fixture = await createFixture({ home: 2, draw: 3, away: 4 });
  return { selectionId: fixture.home };
}

describe('stakehouse-api honours the stakehouse-web contract', () => {
  it('verifies every interaction', async () => {
    const verification = new Verifier({
      provider: 'stakehouse-api',
      providerBaseUrl: API,
      pactUrls: ['pacts/stakehouse-web-stakehouse-api.json'],
      logLevel: 'warn',
      stateHandlers: {
        'an open fixture': async () => {
          await createFixture();
          return {};
        },
        'a logged-in player': async () => {
          token = (await createPlayer()).token;
          return {};
        },
        'a funded player and an open fixture': () => playerState(true),
        'a player with no money and an open fixture': () => playerState(false),
      },
      // The pact has no credentials; act as the player the state just created.
      requestFilter: (
        req: { headers: Record<string, string | string[] | undefined> },
        _res: unknown,
        next: () => void,
      ) => {
        if (token) req.headers.authorization = `Bearer ${token}`;
        next();
      },
    }).verifyProvider();

    // Rejects with every mismatched interaction if the API breaks the contract.
    await expect(verification).resolves.toBeDefined();
  });
});

/**
 * Setup through HTTP, behaviour through the UI: these commands create players, money and
 * fixtures via the API so each spec spends its browser time on what it is testing.
 */
import type { AxeResults, ElementContext, RunOptions } from 'axe-core';

export interface Player {
  id: number;
  name: string;
  email: string;
  password: string;
}

export interface Fixture {
  id: number;
  home: string;
  away: string;
  selections: { id: number; outcome: 'home' | 'draw' | 'away'; odds: number }[];
}

interface Odds {
  home: number;
  draw: number;
  away: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable {
      /** Signs up a new player through the API; the browser is then logged in (cookie). */
      signUp(): Chainable<Player>;
      /** Deposits through the real provider + webhook flow and waits for it to land. */
      fund(amount: number): Chainable<void>;
      /** Creates a fresh fixture (admin API) with the given decimal odds. */
      createFixture(odds?: Odds): Chainable<Fixture>;
      /** Settles a fixture (admin API). */
      settle(fixtureId: number, result: 'home' | 'draw' | 'away'): Chainable<void>;
      /** Runs axe-core on the page (or a part of it) and fails on any WCAG A/AA violation. */
      checkA11y(context?: ElementContext): Chainable<void>;
    }
  }
}

const api = (): string => Cypress.expose('apiUrl') as string;
const admin = (): Record<string, string> => ({
  'x-admin-token': Cypress.expose('adminToken') as string,
});

Cypress.Commands.add('signUp', () => {
  const player = {
    name: 'Tolu Bello',
    email: `e2e_${String(Date.now())}_${String(Cypress._.random(1e6))}@example.test`,
    password: 'Passw0rd!',
    dateOfBirth: '1994-03-02',
  };
  return cy
    .request('POST', `${api()}/api/auth/signup`, player)
    .its('body.user.id')
    .then((id: number) => ({
      id,
      name: player.name,
      email: player.email,
      password: player.password,
    }));
});

Cypress.Commands.add('fund', (amount: number) => {
  cy.request({
    method: 'POST',
    url: `${api()}/api/wallet/deposits`,
    headers: { 'Idempotency-Key': crypto.randomUUID() },
    body: { amount },
  })
    .its('body.id')
    .then((id: number) => {
      const poll = (attempt: number): void => {
        cy.request(`${api()}/api/wallet/deposits/${String(id)}`)
          .its('body.status')
          .then((status: string) => {
            if (status === 'pending' && attempt < 40) {
              // Polling the provider webhook: a short fixed pause between status reads.
              // eslint-disable-next-line cypress/no-unnecessary-waiting
              cy.wait(150, { log: false });
              poll(attempt + 1);
            } else {
              expect(status, 'funding deposit').to.equal('succeeded');
            }
          });
      };
      poll(0);
    });
});

Cypress.Commands.add('createFixture', (odds: Odds = { home: 2, draw: 3, away: 4 }) =>
  cy
    .request({
      method: 'POST',
      url: `${api()}/api/admin/fixtures`,
      headers: admin(),
      body: { home: `Home ${String(Date.now()).slice(-5)}`, away: 'Away United', odds },
    })
    .its('body'),
);

Cypress.Commands.add('settle', (fixtureId: number, result: 'home' | 'draw' | 'away') => {
  cy.request({
    method: 'POST',
    url: `${api()}/api/admin/fixtures/${String(fixtureId)}/settle`,
    headers: admin(),
    body: { result },
  });
});

const WCAG_AA: RunOptions = {
  runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
};

Cypress.Commands.add('checkA11y', (context?: ElementContext) => {
  cy.readFile('node_modules/axe-core/axe.min.js', { log: false })
    .then((source: string) => {
      cy.window({ log: false }).then((win) => {
        const w = win as Cypress.AUTWindow & {
          axe?: { run: (c: unknown, o: RunOptions) => Promise<AxeResults> };
        };
        if (!w.axe) w.eval(source);
        return cy.wrap(w.axe?.run(context ?? win.document, WCAG_AA), { log: false });
      });
    })
    .then((results) => {
      const violations = (results as AxeResults).violations;
      for (const v of violations) {
        Cypress.log({
          name: 'a11y',
          message: `${v.id} (${String(v.impact)}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
        });
      }
      // A string, not an array, so the failure message names every rule and element.
      const summary = violations
        .map(
          (v) =>
            `${v.id} (${String(v.impact)}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
        )
        .join(' | ');
      expect(summary, 'WCAG 2.2 A/AA violations').to.equal('');
    });
});

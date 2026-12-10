/**
 * Visual regression for the two screens where layout mistakes cost money: the bet slip
 * and the wallet. Every API response is stubbed with fixed data, so a snapshot only
 * changes when the UI changes, never because of the database or the clock.
 *
 * Runs inside the pinned cypress/included image (`npm run test:visual`) so the baseline
 * renders identically on every machine.
 */
const profile = {
  id: 1,
  name: 'Amaka Obi',
  email: 'amaka@example.test',
  dateOfBirth: '1993-07-21',
  balance: 1_234_550,
  dailyDepositLimit: 5_000_000,
  depositedToday: 1_500_000,
  excludedUntil: null,
};

const fixtures = [
  { id: 1, home: 'Lagos Lions', away: 'Abuja Eagles', odds: [1833, 3400, 4250] },
  { id: 2, home: 'Kano Pillars', away: 'Enugu Rangers', odds: [2375, 3100, 2900] },
  { id: 3, home: 'Ibadan Hawks', away: 'Port Harcourt Sharks', odds: [1909, 3250, 3800] },
].map((f, i) => ({
  id: f.id,
  home: f.home,
  away: f.away,
  kickoff: `2026-12-12T${String(14 + i * 2)}:00:00.000Z`,
  status: 'open',
  result: null,
  selections: (['home', 'draw', 'away'] as const).map((outcome, j) => ({
    id: f.id * 10 + j,
    outcome,
    odds: f.odds[j],
  })),
}));

const transactions = [
  { id: 4, type: 'payout', amount: 435_338, reference: 'bet:2', businessDate: '2026-12-11' },
  { id: 3, type: 'stake', amount: -100_000, reference: 'bet:2', businessDate: '2026-12-10' },
  {
    id: 2,
    type: 'withdrawal',
    amount: -250_000,
    reference: 'withdrawal',
    businessDate: '2026-12-10',
  },
  { id: 1, type: 'deposit', amount: 1_149_212, reference: 'deposit:1', businessDate: '2026-12-09' },
].map((t) => ({ ...t, createdAt: '2026-12-10T12:00:00.000Z' }));

beforeEach(() => {
  cy.intercept('GET', '**/api/me', profile);
  cy.intercept('GET', '**/api/fixtures', fixtures);
  cy.intercept('GET', '**/api/wallet/transactions', transactions);
});

for (const [device, width, height] of [
  ['desktop', 1280, 900],
  ['mobile', 390, 844],
] as const) {
  describe(`Visual (${device})`, () => {
    beforeEach(() => {
      cy.viewport(width, height);
    });

    it('bet slip with an accumulator and a stake', () => {
      cy.visit('/');
      cy.get('[data-testid=price-10]').click();
      cy.get('[data-testid=price-20]').click();
      // Blur so the blinking caret and focus ring can't make the snapshot flaky.
      cy.get('[data-testid=stake-input]').type('1000');
      cy.get('[data-testid=stake-input]').blur();
      cy.get('[data-testid=slip-payout]').should('have.text', '₦4,353.38');
      cy.get('[data-testid=bet-slip]').matchImageSnapshot(`bet-slip-${device}`);
    });

    it('wallet with balance and history', () => {
      cy.visit('/wallet');
      cy.get('[data-testid=transactions] tbody tr').should('have.length', 4);
      cy.get('main').matchImageSnapshot(`wallet-${device}`);
    });
  });
}

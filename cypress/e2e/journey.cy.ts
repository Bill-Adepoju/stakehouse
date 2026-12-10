/**
 * The whole player journey through the UI: sign up → deposit → bet → settle → withdraw.
 * Only settlement goes through the API, because in production a results feed does it.
 */
describe('Player journey', () => {
  it('@smoke signs up, deposits, bets, wins and withdraws', () => {
    cy.createFixture({ home: 2.5, draw: 3.2, away: 2.9 }).then((fixture) => {
      const email = `journey_${String(Date.now())}@example.test`;

      cy.visit('/signup');
      cy.get('[data-testid=name]').type('Amaka Obi');
      cy.get('[data-testid=email]').type(email);
      cy.get('[data-testid=date-of-birth]').type('1993-07-21');
      cy.get('[data-testid=password]').type('Passw0rd!');
      cy.get('[data-testid=submit]').click();
      cy.get('[data-testid=user-name]').should('have.text', 'Amaka Obi');

      cy.visit('/wallet');
      cy.get('[data-testid=deposit-amount]').type('10000');
      cy.get('[data-testid=deposit-submit]').click();
      cy.get('[data-testid=wallet-message]', { timeout: 15_000 }).should(
        'contain',
        'added to your wallet',
      );
      cy.get('[data-testid=wallet-balance]').should('have.text', '₦10,000.00');

      cy.visit('/');
      const home = fixture.selections.find((s) => s.outcome === 'home');
      cy.get(`[data-testid=price-${String(home?.id)}]`).click();
      cy.get('[data-testid=slip-type]').should('have.text', 'Single');
      cy.get('[data-testid=stake-input]').type('2000');
      cy.get('[data-testid=slip-payout]').should('have.text', '₦5,000.00');
      cy.get('[data-testid=place-bet]').click();
      cy.get('[data-testid=bet-placed]').should('contain', 'to return ₦5,000.00');
      cy.get('[data-testid=balance]').should('have.text', '₦8,000.00');

      cy.settle(fixture.id, 'home');

      cy.visit('/bets');
      cy.get('[data-testid=bets] > li').first().as('bet');
      cy.get('@bet').find('[data-testid=bet-status]').should('have.text', 'won');
      cy.get('[data-testid=balance]').should('have.text', '₦13,000.00');

      cy.visit('/wallet');
      cy.get('[data-testid=withdraw-amount]').type('13000');
      cy.get('[data-testid=withdraw-submit]').click();
      cy.get('[data-testid=wallet-message]').should('contain', 'on its way to your bank');
      cy.get('[data-testid=wallet-balance]').should('have.text', '₦0.00');
      cy.get('[data-testid=transactions] tbody tr').should('have.length', 4);
    });
  });
});

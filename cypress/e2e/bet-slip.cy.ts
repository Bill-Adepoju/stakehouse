describe('Bet slip', () => {
  beforeEach(() => {
    cy.signUp();
    cy.fund(1_000_000); // ₦10,000
  });

  it('@bug:stake-input-label gives the stake field an accessible name', () => {
    cy.createFixture().then((f) => {
      cy.visit('/');
      cy.get(`[data-testid=price-${String(f.selections[0]?.id)}]`).click();

      // The label must point at the stake field, so screen readers announce "Stake (₦)".
      cy.contains('label', 'Stake (₦)').should('have.attr', 'for', 'stake');
      cy.get('#stake').should('have.attr', 'data-testid', 'stake-input');
    });
  });

  it('@bug:acca-rounding shows the exact accumulator return', () => {
    cy.createFixture({ home: 1.833, draw: 3.4, away: 4.2 }).then((a) => {
      cy.createFixture({ home: 2.375, draw: 3, away: 3 }).then((b) => {
        cy.visit('/');
        cy.get(`[data-testid=price-${String(a.selections[0]?.id)}]`).click();
        cy.get(`[data-testid=price-${String(b.selections[0]?.id)}]`).click();
        cy.get('[data-testid=slip-type]').should('have.text', 'Accumulator · 2 legs');
        cy.get('[data-testid=slip-odds]').should('have.text', '4.353');

        cy.get('[data-testid=stake-input]').type('1000');
        cy.get('[data-testid=slip-payout]').should('have.text', '₦4,353.38');
      });
    });
  });

  for (const [label, stake] of [
    ['negative', '-50'],
    ['zero', '0'],
    ['non-numeric', 'ten'],
  ] as const) {
    it(`blocks a ${label} stake in the UI and sends nothing`, () => {
      cy.createFixture().then((f) => {
        cy.intercept('POST', '**/api/bets').as('placeBet');
        cy.visit('/');
        cy.get(`[data-testid=price-${String(f.selections[0]?.id)}]`).click();
        cy.get('[data-testid=stake-input]').type(stake);
        cy.get('[data-testid=place-bet]').click();

        cy.get('[data-testid=stake-error]').should('be.visible');
        cy.get('[data-testid=stake-input]').should('have.attr', 'aria-invalid', 'true');
        cy.get('@placeBet.all').should('have.length', 0);
      });
    });
  }

  it('keeps one selection per match and lets the player remove it', () => {
    cy.createFixture().then((f) => {
      const [home, draw] = f.selections;
      cy.visit('/');
      cy.get(`[data-testid=price-${String(home?.id)}]`).click();
      cy.get(`[data-testid=price-${String(home?.id)}]`).should('have.attr', 'aria-pressed', 'true');
      cy.get(`[data-testid=price-${String(draw?.id)}]`).click();

      cy.get(`[data-testid=price-${String(home?.id)}]`).should(
        'have.attr',
        'aria-pressed',
        'false',
      );
      cy.get('[data-testid=slip-type]').should('have.text', 'Single');

      cy.get('[data-testid=bet-slip]').find('button[aria-label^="Remove"]').click();
      cy.get('[data-testid=slip-empty]').should('be.visible');
    });
  });

  it('shows the API reason when the balance is too low', () => {
    cy.createFixture().then((f) => {
      cy.visit('/');
      cy.get(`[data-testid=price-${String(f.selections[0]?.id)}]`).click();
      cy.get('[data-testid=stake-input]').type('20000');
      cy.get('[data-testid=place-bet]').click();

      cy.get('[data-testid=slip-error]').should(
        'have.text',
        'Your balance is too low for this stake',
      );
    });
  });
});

describe('Money display', () => {
  it('@bug:currency-no-kobo shows balances with kobo', () => {
    cy.signUp();
    cy.fund(500_050); // ₦5,000.50
    cy.visit('/wallet');

    cy.get('[data-testid=wallet-balance]').should('have.text', '₦5,000.50');
    cy.get('[data-testid=balance]').should('have.text', '₦5,000.50');
    cy.get('[data-testid=tx-deposit]').should('contain', '₦5,000.50');
  });
});

describe('Safer gambling in the UI', () => {
  beforeEach(() => {
    cy.signUp();
  });

  it('turns away an under-18 at sign-up with a clear reason', () => {
    cy.clearCookies();
    cy.visit('/signup');
    cy.get('[data-testid=name]').type('Young Player');
    cy.get('[data-testid=email]').type(`kid_${String(Date.now())}@example.test`);
    cy.get('[data-testid=date-of-birth]').type('2012-01-01');
    cy.get('[data-testid=password]').type('Passw0rd!');
    cy.get('[data-testid=submit]').click();

    cy.get('[data-testid=auth-error]').should('have.text', 'You must be 18 or older to sign up');
    cy.location('pathname').should('eq', '/signup');
  });

  it('enforces a daily deposit limit set by the player', () => {
    cy.visit('/account');
    cy.get('[data-testid=limit-input]').type('5000');
    cy.get('[data-testid=limit-submit]').click();
    cy.get('[data-testid=limit-summary]').should('contain', 'of ₦5,000.00 used today');

    cy.visit('/wallet');
    cy.get('[data-testid=deposit-amount]').type('6000');
    cy.get('[data-testid=deposit-submit]').click();
    cy.get('[data-testid=wallet-message]').should(
      'have.text',
      'This deposit would exceed your daily limit',
    );
  });

  it('self-exclusion blocks betting in the UI', () => {
    cy.fund(100_000);
    cy.createFixture().then((f) => {
      cy.visit('/account');
      cy.get('[data-testid=exclusion-days]').select('7');
      cy.get('[data-testid=exclusion-submit]').click();
      cy.get('[data-testid=excluded-until]').should('contain', 'Betting and deposits are blocked');

      cy.visit('/');
      cy.get(`[data-testid=price-${String(f.selections[0]?.id)}]`).click();
      cy.get('[data-testid=stake-input]').type('100');
      cy.get('[data-testid=place-bet]').click();
      cy.get('[data-testid=slip-error]').should('contain', 'self-excluded');
    });
  });
});

/**
 * Automated WCAG 2.2 A/AA checks (axe-core) on every page a player uses, in the states
 * that matter: forms, an open bet slip, populated tables.
 */
describe('Accessibility', () => {
  it('sign-up page has no WCAG A/AA violations', () => {
    cy.visit('/signup');
    cy.get('[data-testid=signup-form]').should('be.visible');
    cy.checkA11y();
  });

  it('@bug:stake-input-label odds page with an open bet slip has no violations', () => {
    cy.signUp();
    cy.createFixture().then((f) => {
      cy.visit('/');
      cy.get(`[data-testid=price-${String(f.selections[0]?.id)}]`).click();
      cy.get('[data-testid=stake-input]').should('be.visible');
      cy.checkA11y();
    });
  });

  it('wallet with history has no violations', () => {
    cy.signUp();
    cy.fund(250_000);
    cy.visit('/wallet');
    cy.get('[data-testid=transactions]').should('be.visible');
    cy.checkA11y();
  });

  it('safer gambling page has no violations', () => {
    cy.signUp();
    cy.visit('/account');
    cy.get('[data-testid=limit-form]').should('be.visible');
    cy.checkA11y();
  });

  it('my bets page has no violations', () => {
    cy.signUp();
    cy.visit('/bets');
    cy.contains('h1', 'My bets').should('be.visible');
    cy.checkA11y();
  });
});

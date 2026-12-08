import {
  businessIdentifier, businessUrl, interceptBusinessDashExceptDetails, interceptCommon, paidFiling,
  tempFilingsUrl, tempIdentifier
} from './bootstrap-helpers'

// After a bootstrap filing completes, auth's affiliation lags the LEAR commit briefly, so the
// dashboard retries a 401 or 403 on the temp filing fetch and, right after the redirect, on the business fetch.
// LEAR refuses with a 401 when the login is no longer valid and a 403 for a logged in user without access.
const refusals = [
  {
    statusCode: 401,
    dialogTitle: 'Session Expired',
    dialogText: 'your session has expired',
    dialogButtons: ['Cancel', 'Log In']
  },
  {
    statusCode: 403,
    dialogTitle: 'Access Restricted',
    dialogText: 'permission to access this business',
    dialogButtons: ['Go to Business Registry Dashboard']
  }
]

context('Bootstrap filing - affiliation lag', () => {
  it('retries a 401 on the temp dashboard and renders without the error dialog', () => {
    interceptCommon()
    // most recently defined intercept wins; the 401 falls away after one hit
    cy.intercept('GET', tempFilingsUrl, paidFiling).as('tempFilings')
    cy.intercept({ method: 'GET', url: tempFilingsUrl, times: 1 }, { statusCode: 401, body: {} }).as('tempFilings401')

    cy.visit(`/${tempIdentifier}`)
    cy.wait('@tempFilings401')
    cy.wait('@tempFilings', { timeout: 10000 })

    cy.get('[data-cy="filingHistoryItem-header"]').should('exist')
    cy.get('[data-cy="bcros-dialog"]').should('not.exist')
  })

  refusals.forEach(({ statusCode, dialogTitle, dialogText, dialogButtons }) => {
    it(`retries a ${statusCode} on the business fetch when redirected from a completed bootstrap filing`, () => {
      interceptCommon()
      cy.fixture('businessBEN').then((business) => {
        business.identifier = businessIdentifier
        interceptBusinessDashExceptDetails(business)
        cy.intercept('GET', businessUrl, { business }).as('getBusinessInfo')
        cy.intercept({ method: 'GET', url: businessUrl, times: 1 }, { statusCode, body: {} })
          .as('getBusinessInfoRefused')

        cy.visit(`/${businessIdentifier}?bootstrap=${tempIdentifier}`)
        cy.wait('@getBusinessInfoRefused')
        cy.wait('@getBusinessInfo', { timeout: 10000 })

        cy.get('[data-cy="business-details-name"]').should('contain.text', business.legalName)
        cy.get('[data-cy="bcros-dialog"]').should('not.exist')
      })
    })

    it(`shows the ${dialogTitle} dialog on a ${statusCode} for a normal business load`, () => {
      interceptCommon()
      cy.fixture('businessBEN').then((business) => {
        business.identifier = businessIdentifier
        interceptBusinessDashExceptDetails(business)
        cy.intercept('GET', businessUrl, { statusCode, body: {} }).as('getBusinessInfoRefused')

        cy.visit(`/${businessIdentifier}`)
        cy.wait('@getBusinessInfoRefused')

        cy.get('[data-cy="bcros-dialog"]').find('[data-cy="bcros-dialog-title"]').should('have.text', dialogTitle)
        cy.get('[data-cy="bcros-dialog"]').find('[data-cy="bcros-dialog-text"]').should('contain.text', dialogText)
        cy.get('[data-cy="bcros-dialog"]').find('[data-cy="bcros-dialog-btn"]')
          .should('have.length', dialogButtons.length)
          .each((button, index) => cy.wrap(button).should('contain.text', dialogButtons[index]))
        // no retry without the bootstrap marker
        cy.wait(2000)
        cy.get('@getBusinessInfoRefused.all').should('have.length', 1)
      })
    })
  })
})

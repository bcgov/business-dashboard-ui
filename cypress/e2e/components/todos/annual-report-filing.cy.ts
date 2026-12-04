context('TODOs -> Annual Report Todo Task', () => {
  const formatDueDate = (date: string) => {
    const [year, month, day] = date.split('-').map(Number)
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    }).format(new Date(year, month - 1, day))
  }

  it('Annual report filing to-do item is rendered and working as expected', () => {
    cy.visitBusinessDashFor('businessInfo/ben/active.json', undefined, false, false, 'taskAR.json')

    cy.fixture('todos/taskAR.json').then((afrMockResponse) => {
      const identifier = afrMockResponse.tasks[0].task.todo.business.identifier
      const arYear = afrMockResponse.tasks[0].task.todo.header.ARFilingYear
      const arDueDate = formatDueDate(afrMockResponse.tasks[0].task.todo.header.arDueDate)

      cy.get('[data-cy="header_todo"]')
        .should('exist')
        .contains('To Do (1)')

      cy.get('[data-cy="body_todo"]')
        .should('exist')
        .find('[data-cy="todoItemList"]')
        .should('exist').as('todoList')

      // verify annual report filing todo item exists
      cy.get('@todoList')
        .find('[data-cy="todoItem-header-annualReport"]')
        .should('have.length', 1).as('todoItem')

      // verify title and inline due date exist, and the checkbox and verify text are gone
      cy.get('@todoItem')
        .find('[data-cy="todoItem-label-annualReport"]')
        .should('exist')
        .within(() => {
          cy.contains(`File ${arYear} Annual Report`)
          cy.get('[data-cy="todoItem-dueDate-annualReport"]')
            .should('exist')
            .and('contain.text', `Due: ${arDueDate}`)
          cy.contains('Verify your Office Address and Current Directors before filing your Annual Report.')
            .should('not.exist')
          cy.get('[data-cy="todo-checkbox"]').should('not.exist')
        })

      // verify the action button exists and is enabled straight away
      cy.get('@todoItem')
        .find('[data-cy="todoItemActions-annualReport"]')
        .find('button')
        .should('exist').as('actionButton')
        .should('have.text', 'File Annual Report')
        .should('be.enabled')

      // Intercept the GET request for the annual report page
      cy.intercept('GET', '**/annual-report?**').as('getAnnualReportFiling')

      cy.get('@actionButton')
        .click()
        .wait('@getAnnualReportFiling')
        .its('request.url')
        .should('include', `/${identifier}/annual-report?` +
          `accountid=1&businessid=BC0871427&filingId=0&arFilingYear=${arYear}`)
    })
  })

  it('Shows the next annual report as disabled with an explanation until the earlier one is filed', () => {
    cy.visitBusinessDashFor('businessInfo/ben/active.json', undefined, false, false, 'taskTwoARs.json')

    cy.fixture('todos/taskTwoARs.json').then((mockResponse) => {
      const firstYear = mockResponse.tasks[0].task.todo.header.ARFilingYear
      const secondYear = mockResponse.tasks[1].task.todo.header.ARFilingYear
      const firstDueDate = formatDueDate(mockResponse.tasks[0].task.todo.header.arDueDate)
      const secondDueDate = formatDueDate(mockResponse.tasks[1].task.todo.header.arDueDate)

      cy.get('[data-cy="header_todo"]')
        .should('exist')
        .contains('To Do (2)')

      cy.get('[data-cy="body_todo"]')
        .find('[data-cy="todoItemList"]')
        .find('[data-cy="todoItem-header-annualReport"]')
        .should('have.length', 2).as('todoItems')

      // first AR: inline due date, no description, no checkbox, button enabled
      cy.get('@todoItems').eq(0).within(() => {
        cy.get('[data-cy="todoItem-label-annualReport"]').within(() => {
          cy.contains(`File ${firstYear} Annual Report`)
          cy.get('[data-cy="todoItem-dueDate-annualReport"]')
            .should('exist')
            .and('contain.text', `Due: ${firstDueDate}`)
          cy.get('[data-cy="todoItem-description-annualReport"]').should('not.exist')
          cy.get('[data-cy="todo-checkbox"]').should('not.exist')
        })
        cy.get('[data-cy="todoItemActions-annualReport"]')
          .find('button')
          .should('have.text', 'File Annual Report')
          .and('be.enabled')
      })

      // second AR: inline due date, explanation of why it is unavailable, button disabled
      cy.get('@todoItems').eq(1).within(() => {
        cy.get('[data-cy="todoItem-label-annualReport"]').within(() => {
          cy.contains(`File ${secondYear} Annual Report`)
          cy.get('[data-cy="todoItem-dueDate-annualReport"]')
            .should('exist')
            .and('contain.text', `Due: ${secondDueDate}`)
          cy.get('[data-cy="todoItem-description-annualReport"]')
            .should('have.text', `Available after your ${firstYear} Annual Report is filed.`)
          cy.get('[data-cy="todo-checkbox"]').should('not.exist')
        })
        cy.get('[data-cy="todoItemActions-annualReport"]')
          .find('button')
          .should('have.text', 'File Annual Report')
          .and('be.disabled')
      })
    })
  })

  it('Annual report to-do goes to the Corps UI when the migration flag is on', () => {
    cy.setLdFlags({ 'enable-new-feature': 'migrated-annual-report' })
    cy.visitBusinessDashFor('businessInfo/ben/active.json', undefined, false, false, 'taskAR.json')

    cy.intercept('GET', '**/annual-report/**').as('getCorpsAnnualReport')
    cy.get('[data-cy="todoItemActions-annualReport"]').find('button')
      .click()
      .wait('@getCorpsAnnualReport')
      .its('request.url')
      .should('include', '/annual-report/BC0871427?')
      .should('not.include', 'arFilingYear')
  })
})

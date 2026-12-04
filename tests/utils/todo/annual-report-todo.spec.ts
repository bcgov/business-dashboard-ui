import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { FilingTypes } from '@bcrs-shared-components/enums'
import { DefaultRoles } from '../../test-utils'
import { useBcrosBusiness } from '../../../src/stores/business'
import { useBcrosTodos } from '../../../src/stores/todo'
import { buildTodo } from '../../../src/utils/todo/task-todo'
import { formatToMonthDayYear } from '../../../src/utils/date'

const { mockAuthorizedActions } = vi.hoisted(() => ({ mockAuthorizedActions: { value: [] as string[] } }))

mockNuxtImport('useBcrosAccount', () => () => ({
  setAuthorizedActions: (a: string[]) => { mockAuthorizedActions.value = a },
  getAuthorizedActions: () => mockAuthorizedActions.value,
  verifyAccountAuthorizations: () => Promise.resolve(true),
  currentAccount: { id: 1 }
}))

const arTask = (year: number, enabled: boolean, order: number) => ({
  enabled,
  order,
  task: {
    todo: {
      business: {
        identifier: 'BC1234567',
        legalType: 'BC',
        nextAnnualReport: `${year}-01-01T00:00:00.000000+00:00`
      },
      header: {
        name: FilingTypes.ANNUAL_REPORT,
        status: 'NEW',
        ARFilingYear: year,
        arMinDate: `${year}-11-22`,
        arMaxDate: `${year}-12-03`,
        arDueDate: `${year + 1}-01-21`
      }
    }
  }
} as any)

const setBusiness = (legalType: string) => {
  useBcrosBusiness().currentBusiness = {
    identifier: 'BC1234567',
    legalType,
    state: 'ACTIVE',
    warnings: [],
    allowedActions: { filing: { filingTypes: [{ name: FilingTypes.ANNUAL_REPORT, displayName: 'x' }] } }
  } as any
}

describe('Annual Report todo (base company)', () => {
  const tasks = [arTask(2025, true, 1), arTask(2026, false, 2)]

  beforeEach(() => {
    setActivePinia(createPinia())
    mockAuthorizedActions.value = [...DefaultRoles]
    setBusiness('BC')
    useBcrosTodos().tasks = { tasks } as any
  })

  it('formats the due date with the long month name', () => {
    expect(formatToMonthDayYear('2026-03-15', true)).toBe('March 15, 2026')
    expect(formatToMonthDayYear('2026-03-15')).toBe('Mar 15, 2026')
  })

  it('has no checkbox, an inline due date and an active button for the first AR', () => {
    const todo = buildTodo(tasks[0])
    expect(todo.showCheckbox).toBeFalsy()
    expect(todo.checkboxLabel).toBeUndefined()
    expect(todo.showDueDate).toBe(true)
    expect(todo.dueDate).toBe('January 21, 2026')
    expect(todo.description).toBeNull()
    expect(todo.actionButton.disabled).toBe(false)
  })

  it('shows the due date, a description and a disabled button for later ARs', () => {
    const todo = buildTodo(tasks[1])
    expect(todo.showDueDate).toBe(true)
    expect(todo.dueDate).toBe('January 21, 2027')
    expect(todo.description).toBe('Available after your 2025 Annual Report is filed.')
    expect(todo.actionButton.disabled).toBe(true)
  })

  it('shows no description when a disabled AR has no earlier AR', () => {
    const only = arTask(2026, false, 1)
    useBcrosTodos().tasks = { tasks: [only] } as any
    expect(buildTodo(only).description).toBeNull()
  })
})

describe('Annual Report todo (coop)', () => {
  it('keeps the existing subtitle and hides the due date', () => {
    setActivePinia(createPinia())
    mockAuthorizedActions.value = [...DefaultRoles]
    setBusiness('CP')
    const task = arTask(2026, true, 1)
    useBcrosTodos().tasks = { tasks: [task] } as any
    const todo = buildTodo(task)
    expect(todo.subtitle).toBe('(including Address and/or Director Change)')
    expect(todo.showDueDate).toBe(false)
    expect(todo.description).toBeNull()
  })
})

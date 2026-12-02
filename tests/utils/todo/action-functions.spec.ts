import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { FilingTypes } from '@bcrs-shared-components/enums'

import { doFileNow, doResumeFiling } from '~/utils/todo/action-functions'
import { addActionButton } from '~/utils/todo/task-filing/button-loader'
import { AuthorizedActionsE } from '~/enums/authorized-actions-e'
import { useBcrosBusiness } from '~/stores/business'
import { useBcrosLaunchdarkly } from '~/stores/launchdarkly'
import { LDFlags } from '~/enums/ld-flags'

const {
  mockAuthorizedActions,
  mockGoToFilingsUI,
  mockGoToBusinessCorpsUI,
  mockGoToEditUI,
  mockGoToCreateUI,
  mockGoToPersonRolesUI
} = vi.hoisted(() => ({
  mockAuthorizedActions: { value: [] as string[] },
  mockGoToFilingsUI: vi.fn(),
  mockGoToBusinessCorpsUI: vi.fn(),
  mockGoToEditUI: vi.fn(),
  mockGoToCreateUI: vi.fn(),
  mockGoToPersonRolesUI: vi.fn()
}))

// overrides the per-call useBcrosAccount mock from tests/setup.ts so authorized actions are shared
mockNuxtImport('useBcrosAccount', () => {
  return () => ({
    getAuthorizedActions: () => mockAuthorizedActions.value,
    verifyAccountAuthorizations: () => Promise.resolve(true),
    currentAccount: { id: 1 }
  })
})

// overrides the partial useBcrosNavigate mock from tests/setup.ts
mockNuxtImport('useBcrosNavigate', () => {
  return () => ({
    goToBcrosDashboard: vi.fn(),
    goToFilingsUI: mockGoToFilingsUI,
    goToBusinessCorpsUI: mockGoToBusinessCorpsUI,
    goToEditUI: mockGoToEditUI,
    goToCreateUI: mockGoToCreateUI,
    goToPersonRolesUI: mockGoToPersonRolesUI
  })
})

describe('doResumeFiling', () => {
  let getStoredFlagSpy

  const setBusiness = (identifier: string, legalType: string) => {
    useBcrosBusiness().currentBusiness = { identifier, legalType } as any
  }

  /** Mocks the enable-new-feature flag as the comma-separated string; every other flag resolves to an empty list. */
  const setNewFeatures = (features: string[]) => {
    getStoredFlagSpy.mockImplementation((flag: string) =>
      flag === LDFlags.EnableNewFeature ? features.join(',') : [])
  }

  /** Mocks the supported-filings-config flag; every other flag resolves to an empty object. */
  const setSupportedFilingsConfig = (features: object) => {
    getStoredFlagSpy.mockImplementation((flag: string) => flag === LDFlags.SupportedFilingsConfig ? features : {})
  }

  const todoItem = (name: FilingTypes, filingId = 123) => ({ name, filingId } as TodoItemI)

  beforeEach(() => {
    setActivePinia(createPinia())
    const launchdarkly = useBcrosLaunchdarkly()
    vi.spyOn(launchdarkly, 'getFeatureFlag').mockReturnValue(undefined)
    getStoredFlagSpy = vi.spyOn(launchdarkly, 'getStoredFlag')
    setNewFeatures([])
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('AGM location change', () => {
    it('resumes in the Filings UI when the migration flag is off', () => {
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.AGM_LOCATION_CHANGE))

      expect(mockGoToFilingsUI).toHaveBeenCalledWith('/BC1234567/agm-location-chg', { filingId: '123' })
      expect(mockGoToBusinessCorpsUI).not.toHaveBeenCalled()
    })

    it('resumes in the Corps UI with the draft id when the migration flag is on', () => {
      setNewFeatures(['migrated-agm-location-change'])
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.AGM_LOCATION_CHANGE))

      expect(mockGoToBusinessCorpsUI).toHaveBeenCalledWith('/agm-location-change/BC1234567', { draft: '123' })
      expect(mockGoToFilingsUI).not.toHaveBeenCalled()
    })
  })

  describe('change of directors', () => {
    it('resumes in the Filings UI when no migration flag is on', () => {
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.CHANGE_OF_DIRECTORS))

      expect(mockGoToFilingsUI).toHaveBeenCalledWith('/BC1234567/standalone-directors', { filingId: '123' })
      expect(mockGoToPersonRolesUI).not.toHaveBeenCalled()
    })

    it('resumes a base company in the People Roles UI when the corp flag is on', () => {
      setNewFeatures(['migrated-director-change'])
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.CHANGE_OF_DIRECTORS))

      expect(mockGoToPersonRolesUI).toHaveBeenCalledWith('manage-directors/BC1234567/', { draft: '123' })
      expect(mockGoToFilingsUI).not.toHaveBeenCalled()
    })

    it('keeps a base company in the Filings UI when only the coop flag is on', () => {
      setNewFeatures(['migrated-director-change-coop'])
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.CHANGE_OF_DIRECTORS))

      expect(mockGoToFilingsUI).toHaveBeenCalledWith('/BC1234567/standalone-directors', { filingId: '123' })
      expect(mockGoToPersonRolesUI).not.toHaveBeenCalled()
    })

    it('keeps a coop in the Filings UI when only the corp flag is on', () => {
      setNewFeatures(['migrated-director-change'])
      setBusiness('CP1234567', 'CP')

      doResumeFiling(todoItem(FilingTypes.CHANGE_OF_DIRECTORS))

      expect(mockGoToFilingsUI).toHaveBeenCalledWith('/CP1234567/standalone-directors', { filingId: '123' })
      expect(mockGoToPersonRolesUI).not.toHaveBeenCalled()
    })

    it('resumes a coop in the People Roles UI when the coop flag is on', () => {
      setNewFeatures(['migrated-director-change-coop'])
      setBusiness('CP1234567', 'CP')

      doResumeFiling(todoItem(FilingTypes.CHANGE_OF_DIRECTORS))

      expect(mockGoToPersonRolesUI).toHaveBeenCalledWith('manage-directors/CP1234567/', { draft: '123' })
      expect(mockGoToFilingsUI).not.toHaveBeenCalled()
    })

    it('keeps a base company in the Filings UI when both values are listed but only coop matches its type', () => {
      setNewFeatures(['migrated-agm-location-change', 'migrated-director-change-coop'])
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.CHANGE_OF_DIRECTORS))

      expect(mockGoToFilingsUI).toHaveBeenCalledWith('/BC1234567/standalone-directors', { filingId: '123' })
      expect(mockGoToPersonRolesUI).not.toHaveBeenCalled()
    })
  })

  describe('correction', () => {
    const correctionTodoItem = (
      filingId = 123,
      correctedFilingType?: string,
      correctedFilingSubType?: string
    ) => ({
      name: FilingTypes.CORRECTION,
      filingId,
      correctedFilingType,
      correctedFilingSubType
    } as any)

    const supportedFilingsMockConfig = {
      changeOfLiquidators: {
        correction: 'modern',
        filing: 'legacy'
      },
      annualReport: {
        correction: 'legacy',
        filing: 'legacy'
      },
      correction: {
        filing: 'legacy'
      }
    }

    it('resumes in Corps UI when modern correction is configured for base company', () => {
      setSupportedFilingsConfig(supportedFilingsMockConfig)
      setBusiness('BC1234567', 'BC')

      doResumeFiling(correctionTodoItem(123, 'changeOfLiquidators', 'intentToLiquidate'))

      expect(mockGoToBusinessCorpsUI).toHaveBeenCalledWith('/correction/BC1234567/123', undefined)
      expect(mockGoToEditUI).not.toHaveBeenCalled()
    })

    it('resumes in Edit UI when legacy correction is configured', () => {
      setSupportedFilingsConfig(supportedFilingsMockConfig)
      setBusiness('BC1234567', 'BC')

      doResumeFiling(correctionTodoItem(123, 'annualReport'))

      expect(mockGoToEditUI).toHaveBeenCalledWith('/BC1234567/correction/', { 'correction-id': '123' })
      expect(mockGoToBusinessCorpsUI).not.toHaveBeenCalled()
    })

    it('resumes in Edit UI when correcting a correction (checks filing config, not correction)', () => {
      setSupportedFilingsConfig(supportedFilingsMockConfig)
      setBusiness('BC1234567', 'BC')

      doResumeFiling(correctionTodoItem(123, FilingTypes.CORRECTION))

      expect(mockGoToEditUI).toHaveBeenCalledWith('/BC1234567/correction/', { 'correction-id': '123' })
      expect(mockGoToBusinessCorpsUI).not.toHaveBeenCalled()
    })

    it('falls back to Edit UI if correctedFilingType is missing or not configured', () => {
      setSupportedFilingsConfig(supportedFilingsMockConfig)
      setBusiness('BC1234567', 'BC')

      doResumeFiling(correctionTodoItem(123))

      expect(mockGoToEditUI).toHaveBeenCalledWith('/BC1234567/correction/', { 'correction-id': '123' })
      expect(mockGoToBusinessCorpsUI).not.toHaveBeenCalled()
    })

    it('routes a non-base company (e.g. Coop) to Edit UI even if config is modern', () => {
      setSupportedFilingsConfig(supportedFilingsMockConfig)
      setBusiness('CP1234567', 'CP')

      doResumeFiling(correctionTodoItem(123, 'changeOfLiquidators'))

      expect(mockGoToEditUI).toHaveBeenCalledWith('/CP1234567/correction/', { 'correction-id': '123' })
      expect(mockGoToBusinessCorpsUI).not.toHaveBeenCalled()
    })
  })

  describe('court order', () => {
    const expectNoNavigation = () => {
      [mockGoToFilingsUI, mockGoToBusinessCorpsUI, mockGoToEditUI, mockGoToCreateUI, mockGoToPersonRolesUI]
        .forEach(mock => expect(mock).not.toHaveBeenCalled())
    }

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
    })

    it('resumes a base company in the Corps UI with the draft id in the path', () => {
      setNewFeatures(['migrated-court-order'])
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.COURT_ORDER))

      expect(mockGoToBusinessCorpsUI).toHaveBeenCalledWith('/court-order/BC1234567/123', undefined)
    })

    it('does not navigate when the migration flag is off', () => {
      setBusiness('BC1234567', 'BC')

      doResumeFiling(todoItem(FilingTypes.COURT_ORDER))

      expectNoNavigation()
    })

    it('does not navigate for a coop', () => {
      setNewFeatures(['migrated-court-order'])
      setBusiness('CP1234567', 'CP')

      doResumeFiling(todoItem(FilingTypes.COURT_ORDER))

      expectNoNavigation()
    })

    describe('draft todo button', () => {
      const draftButton = () => {
        const item = { name: FilingTypes.COURT_ORDER, status: 'DRAFT', filingId: 123, enabled: true } as any
        addActionButton(item)
        return item.actionButton
      }

      beforeEach(() => {
        mockAuthorizedActions.value = [AuthorizedActionsE.COURT_ORDER_FILING]
      })

      it('is Resume with a delete menu for a migrated base company', () => {
        setNewFeatures(['migrated-court-order'])
        setBusiness('BC1234567', 'BC')

        const button = draftButton()

        expect(button.actionFn).toBe(doResumeFiling)
        expect(button.disabled).toBe(false)
        expect(button.menus).toHaveLength(1)
      })

      it('is delete only when the migration flag is off', () => {
        setBusiness('BC1234567', 'BC')

        const button = draftButton()

        expect(button.actionFn).toBeUndefined()
        expect(button.openDialog).toBe(true)
      })

      it('is absent without the court order permission', () => {
        mockAuthorizedActions.value = []
        setNewFeatures(['migrated-court-order'])
        setBusiness('BC1234567', 'BC')

        expect(draftButton()).toBeUndefined()
      })
    })
  })
})

describe('doFileNow', () => {
  const arTodo = { name: FilingTypes.ANNUAL_REPORT, ARFilingYear: 2026 } as TodoItemI

  const setup = (legalType: string, features: string) => {
    setActivePinia(createPinia())
    useBcrosBusiness().currentBusiness = { identifier: 'BC1234567', legalType } as any
    const launchdarkly = useBcrosLaunchdarkly()
    vi.spyOn(launchdarkly, 'getFeatureFlag').mockReturnValue(undefined)
    vi.spyOn(launchdarkly, 'getStoredFlag').mockImplementation((flag: string) =>
      flag === LDFlags.EnableNewFeature ? features : [])
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('files the AR in the Filings UI when the migration flag is off', () => {
    setup('BC', '')

    doFileNow(arTodo)

    expect(mockGoToFilingsUI).toHaveBeenCalledWith('/BC1234567/annual-report', { filingId: '0', arFilingYear: '2026' })
    expect(mockGoToBusinessCorpsUI).not.toHaveBeenCalled()
  })

  it('files the AR in the Corps UI for a corp when the migration flag is on', () => {
    setup('BEN', 'migrated-court-order,migrated-annual-report')

    doFileNow(arTodo)

    expect(mockGoToBusinessCorpsUI).toHaveBeenCalledWith('/annual-report/BC1234567')
    expect(mockGoToFilingsUI).not.toHaveBeenCalled()
  })

  it('keeps a non corp in the Filings UI even when the migration flag is on', () => {
    setup('CP', 'migrated-annual-report')

    doFileNow(arTodo)

    expect(mockGoToFilingsUI).toHaveBeenCalledWith('/BC1234567/annual-report', { filingId: '0', arFilingYear: '2026' })
    expect(mockGoToBusinessCorpsUI).not.toHaveBeenCalled()
  })
})

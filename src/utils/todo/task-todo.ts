import { v4 as UUIDv4 } from 'uuid'
import { FilingTypes, FilingNames } from '@bcrs-shared-components/enums'
import { AuthorizedActionsE } from '~/enums/authorized-actions-e'
import { doFileNow } from '~/utils/todo/action-functions'
import { getMissingInfoCategories } from '~/utils/todo/missing-info'
import { isAuthorized } from '~/utils/authorizations'

export const buildTodo = (task: TaskI) : TodoItemI | null => {
  const todo = task.task.todo
  const header = todo.header
  let newTodo: TodoItemI | null = null

  if (header) {
    switch (header.name) {
      case FilingTypes.ANNUAL_REPORT:
        newTodo = loadAnnualReportTodo(task)
        break
      case FilingTypes.CONVERSION:
        newTodo = loadConversionTodo(task)
        break
      case FilingTypes.REVIEW_IMPORTED_DATA:
        newTodo = loadReviewImportedDataTodo(task)
        break
      case FilingTypes.TRANSITION:
        newTodo = loadTransitionTodo(task)
        break
      default:
        console.error('ERROR - invalid name in todo header =', header)
        break
    }
  } else {
    console.error('ERROR - invalid header in todo =', todo)
  }
  return newTodo
}

/** Returns the year of the closest earlier AR in the current task list, or null if there is none. */
const getPreviousArYear = (arFilingYear: number): number | null => {
  const tasks = useBcrosTodos().tasks?.tasks ?? []
  const years = tasks
    .map(t => t.task?.todo?.header)
    .filter(h => h?.name === FilingTypes.ANNUAL_REPORT && h.ARFilingYear < arFilingYear)
    .map(h => h.ARFilingYear)
  return years.length ? Math.max(...years) : null
}

/** Loads a NEW Annual Report todo. */
const loadAnnualReportTodo = (task: TaskI) : TodoItemI | null => {
  const t = useNuxtApp().$i18n.t
  const todo = task.task.todo
  const header = todo.header
  const business = useBcrosBusiness()
  const { isBaseCompany } = storeToRefs(business)

  if (!isAuthorized(AuthorizedActionsE.ANNUAL_REPORT_FILING)) {
    return null
  }

  if (business && header) {
    const ARFilingYear = header.ARFilingYear

    // non-base companies (eg, coops) keep the existing subtitle
    const subtitle = (task.enabled && !isBaseCompany.value)
      ? `(${t('text.todoItem.annualReport.subtitle')})`
      : null

    const enabled = task.enabled && !business.isDisableNonBenCorps()

    // NB: for Competent Authority, the isAllowed() always return false so the actionButton remains disabled
    const actionButtonDisabled = !enabled || !business.isAllowed(AllowableActionE.ANNUAL_REPORT)

    // base companies show the due date inline for every NEW AR todo, including disabled ones
    const showDueDate =
      isBaseCompany.value &&
      header.status === FilingStatusE.NEW &&
      header.name === FilingTypes.ANNUAL_REPORT

    // base companies: explain why a later AR is disabled
    const previousArYear = (!task.enabled && isBaseCompany.value)
      ? getPreviousArYear(ARFilingYear)
      : null
    const description = previousArYear
      ? t('text.todoItem.annualReport.availableAfter').replace('AR_YEAR', String(previousArYear))
      : null

    const newTodo: TodoItemI = {
      uiUuid: UUIDv4(),
      filingId: -1, // not falsy
      name: FilingTypes.ANNUAL_REPORT,
      title: `${t('text.todoItem.annualReport.title').replace('AR_YEAR', String(ARFilingYear))}`,
      draftTitle: null,
      subtitle,
      description,
      showDueDate,
      ARFilingYear,
      // NB: get min/max AR dates from header object (not business object)
      // same as loading a draft AR
      arMinDate: header.arMinDate, // COOP only
      arMaxDate: header.arMaxDate, // COOP only
      status: header.status || FilingStatusE.NEW,
      enabled,
      order: task.order,
      nextArDate: dateToString(apiToDate(todo.business.nextAnnualReport), 'YYYY-MM-DD'), // BEN/BC/CC/ULC and CBEN/C/CCC/CUL only
      dueDate: formatToMonthDayYear(header.arMaxDate, true)
    }

    if (header.status === FilingStatusE.NEW) {
      newTodo.actionButton = {
        label: `${t('button.todoItem.fileAnnualReport')}`,
        actionFn: doFileNow,
        disabled: actionButtonDisabled
      } as ActionButtonI
    }

    return newTodo
  } else {
    console.error('ERROR - invalid header or business in todo =', todo)
  }
}

/** Loads a NEW Conversion todo. */
const loadConversionTodo = (task: TaskI) : TodoItemI | null => {
  const t = useNuxtApp().$i18n.t
  // regular users can't file a new conversion
  if (!isAuthorized(AuthorizedActionsE.FIRM_CONVERSION_FILING)) {
    return null
  }

  const todo = task.task.todo
  const header = todo.header
  const business = useBcrosBusiness()

  if (business && header) {
    const newTodo: TodoItemI = {
      uiUuid: UUIDv4(),
      filingId: -1, // not falsy
      name: FilingTypes.CONVERSION,
      title: FilingNames.CONVERSION,
      draftTitle: null,
      status: header.status || FilingStatusE.NEW,
      enabled: task.enabled,
      order: task.order,
      warnings: business.currentBusiness.warnings.map(warning => warning.message),
      expansionContent: TodoExpansionContentE.CONVERSION
    }

    if (header.status === FilingStatusE.NEW) {
      newTodo.actionButton = {
        label: `${t('button.todoItem.fileConversion')}`,
        actionFn: doFileNow,
        disabled: !task.enabled
      } as ActionButtonI
    }

    return newTodo
  } else {
    console.error('ERROR - invalid header or business in todo =', todo)
  }
}

/** Loads a NEW Review Imported Data todo (corps with missing office/director addresses after migration). */
const loadReviewImportedDataTodo = (task: TaskI) : TodoItemI | null => {
  const t = useNuxtApp().$i18n.t
  if (!isAuthorized(AuthorizedActionsE.REVIEW_IMPORTED_DATA_FILING)) {
    return null
  }

  const todo = task.task.todo
  const header = todo.header
  const business = useBcrosBusiness()

  if (business && header) {
    const newTodo: TodoItemI = {
      uiUuid: UUIDv4(),
      filingId: -1, // not falsy
      name: FilingTypes.REVIEW_IMPORTED_DATA,
      title: t('text.todoItem.reviewImportedData.title'),
      titleIcon: 'i-mdi-alert',
      draftTitle: null,
      status: header.status || FilingStatusE.NEW,
      enabled: task.enabled,
      order: task.order,
      warnings: getMissingInfoCategories(business.currentBusiness?.warnings),
      // rendered below the title (always visible, no expansion panel)
      content: TodoContentE.REVIEW_IMPORTED_DATA
    }

    if (header.status === FilingStatusE.NEW) {
      // NB: for Competent Authority, the isAllowed() always return false so the actionButton remains disabled
      newTodo.actionButton = {
        label: `${t('button.todoItem.reviewImportedData')}`,
        actionFn: doFileNow,
        disabled: !task.enabled || !business.isAllowed(AllowableActionE.REVIEW_IMPORTED_DATA)
      } as ActionButtonI
    }

    return newTodo
  } else {
    console.error('ERROR - invalid header or business in todo =', todo)
  }
}

/** Loads a NEW Transition Application todo. */
const loadTransitionTodo = (task: TaskI) : TodoItemI | null => {
  const t = useNuxtApp().$i18n.t
  const todo = task.task.todo
  const header = todo.header
  const business = useBcrosBusiness()
  if (!isAuthorized(AuthorizedActionsE.TRANSITION_FILING)) {
    return null
  }
  if (business && header) {
    const enabled = task.enabled

    // NB: for Competent Authority, the isAllowed() always return false so the actionButton remains disabled
    const actionButtonDisabled = !task.enabled || !business.isAllowed(AllowableActionE.TRANSITION)

    const newTodo: TodoItemI = {
      uiUuid: UUIDv4(),
      checkboxDisabled: !business.isAllowed(AllowableActionE.TRANSITION),
      checkboxLabel: t('text.todoItem.transition.checkbox'),
      checkboxTextPath: 'text.todoItem.transition.text',
      draftTitle: null,
      enabled,
      filingId: -1, // not falsy
      name: FilingTypes.TRANSITION,
      order: task.order,
      showCheckbox: enabled,
      status: header.status || FilingStatusE.NEW,
      title: t('text.todoItem.transition.title')
    }

    if (header.status === FilingStatusE.NEW) {
      newTodo.actionButton = {
        label: `${t('button.todoItem.beginApplication')}`,
        actionFn: doFileNow,
        disabled: actionButtonDisabled
      } as ActionButtonI
    }

    return newTodo
  } else {
    console.error('ERROR - invalid header or business in todo =', todo)
  }
}

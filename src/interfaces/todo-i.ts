import type { FilingTypes } from '@bcrs-shared-components/enums'

export interface ActionButtonI {
  label: string
  actionFn?: Function
  openDialog?: boolean
  disabled?: boolean
  menus?: ActionButtonI[]
  icon?: string
}

/**
 * A Todo List item (ie, local object).
 * See also TaskI.
 */
export interface TodoItemI {
  uiUuid: string
  draftTitle: string
  enabled: boolean
  filingId: number
  name: FilingTypes
  order: number
  status: string
  title: string
  subtitle?: string // Todo ARs (non-base companies) and Draft IAs only
  description?: string // Todo ARs (base companies) only: why the todo is disabled
  content?: TodoContentE,
  showCheckbox?: boolean
  showDueDate?: boolean
  checkboxDisabled?: boolean
  checkboxLabel?: string
  checkboxTextPath?: string
  actionButton?: ActionButtonI
  expansionContent?: TodoExpansionContentE,
  comments?: Array<any> // always [] and never used

  // filings only
  paymentMethod?: PaymentMethodE
  paymentToken?: number
  payErrorObj?: PaymentErrorI
  isPayCompleted?: boolean

  // ARs only
  ARFilingYear?: number // YYYY

  // COOP ARs only
  arMinDate?: string // YYYY-MM-DD
  arMaxDate?: string // YYYY-MM-DD

  // BCOMP ARs only
  nextArDate?: string // YYYY-MM-DD
  dueDate?: string // eg, "April 9, 2021"

  // corrections only
  comment?: string
  correctedFilingId?: number
  correctedFilingType?: FilingTypes
  correctedFilingSubType?: FilingSubTypeE

  // conversions and review imported data only
  warnings?: Array<string>

  // review imported data only
  titleIcon?: string

  // IAs and registrations only
  isEmptyFiling?: boolean
  nameRequest?: NameRequestI

  // alterations only
  legalType?: string
  isAlteringToBen?: boolean

  // Any filing that can have a subtype
  // Current examples: Dissolution, restoration and low volume(Receiver and Liquidator management) filings
  filingSubType?: FilingSubTypeE

  // affiliation invitations only
  affiliationInvitationDetails?: {
    id: number
    fromOrgName: string
    additionalMessage?: string
  }

  // continuation ins only
  submitter?: string
  submittedDate?: Date
  latestReviewComment?: string
}

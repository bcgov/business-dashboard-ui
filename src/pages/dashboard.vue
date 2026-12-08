<script setup lang="ts">
import { CorpTypeCd, FilingTypes } from '@bcrs-shared-components/enums'
import { isAuthorized } from '~/utils/authorizations'
import { AuthorizedActionsE } from '~/enums/authorized-actions-e'
import { formatToMonthDayYear } from '~/utils/date'
import { isGoodStandingAlertApplicable, sortBySeverity } from '~/utils/alert'
import { hasMissingInfoOutsideReviewTodo } from '~/utils/todo/missing-info'
import { isNewFeatureEnabled } from '~/utils/feature-flags'

const route = useRoute()
const t = useNuxtApp().$i18n.t

const business = useBcrosBusiness()
const {
  currentParties, currentBusinessAddresses, currentBusiness, isEntityCoop, isBaseCompany, isEntityFirm, isHistorical
} = storeToRefs(business)

const { goToEditUI, goToFilingsUI, goToPersonRolesUI } = useBcrosNavigate()

const bootstrap = useBcrosBusinessBootstrap()
const {
  bootstrapFiling, bootstrapFilingType, bootstrapIdentifier, bootstrapLegalType, bootstrapCompletedBusinessIdentifier
} = storeToRefs(bootstrap)

const { todos } = storeToRefs(useBcrosTodos())
const { getPendingCoa } = useBcrosFilings()
const { filings, loading: filingsLoading } = storeToRefs(useBcrosFilings())
const { pendingFilings } = storeToRefs(useBcrosBusinessBootstrap())
const toast = useToast()
const initialDateString = ref<Date | undefined>(undefined)
const ui = useBcrosDashboardUi()
const { isCAAccount } = storeToRefs(useBcrosAccount())

const hasDirectors = computed(() => {
  if (currentParties.value?.parties && currentParties.value?.parties.length > 0) {
    return containRole(RoleTypeE.DIRECTOR)
  }
  return false
})

const hasPartners = computed(() => {
  if (currentParties.value?.parties && currentParties.value.parties.length > 0) {
    return containRole(RoleTypeE.PARTNER)
  }
  return false
})

const hasProprietor = computed(() => {
  if (currentParties.value?.parties && currentParties.value.parties.length > 0) {
    return containRole(RoleTypeE.PROPRIETOR)
  }
  return false
})

const hasCustodian = computed(() => {
  if (currentParties.value?.parties && currentParties.value.parties.length > 0) {
    return containRole(RoleTypeE.CUSTODIAN)
  }
  return false
})

const showCustodian = computed(() => {
  return hasCustodian.value && currentBusiness.value.state === BusinessStateE.HISTORICAL
})

const isAuthorizedAddStaffFiling = computed(() => {
  return isAuthorized(AuthorizedActionsE.STAFF_FILINGS) ||
         isAuthorized(AuthorizedActionsE.COURT_ORDER_FILING) ||
         isAuthorized(AuthorizedActionsE.FIRM_CONVERSION_FILING) ||
         isAuthorized(AuthorizedActionsE.ADMIN_DISSOLUTION_FILING) ||
         isAuthorized(AuthorizedActionsE.RESTORATION_REINSTATEMENT_FILING) ||
         isAuthorized(AuthorizedActionsE.CONSENT_AMALGAMATION_OUT_FILING) ||
         isAuthorized(AuthorizedActionsE.CONSENT_CONTINUATION_OUT_FILING)
})

const bootstrapOfficeTitle = computed(() => {
  return bootstrapFilingType.value === FilingTypes.REGISTRATION
    ? t('title.section.businessAddresses')
    : t('title.section.officeAddresses')
})
const bootstrapOffices = computed(() => {
  return bootstrapFilingType.value === FilingTypes.REGISTRATION
    ? [{}]
    : [{ title: t('label.address.officeType.registered'), field: 'registeredOffice' },
        { title: t('label.address.officeType.records'), field: 'recordsOffice' }]
})

const bootstrapPartiesTitle = computed(() => {
  if (bootstrapFilingType.value === FilingTypes.REGISTRATION) {
    return bootstrapLegalType.value === CorpTypeCd.SOLE_PROP
      ? t('title.section.proprietor')
      : t('title.section.partners')
  }
  return t('title.section.currentDirectors')
})

// check if the business has a party that has a certain role type
const containRole = (roleType) => {
  return currentParties.value?.parties?.find(party =>
    party.roles.find(role => role.roleType === roleType && !role.cessationDate)
  )
}

const fetchBusinessDetailsWithDelay = async (identifier: string) => {
  try {
    const slimBusiness = await business.getBusinessDetails(identifier, undefined, true)
    const lastModifiedDate = slimBusiness?.lastModified ? apiToDate(slimBusiness.lastModified) : null
    const initialDate = business.initialDateString ? business.initialDateString : null

    if (lastModifiedDate && initialDate && lastModifiedDate.getTime() > initialDate.getTime()) {
      toast.add({
        id: 'outdated_data',
        title: 'Details on this page have been updated. Refresh to view the latest information.',
        timeout: 0,
        actions: [{
          label: 'Refresh',
          variant: 'refresh',
          color: 'primary',
          click: () => {
            reloadBusinessInfo()
          }
        }]
      })
    }
  } catch (error) {
    console.error('Error fetching business details:', error)
  }
}

let pollingInterval: NodeJS.Timer | null = null
let startTime: number = 0

const startPolling = (identifier: string) => {
  if (pollingInterval) { return } // Prevent starting if polling is active

  startTime = Date.now()

  const poll = () => {
    const elapsedTime = Date.now() - startTime
    let interval = 1000 // Default to 1 second

    if (elapsedTime < 10000) {
      interval = 1000 // Poll every 1 second for 10 seconds
    } else if (elapsedTime < 60000) {
      interval = 10000 // Poll every 10 seconds for next 50 seconds
    } else if (elapsedTime < 1800000) {
      interval = 60000 // Poll every 1 minute for next 29 minutes
    } else {
      interval = 3600000
    } // Poll every 1 hour after 30 minutes

    fetchBusinessDetailsWithDelay(identifier)
    pollingInterval = setTimeout(poll, interval)
  }

  poll()
}

const stopPolling = () => {
  if (pollingInterval) { clearTimeout(pollingInterval) }
  pollingInterval = null
}

const handleButtonClicked = () => {
  const identifier = route.params.identifier as string
  stopPolling()
  startPolling(identifier)
}

/**
 * Loads information for the business or the bootstrap business,
 * and loads the todo tasks, pending-review item, and filing history.
 */
const loadBusinessInfo = async (force = false) => {
  const identifier = route.params.identifier as string
  if (identifier) {
    if (bootstrap.checkIsTempReg(identifier)) {
      // this is a business bootstrap (actual business does not exist yet)
      await bootstrap.loadBusinessBootstrap(identifier, force)

      // the filing is complete and the business exists: go straight to it, the same as the
      // Retrieve Business Information button, and keep the spinner up until the new page loads.
      // The query marker makes the business load retry a 401 or 403 while auth catches up to the filer.
      if (bootstrapCompletedBusinessIdentifier.value) {
        ui.trackUiLoadingStart('bootstrapRedirect')
        reloadWithIdentifier(bootstrapCompletedBusinessIdentifier.value, { [BOOTSTRAP_QUERY]: identifier })
        return
      }

      // add the bootstrap item to the To Do, Pending or Filing History section.
      if (bootstrap.isBootstrapTodo) {
        useBcrosTodos().loadBootstrapTask({
          enabled: true,
          order: 0,
          task: { filing: bootstrapFiling.value.filing }
        } as TaskI)
      } else if (bootstrap.isBootstrapFiling) {
        useBcrosFilings().loadBootstrapFiling(bootstrapFiling.value)
      } else if (bootstrap.isBootstrapPending) {
        bootstrap.loadPendingFiling()
      }
    } else {
      // this is a regular business -- load everything
      await business.loadBusiness(identifier, force)
      await Promise.all([
        business.loadBusinessAddresses(identifier, force),
        business.loadParties(identifier, force),
        useBcrosFilings().loadFilings(identifier, force),
        useBcrosTodos().loadAffiliations(identifier),
        useBcrosTodos().loadTasks(identifier, true)
      ])
    }
    // assign initial value from /business
    initialDateString.value = business.initialDateString
    // start polling schedule for regular business only
    // FUTURE: determine how to detect changes to a T business after dashboard loads
    if (!bootstrap.checkIsTempReg(identifier)) {
      startPolling(identifier)
    }
  }
}

const reloadBusinessInfo = async () => {
  useBcrosTodos().clearTodos()
  useBcrosFilings().clearFilings()
  // TO-DO: also need to clear the pending filing list (not yet implemented)

  // stop polling to avoid false refresh toasts during reload
  stopPolling()

  // reload business info and state filing using the force=true flag
  await loadBusinessInfo(true)
  await business.loadStateFiling(true)
}

onBeforeMount(async () => {
  useBcrosTodos().clearTodos()
  useBcrosFilings().clearFilings()
  await loadBusinessInfo()
  useHead({
    title: business.currentBusinessName || bootstrap.bootstrapName
  })
})

const alerts = computed((): Array<Partial<AlertI>> => {
  const allWarnings = currentBusiness.value?.warnings || []
  const alertList: Array<Partial<AlertI>> = []
  if (currentBusiness.value?.adminFreeze) {
    alertList.push({ alertType: AlertTypesE.FROZEN, options: {} })
  }
  // NOTES: The API will only return 1 good standing warning even if there are multiple reasons for it
  // Get the good standing warning if it exists
  const notInGoodStandingWarning = allWarnings.find(item => item.warningType === WarningTypesE.NOT_IN_GOOD_STANDING)
  // the goodStanding flag is ignored for entity types it doesn't apply to (warnings are still honoured)
  const notInGoodStandingFlag = currentBusiness.value?.goodStanding === false &&
    isGoodStandingAlertApplicable(currentBusiness.value?.legalType)
  const notInGoodStanding = notInGoodStandingFlag || Boolean(notInGoodStandingWarning)
  const liquidationWarning = allWarnings.find(item => item.warningType === WarningTypesE.LIQUIDATION)
  const liquidationInProgress = Boolean(currentBusiness.value?.inLiquidation)
  const nextLiquidationReportMinDate = liquidationWarning?.data?.nextLiquidationReportMinDate
  const hasOverdueLiquidationReport = Boolean(liquidationInProgress &&
    nextLiquidationReportMinDate && new Date(nextLiquidationReportMinDate) < new Date())
  // For Liquidation - the 'not in good standing alert' will only show up when a business is late on their liquidation
  if (notInGoodStanding && (!liquidationWarning || hasOverdueLiquidationReport)) {
    // The business goodStanding flag is false and/OR it has a good standing warning
    alertList.push({
      // Set alert type to TRANSITIONREQUIRED if there is a warning and it has the TRANSITION_NOT_FILED warning code
      alertType: !liquidationWarning && notInGoodStandingWarning?.code === WarningCode.TRANSITION_NOT_FILED
        ? AlertTypesE.TRANSITIONREQUIRED
        : AlertTypesE.STANDING,
      options: {
        overdueLiquidation: hasOverdueLiquidationReport
      }
    })
  }
  const hasDissolutionWarning = (allWarnings.some(item =>
    item.warningType === WarningTypesE.INVOLUNTARY_DISSOLUTION)) ||
    (currentBusiness.value?.inDissolution)
  if (!liquidationWarning && hasDissolutionWarning) {
    const warning = allWarnings.find(item =>
      item.warningType?.includes(WarningTypesE.INVOLUNTARY_DISSOLUTION)
    )
    const targetDissolutionDate = warning?.data?.targetDissolutionDate || ''
    const hasReachedMaxDelays = (warning?.data?.userDelays ?? 0) >= 2
    alertList.push(
      {
        alertType: AlertTypesE.DISSOLUTION,
        date: formatToMonthDayYear(targetDissolutionDate),
        severity: AlertSeverityE.ERROR,
        options: {
          overdueTransition: warning?.data?.overdueTransition,
          delaysMaxed: hasReachedMaxDelays
        }
      })
  }

  if (allWarnings.some(item => item.warningType === WarningTypesE.COMPLIANCE)) {
    alertList.push({ alertType: AlertTypesE.COMPLIANCE, options: {} })
  }

  if (allWarnings.some(item => item.warningType === WarningTypesE.FUTURE_EFFECTIVE_AMALGAMATION)) {
    const warning = allWarnings.find(item =>
      item.warningType?.includes(WarningTypesE.FUTURE_EFFECTIVE_AMALGAMATION)
    )
    const amalDate = dateToPacificDate(new Date(warning?.data?.amalgamationDate as string), true)
    alertList.push({
      alertType: AlertTypesE.AMALGAMATION,
      date: amalDate,
      options: {
        amalgamatingBusinesses: warning?.data?.amalgamatingBusinesses || [],
        amalgamatingIntoName: warning?.data?.resultingBusinessName,
        currentBusinessIdentifier: currentBusiness.value?.identifier,
        date: amalDate,
        filingId: warning?.data?.filingId,
        resultingBusinessIdentifier: warning?.data?.resultingBusinessIdentifier
      }
    })
  }

  // the Review Migrated Information to-do (or its draft) already lists the corp address warnings,
  // so the alert only shows for missing info that to-do does not cover
  if (hasMissingInfoOutsideReviewTodo(allWarnings)) {
    alertList.push({ alertType: AlertTypesE.MISSINGINFO, severity: AlertSeverityE.ERROR, options: {} })
  }

  if ((allWarnings.some(item => item.warningType === WarningTypesE.LIQUIDATION)) ||
    (currentBusiness.value?.inLiquidation)) {
    const warning = allWarnings.find(item =>
      item.warningType?.includes(WarningTypesE.LIQUIDATION)
    )
    const legalType = currentBusiness.value?.legalType
    const entityType = t(`label.business.legalTypes.${legalType}`)
    const nextReportDate = warning?.data?.nextLiquidationReportMinDate || ''
    const nextReportDateFormatted = nextReportDate
      ? dateToPacificDate(new Date(nextReportDate))
      : ''
    alertList.push({
      alertType: AlertTypesE.LIQUIDATION,
      date: nextReportDateFormatted,
      severity: AlertSeverityE.ERROR,
      options: {
        entityType,
        inLiquidationDate: warning?.data?.inLiquidationDate,
        nextReportDate
      }
    })
  }

  if (containRole(RoleTypeE.RECEIVER)) {
    alertList.push({
      alertType: AlertTypesE.RECEIVERSHIP,
      severity: AlertSeverityE.WARNING,
      options: {}
    })
  }

  // sort the list by severity before returning
  return sortBySeverity(alertList)
})

const pendingAddress = computed(() => {
  if (!filings?.value?.length) { return false }

  // Return true if the COA is pending
  return filings.value.some(filing =>
    filing.name === FilingTypes.CHANGE_OF_ADDRESS &&
    filing.status === FilingStatusE.PAID
  )
})

const showChangeOfAddress = ref(false)

const setChangeOfAddress = (show: boolean) => {
  showChangeOfAddress.value = show
}

const goToStandaloneAddresses = () => {
  goToFilingsUI(`/${business.currentBusinessIdentifier}/standalone-addresses`, { filingId: '0' })
}

const changeAddress = () => {
  if (isEntityFirm.value) {
    goToEditUI(`/${currentBusiness.value.identifier}/change`)
  } else if (isBaseCompany.value) {
    setChangeOfAddress(true)
  } else {
    goToStandaloneAddresses()
  }
}

const changePartyInfo = () => {
  if (isEntityFirm.value) {
    goToEditUI(`/${currentBusiness.value.identifier}/change`)
    return
  }
  // navigate to the People Roles UI when the migration flag covers this legal type
  const usePersonRolesUI = isBaseCompany.value
    ? isNewFeatureEnabled('migrated-director-change')
    : isEntityCoop.value && isNewFeatureEnabled('migrated-director-change-coop')
  if (usePersonRolesUI) {
    goToPersonRolesUI(`manage-directors/${currentBusiness.value.identifier}`)
    return
  }
  goToFilingsUI(`/${business.currentBusinessIdentifier}/standalone-directors`, { filingId: '0' })
}

const coaDialogOptions = computed<DialogOptionsI>(() => {
  const title = t('title.dialog.coa')
  return {
    title,
    text: '', // content slot is used
    hideClose: true,
    buttons: [] as DialogButtonI[], // button slot is used
    alertIcon: false
  }
})

// The COA effective date, if a COA is pending, else null
const coaEffectiveDate = computed(() => {
  const pendingCoa = getPendingCoa()
  return pendingCoa ? new Date(pendingCoa.effectiveDate) : null
})

</script>

<template>
  <UNotifications />

  <BcrosDialogCardedModal
    name="confirmChangeofAddress"
    :display="showChangeOfAddress"
    :options="coaDialogOptions"
    @close="setChangeOfAddress(false)"
  >
    <template #content>
      <p>
        {{ $t('text.dialog.coa.p1') }}
      </p>
      <br></br>
      <p>
        {{ $t('text.dialog.coa.p2') }}
      </p>
    </template>
    <template #buttons>
      <div>
        <UButton
          variant="link"
          @click="setChangeOfAddress(false)"
        >
          {{ $t('text.dialog.coa.cancel') }}
        </UButton>
        <UButton
          variant="link"
          class="float-right"
          data-cy="continue-to-coa-button"
          @click="goToStandaloneAddresses()"
        >
          {{ $t('text.dialog.coa.continue') }}
        </UButton>
      </div>
    </template>
  </BcrosDialogCardedModal>

  <BcrosDialogCardedModal
    name="downloadError"
    :display="ui.showDownloadingErrorDialog"
    :options="getDownloadFileError()"
    @close="() => ui.showDownloadingErrorDialog = false"
  >
    <template #content>
      <p class="mb-4">
        {{ $t('text.dialog.error.downloadError.text.unableToDownload') }}
      </p>
      <template v-if="!isAuthorized(AuthorizedActionsE.NO_CONTACT_INFO)">
        <p>
          {{ $t('text.dialog.error.downloadError.text.contact') }}
        </p>
        <BcrosContactInfo :contacts="getContactInfo('registries')" class="mt-5" />
      </template>
    </template>
  </BcrosDialogCardedModal>

  <div class="mt-8 mb-16 flex flex-wrap" data-cy="business-dashboard">
    <div class="md:w-9/12 bcros-dash-col">
      <BcrosSection v-if="alerts && alerts.length>0" name="alerts">
        <template #header>
          {{ $t('title.section.alert') }} <span class="font-normal">({{ alerts.length }})</span>
        </template>
        <BcrosAlertList :alerts="alerts" :contact="true" />
      </BcrosSection>

      <BcrosSection v-if="!isCAAccount" name="todo">
        <template #header>
          {{ $t('title.section.toDo') }} <span class="font-normal">({{ todos.length }})</span>
        </template>
        <BcrosTodoList
          :todos="todos"
          class="bg-bcGovGray-100"
          @reload="async () => {
            await reloadBusinessInfo()
          }"
        />
      </BcrosSection>

      <BcrosSection v-if="pendingFilings && pendingFilings.length > 0" name="pending">
        <template #header>
          Pending <span class="font-normal">({{ pendingFilings.length }})</span>
        </template>
        <BcrosPendingList
          :pending-filings="pendingFilings"
        />
      </BcrosSection>

      <BcrosSection name="filingHistory">
        <template #header>
          <div>
            {{ $t('title.section.filingHistory') }}
            <span v-if="filingsLoading" class="font-normal" data-cy="filing-history-count-loading">
              (loading...)
            </span>
            <span v-else class="font-normal" data-cy="filing-history-count">
              ({{ filings?.filter(f=>f.displayLedger).length || 0 }})
            </span>
            <BcrosFilingAddStaffFiling
              v-if="isAuthorizedAddStaffFiling"
              class="float-right font-small overflow-auto"
              @save-local-filing-emit="handleButtonClicked"
            />
          </div>
        </template>
        <BcrosFilingList :filings="filings" />
      </BcrosSection>
    </div>

    <!-- Side Components for Bootstrap Addresses -->
    <div v-if="!!bootstrapIdentifier" class="bcros-dash-col bcros-dash-side-col">
      <BcrosSection name="temp-reg-offices">
        <template #header>
          <div class="flex justify-between">
            <span>{{ bootstrapOfficeTitle }}</span>
            <UButton
              variant="ghost"
              icon="i-mdi-pencil"
              :disabled="true"
              :label="$t('button.general.change')"
              data-cy="address-change-button"
            />
          </div>
        </template>
        <BcrosOfficeAddressBootstrap :items="bootstrapOffices" />
      </BcrosSection>
      <BcrosSection name="temp-reg-parties">
        <template #header>
          <div class="flex justify-between">
            <span>{{ bootstrapPartiesTitle }}</span>
            <UButton
              variant="ghost"
              icon="i-mdi-pencil"
              :disabled="true"
              :label="$t('button.general.change')"
              data-cy="change-button"
            />
          </div>
        </template>
        <div class="flex justify-left">
          <BcrosPartyInfo
            v-if="bootstrapFiling?.filing?.incorporationApplication?.parties"
            name="director"
            :role-type="RoleTypeE.DIRECTOR"
            :show-address="false"
            :show-email="false"
            :expand-top-item="true"
          />
          <p v-else>
            {{ $t('text.filing.completeYourFiling') }}
          </p>
        </div>
      </BcrosSection>
    </div>

    <div v-else-if="!!currentBusiness" class="bcros-dash-col bcros-dash-side-col">
      <!-- Custodian of Records -->
      <BcrosSection v-if="showCustodian" name="custodian">
        <template #header>
          <div class="flex justify-between">
            <span>
              {{ $t('title.section.custodianOfRecords') }}
            </span>
          </div>
        </template>
        <BcrosPartyInfo name="custodian" :role-type="RoleTypeE.CUSTODIAN" :show-email="false" :expand-top-item="true" />
      </BcrosSection>

      <!-- Office Addresses -->
      <BcrosSection name="address">
        <template #header>
          <div class="flex justify-between items-center">
            <span v-if="Object.hasOwn(currentBusinessAddresses || {}, 'businessOffice')">
              {{ $t('title.section.businessAddresses') }}
            </span>
            <span v-else>
              {{ $t('title.section.officeAddresses') }}
            </span>
            <BcrosTooltip
              v-if="pendingAddress"
              data-cy="address-pending-tooltip"
              :text="t('tooltip.pendingAddressChange')
                .replace('COA_EFFECTIVE_DATE', dateToPacificDateTime(coaEffectiveDate))"
              :popper="{
                placement: 'top',
                arrow: true
              }"
            >
              <UBadge
                data-cy="address-pending-badge"
                class="bg-yellow-pending py-2 px-1 h-[24px] text-black"
                variant="solid"
              >
                {{ $t('label.general.pending') }}
              </UBadge>
            </BcrosTooltip>
            <UButton
              v-if="!business.isDisableNonBenCorps() && !isHistorical"
              variant="ghost"
              icon="i-mdi-pencil"
              :disabled="!business.isAllowed(AllowableActionE.ADDRESS_CHANGE)"
              :label="$t('button.general.change')"
              data-cy="address-change-button"
              @click="changeAddress"
            />
          </div>
        </template>
        <BcrosOfficeAddress
          name="officeAddresses"
          :expand-top-item="!showCustodian"
          :pending-address="pendingAddress"
        />
      </BcrosSection>

      <!-- Current Directors -->
      <BcrosSection v-if="isEntityCoop || isBaseCompany || hasDirectors" name="directors">
        <template #header>
          <div class="flex justify-between">
            <span>
              {{ $t('title.section.currentDirectors') }}
            </span>
            <span v-if="hasDirectors">
              <UButton
                v-if="!business.isDisableNonBenCorps() && !isHistorical"
                variant="ghost"
                icon="i-mdi-pencil"
                :disabled="!business.isAllowed(AllowableActionE.DIRECTOR_CHANGE)"
                :label="$t('button.general.change')"
                data-cy="change-button"
                @click="changePartyInfo"
              />
            </span>
            <span v-else>
              <UButton
                v-if="!business.isDisableNonBenCorps() && !isHistorical"
                variant="ghost"
                icon="i-mdi-add"
                :disabled="!business.isAllowed(AllowableActionE.DIRECTOR_CHANGE)"
                :label="$t('button.general.add')"
                data-cy="change-button"
                @click="changePartyInfo"
              />
            </span>
          </div>
        </template>
        <span v-if="hasDirectors">
          <BcrosPartyInfo name="directors" :role-type="RoleTypeE.DIRECTOR" :show-email="false" />
        </span>
        <span v-else>
          <div class="bg-white rounded overflow-hidden">
            <p class="text-sm text-gray-700 p-5"><i>{{ $t('label.business.noDirector.message') }}</i></p>
          </div>
        </span>
      </BcrosSection>

      <!-- Partners -->
      <BcrosSection v-if="hasPartners" name="partner">
        <template #header>
          <div class="flex justify-between">
            <span>
              {{ $t('title.section.partners') }}
            </span>
            <UButton
              v-if="!isHistorical"
              variant="ghost"
              icon="i-mdi-pencil"
              :disabled="!business.isAllowed(AllowableActionE.DIRECTOR_CHANGE)"
              :label="$t('button.general.change')"
              data-cy="change-button"
              @click="changePartyInfo"
            />
          </div>
        </template>
        <BcrosPartyInfo name="partners" :role-type="RoleTypeE.PARTNER" :show-email="true" />
      </BcrosSection>

      <!-- Proprietor -->
      <BcrosSection v-if="hasProprietor" name="proprietor">
        <template #header>
          <div class="flex justify-between">
            <span>
              {{ $t('title.section.proprietor') }}
            </span>
            <UButton
              v-if="!isHistorical"
              variant="ghost"
              icon="i-mdi-pencil"
              :disabled="!business.isAllowed(AllowableActionE.DIRECTOR_CHANGE)"
              :label="$t('button.general.change')"
              data-cy="change-button"
              @click="changePartyInfo"
            />
          </div>
        </template>
        <BcrosPartyInfo name="proprietor" :role-type="RoleTypeE.PROPRIETOR" :show-email="true" />
      </BcrosSection>
    </div>
  </div>
</template>
<style lang="scss" scoped>
.bcros-dash-col {
  @apply flex flex-col space-y-5
}

.bcros-dash-side-col {
  @apply md:w-3/12 md:pl-5 md:pt-0
}
</style>

export function getAccessRestrictedError(): DialogOptionsI {
  const t = useNuxtApp().$i18n.t
  return {
    alertIcon: true,
    buttons: [
      {
        color: 'primary',
        onClick: () => {
          useBcrosNavigate().goToBcrosDashboard()
        },
        onClickClose: true,
        slotId: 'ok',
        text: t('button.dialog.goToBRD')
      }
    ],
    hideClose: true,
    onClose: useBcrosNavigate().goToBcrosDashboard,
    text: t('text.dialog.error.loadBusinessFetchError.text.accessRestricted'),
    title: t('text.dialog.error.loadBusinessFetchError.title.accessRestricted')
  }
}

import { useTranslation } from 'react-i18next'
import { ONBOARDING_CONTENT_WIDTH } from 'src/app/features/onboarding/utils'
import { useCheckLowStorage } from 'src/app/features/warnings/useCheckLowStorage'
import { AppRoutes, SettingsRoutes } from 'src/app/navigation/constants'
import { useExtensionNavigation } from 'src/app/navigation/utils'
import { spacing } from 'ui/src/theme'
import { WarningModal } from 'uniswap/src/components/modals/WarningModal/WarningModal'
import { WarningSeverity } from 'uniswap/src/components/modals/WarningModal/types'
import { ModalName } from 'uniswap/src/features/telemetry/events'

type StorageWarningModalProps = {
  isOnboarding: boolean
}

/**
 * Gate: do not call `useTranslation` / mount WarningModal until the warning is shown.
 * react-i18next Suspense can hang forever on chrome-extension:// when translations
 * are still loading — blank onboarding with official GraphqlProvider (no Suspense).
 */
export function StorageWarningModal({
  isOnboarding,
}: StorageWarningModalProps): JSX.Element | null {
  const { showStorageWarning, onStorageWarningClose } = useCheckLowStorage({ isOnboarding })
  if (!showStorageWarning) {
    return null
  }
  return (
    <StorageWarningModalContent
      isOnboarding={isOnboarding}
      onStorageWarningClose={onStorageWarningClose}
    />
  )
}

function StorageWarningModalContent({
  isOnboarding,
  onStorageWarningClose,
}: {
  isOnboarding: boolean
  onStorageWarningClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const { navigateTo } = useExtensionNavigation()

  return (
    <WarningModal
      caption={t('extension.warning.storage.message')}
      rejectText={t('common.button.close')}
      acknowledgeText={isOnboarding ? undefined : t('extension.warning.storage.button')}
      isOpen={true}
      maxWidth={isOnboarding ? ONBOARDING_CONTENT_WIDTH - spacing.spacing16 * 2 : undefined}
      modalName={ModalName.StorageWarning}
      severity={WarningSeverity.High}
      title={t('extension.warning.storage.title')}
      onClose={onStorageWarningClose}
      onAcknowledge={
        isOnboarding
          ? undefined
          : (): void => {
              onStorageWarningClose()
              navigateTo(`${AppRoutes.Settings}/${SettingsRoutes.ViewRecoveryPhrase}`)
            }
      }
    />
  )
}

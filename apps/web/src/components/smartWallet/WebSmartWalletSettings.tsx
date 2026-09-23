import { useAccount } from 'hooks/useAccount'
import { useSmartWalletEligibility } from 'hooks/smartWallet/useSmartWalletEligibility'
import { useWebSmartWalletDelegationActions } from 'hooks/smartWallet/useWebSmartWalletDelegationActions'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Flex, Text } from 'ui/src'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { useIsSmartWalletDelegatedOnChain } from 'uniswap/src/features/smartWallet/delegation/hooks/useIsSmartWalletDelegatedOnChain'
import { useSmartWalletEnableFlow } from 'uniswap/src/features/smartWallet/delegation/hooks/useSmartWalletEnableFlow'
import { isEip7702SupportedChainId } from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'
import { ModalName } from 'uniswap/src/features/telemetry/events'
import { isAddress, shortenAddress } from 'utilities/src/addresses'
import { useBooleanState } from 'utilities/src/react/useBooleanState'
import type { Address } from 'viem'
import { WebSmartWalletModal } from 'components/smartWallet/WebSmartWalletModal'

/** Account drawer settings: enable / disable Uniswap smart wallet on the active chain. */
export function WebSmartWalletSettings({ onClose }: { onClose: () => void }): JSX.Element | null {
  const { t } = useTranslation()
  const smartWalletEnabled = useFeatureFlag(FeatureFlags.SmartWallet)
  const account = useAccount()
  const chainId = account.chainId
  const walletAddress: Address | undefined = account.address ? isAddress(account.address) || undefined : undefined
  const isDelegated = useIsSmartWalletDelegatedOnChain(chainId)
  const { canShowEnableUi, unsupportedReason } = useSmartWalletEligibility(chainId)
  const delegationActions = useWebSmartWalletDelegationActions()
  const { enableOnChain, revokeOnChain, isPending, errorMessage } = useSmartWalletEnableFlow(delegationActions, {
    walletAddress,
    chainId,
  })
  const {
    value: showEnabledModal,
    setTrue: openEnabledModal,
    setFalse: closeEnabledModal,
  } = useBooleanState(false)

  const handleEnable = useCallback(async () => {
    try {
      await enableOnChain()
      openEnabledModal()
    } catch {
      // errorMessage from useSmartWalletEnableFlow
    }
  }, [enableOnChain, openEnabledModal])

  const handleDisable = useCallback(async () => {
    try {
      await revokeOnChain()
      onClose()
    } catch {
      // errorMessage from useSmartWalletEnableFlow
    }
  }, [revokeOnChain, onClose])

  if (!smartWalletEnabled) {
    return (
      <Flex p="$spacing16" gap="$spacing8">
        <Text variant="body3" color="$neutral2">
          {t('smartWallets.delegation.limitedSupport')}
        </Text>
      </Flex>
    )
  }

  if (!walletAddress) {
    return (
      <Flex p="$spacing16">
        <Text variant="body3" color="$neutral2">
          {t('common.connectWallet')}
        </Text>
      </Flex>
    )
  }

  if (chainId == null || !isEip7702SupportedChainId(chainId)) {
    return (
      <Flex p="$spacing16">
        <Text variant="body3" color="$neutral2">
          {t('smartWallets.delegation.limitedSupport')}
        </Text>
      </Flex>
    )
  }

  return (
    <Flex p="$spacing16" gap="$spacing16">
      <Flex gap="$spacing4">
        <Text variant="subheading2" color="$neutral1">
          {t('settings.setting.smartWallet.action.smartWallet')}
        </Text>
        <Text variant="body3" color="$neutral2">
          {shortenAddress(walletAddress)}
        </Text>
        <Text variant="body3" color={isDelegated ? '$statusSuccess' : '$neutral2'}>
          {isDelegated
            ? t('settings.setting.smartWallet.status.active')
            : t('settings.setting.smartWallet.status.inactive')}
        </Text>
      </Flex>

      {unsupportedReason ? (
        <Text variant="body3" color="$statusCritical">
          {unsupportedReason}
        </Text>
      ) : null}
      {errorMessage ? (
        <Text variant="body3" color="$statusCritical">
          {errorMessage}
        </Text>
      ) : null}

      {isDelegated ? (
        <Button emphasis="secondary" loading={isPending} onPress={() => void handleDisable()}>
          {t('common.button.disable')}
        </Button>
      ) : canShowEnableUi ? (
        <Button loading={isPending} onPress={() => void handleEnable()}>
          {t('settings.setting.smartWallet.action.enable')}
        </Button>
      ) : null}

      <WebSmartWalletModal
        isOpen={showEnabledModal}
        modalName={ModalName.SmartWalletEnabledModal}
        onClose={closeEnabledModal}
        primaryButtonOnClick={closeEnabledModal}
        primaryButtonText={t('common.button.ok')}
        subtext={t('smartWallets.enabledModal.description')}
        title={t('smartWallets.enabledModal.title')}
      />
    </Flex>
  )
}

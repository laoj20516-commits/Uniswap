import { useAccount } from 'hooks/useAccount'
import { useSmartWalletEligibility } from 'hooks/smartWallet/useSmartWalletEligibility'
import { useWebSmartWalletDelegationActions } from 'hooks/smartWallet/useWebSmartWalletDelegationActions'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Flex, Text } from 'ui/src'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { useSmartWalletEnableFlow } from 'uniswap/src/features/smartWallet/delegation/hooks/useSmartWalletEnableFlow'

/** Swap tab: prompt connected wallet to enable EIP-7702 smart wallet on the active chain. */
export function EnableSmartWalletCallout(): JSX.Element | null {
  const { t } = useTranslation()
  const account = useAccount()
  const chainId = account.chainId
  const { canShowEnableUi, walletAddress, unsupportedReason } = useSmartWalletEligibility(chainId)
  const delegationActions = useWebSmartWalletDelegationActions()
  const { enableOnChain, isPending, errorMessage } = useSmartWalletEnableFlow(delegationActions, {
    walletAddress,
    chainId,
  })

  const handleEnable = useCallback(async () => {
    try {
      await enableOnChain()
    } catch {
      // errorMessage from useSmartWalletEnableFlow
    }
  }, [enableOnChain])

  if (!canShowEnableUi) {
    return null
  }

  return (
    <Flex
      backgroundColor="$surface2"
      borderRadius="$rounded16"
      p="$spacing16"
      gap="$spacing12"
      width="100%"
      testID={TestID.EnableSmartWalletCallout}
    >
      <Flex gap="$spacing4">
        <Text variant="subheading2" color="$neutral1">
          {t('smartWallets.postSwapNudge.title')}
        </Text>
        <Text variant="body3" color="$neutral2">
          {t('smartWallets.postSwapNudge.description')}
        </Text>
        {unsupportedReason || errorMessage ? (
          <Text variant="body3" color="$statusCritical">
            {errorMessage ?? unsupportedReason}
          </Text>
        ) : null}
      </Flex>
      <Button
        size="small"
        loading={isPending}
        testID={TestID.EnableSmartWalletButton}
        onPress={() => void handleEnable()}
      >
        {t('smartWallets.postSwapNudge.enable')}
      </Button>
    </Flex>
  )
}

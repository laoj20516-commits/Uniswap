import AlertTriangleFilled from 'components/Icons/AlertTriangleFilled'
import useSelectChain from 'hooks/useSelectChain'
import { useAtom } from 'jotai'
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { chainSwitchErrorAtom } from 'state/chainSwitchError'
import { Flex, Text, TouchableArea } from 'ui/src'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'

type ChainSwitchErrorCalloutVariant = 'compact' | 'featured'

type ChainSwitchErrorCalloutProps = {
  variant?: ChainSwitchErrorCalloutVariant
}

/**
 * Shared UI for wallet chain-switch failures (`chainSwitchErrorAtom`, same as NavBar).
 * - `compact`: narrow strip for NavBar ChainSelector.
 * - `featured`: full-width callout for Swap /send /limit /buy hub.
 */
export function ChainSwitchErrorCallout({ variant = 'featured' }: ChainSwitchErrorCalloutProps) {
  const { t } = useTranslation()
  const selectChain = useSelectChain()
  const [chainSwitchError, setChainSwitchError] = useAtom(chainSwitchErrorAtom)

  const onDismiss = useCallback(() => {
    setChainSwitchError({ kind: 'idle' })
  }, [setChainSwitchError])

  const onRetry = useCallback(() => {
    if (chainSwitchError.kind === 'failed') {
      void selectChain(chainSwitchError.targetChainId)
    }
  }, [chainSwitchError, selectChain])

  if (chainSwitchError.kind !== 'failed') {
    return null
  }

  const label = getChainInfo(chainSwitchError.targetChainId).label

  if (variant === 'compact') {
    return (
      <Flex
        backgroundColor="$surface2"
        borderWidth={1}
        borderColor="$statusCritical"
        borderRadius="$rounded12"
        px="$spacing12"
        py="$spacing10"
        gap="$spacing8"
        maxWidth={360}
      >
        <Flex gap="$spacing4">
          <Text variant="body2" color="$neutral1">
            {t('common.failedSwitchNetwork')}
          </Text>
          <Text variant="body3" color="$neutral2">
            {t('settings.switchNetwork.warning', { label })}
          </Text>
        </Flex>
        <Flex row gap="$spacing12" alignItems="center">
          <TouchableArea
            hoverable
            backgroundColor="$accent1"
            borderRadius="$rounded8"
            px="$spacing12"
            py="$spacing6"
            onPress={onRetry}
          >
            <Text variant="buttonLabel3" color="$white">
              {t('common.button.retry')}
            </Text>
          </TouchableArea>
          <TouchableArea hoverable onPress={onDismiss}>
            <Text variant="buttonLabel3" color="$accent1">
              {t('common.button.dismiss')}
            </Text>
          </TouchableArea>
        </Flex>
      </Flex>
    )
  }

  return (
    <Flex
      width="100%"
      backgroundColor="$surface2"
      borderWidth={1}
      borderColor="$statusCritical"
      borderRadius="$rounded16"
      px="$spacing16"
      py="$spacing14"
      gap="$spacing12"
    >
      <Flex row gap="$spacing14" $sm={{ flexDirection: 'column' }}>
        <Flex mt="$spacing2">
          <AlertTriangleFilled size="28px" color="$statusCritical" />
        </Flex>
        <Flex flex={1} gap="$spacing8">
          <Flex gap="$spacing6">
            <Text variant="subheading1" color="$neutral1">
              {t('common.failedSwitchNetwork')}
            </Text>
            <Text variant="body3" color="$neutral2">
              {t('settings.switchNetwork.warning', { label })}
            </Text>
          </Flex>
          <Flex row flexWrap="wrap" gap="$spacing12" alignItems="center">
            <TouchableArea
              hoverable
              backgroundColor="$accent1"
              borderRadius="$rounded12"
              px="$spacing16"
              py="$spacing10"
              onPress={onRetry}
            >
              <Text variant="buttonLabel2" color="$white">
                {t('common.button.retry')}
              </Text>
            </TouchableArea>
            <TouchableArea hoverable onPress={onDismiss} py="$spacing8" px="$spacing4">
              <Text variant="buttonLabel2" color="$accent1">
                {t('common.button.dismiss')}
              </Text>
            </TouchableArea>
          </Flex>
        </Flex>
      </Flex>
    </Flex>
  )
}

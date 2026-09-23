import { BridgeRouteLabel } from 'components/swap/BridgeRouteLabel'
import { useEffect, useState } from 'react'
import { Flex, TouchableArea } from 'ui/src'
import { X } from 'ui/src/components/icons/X'
import { useSwapFormContext } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Persistent bridge route pill (official: Ethereum → Unichain) when input/output are on different chains. */
export function SwapBridgeRoutePill(): JSX.Element | null {
  const { input, output } = useSwapFormContext()
  const inputChainId = input?.chainId
  const outputChainId = output?.chainId
  const isBridge =
    inputChainId !== undefined &&
    outputChainId !== undefined &&
    inputChainId !== outputChainId

  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    setDismissed(false)
  }, [inputChainId, outputChainId])

  if (!isBridge || dismissed) {
    return null
  }

  return (
    <Flex alignSelf="flex-end" width="100%" row justifyContent="flex-end">
      <Flex
        row
        alignItems="center"
        backgroundColor="$surface1"
        borderColor="$surface3"
        borderRadius="$rounded16"
        borderWidth={1}
        gap="$spacing12"
        px="$spacing12"
        py="$spacing8"
      >
        <BridgeRouteLabel
          inputChainId={inputChainId as UniverseChainId}
          outputChainId={outputChainId as UniverseChainId}
        />
        <TouchableArea
          hoverable
          hitSlop={8}
          testID={TestID.SwapBridgeRoutePillDismiss}
          onPress={() => setDismissed(true)}
        >
          <X color="$neutral2" size="$icon.16" />
        </TouchableArea>
      </Flex>
    </Flex>
  )
}

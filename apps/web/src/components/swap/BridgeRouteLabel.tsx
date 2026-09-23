import { Flex, Text } from 'ui/src'
import { Shuffle } from 'ui/src/components/icons/Shuffle'
import { NetworkLogo } from 'uniswap/src/components/CurrencyLogo/NetworkLogo'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/** Chain logos + labels + shuffle icon (official bridge route indicator). */
export function BridgeRouteLabel({
  inputChainId,
  outputChainId,
}: {
  inputChainId: UniverseChainId
  outputChainId: UniverseChainId
}): JSX.Element {
  const originChain = getChainInfo(inputChainId)
  const targetChain = getChainInfo(outputChainId)

  return (
    <Flex row alignItems="center" gap="$gap8">
      <Flex row alignItems="center" gap="$gap4">
        <NetworkLogo chainId={inputChainId} />
        <Text variant="buttonLabel3" color="$neutral1">
          {originChain.label}
        </Text>
      </Flex>
      <Shuffle color="$neutral2" size="$icon.20" />
      <Flex row alignItems="center" gap="$gap4">
        <NetworkLogo chainId={outputChainId} />
        <Text variant="buttonLabel3" color="$neutral1">
          {targetChain.label}
        </Text>
      </Flex>
    </Flex>
  )
}

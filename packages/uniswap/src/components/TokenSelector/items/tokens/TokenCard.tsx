import { memo } from 'react'
import { Flex, Text, TouchableArea } from 'ui/src'
import { iconSizes } from 'ui/src/theme'
import { CurrencyLogo } from 'uniswap/src/components/CurrencyLogo/CurrencyLogo'
import { OnSelectCurrency } from 'uniswap/src/components/TokenSelector/types'
import type { OnchainItemSection } from 'uniswap/src/components/lists/OnchainItemList/types'
import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getChainLabel } from 'uniswap/src/features/chains/utils'
import { tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'
import { getSymbolDisplayText } from 'uniswap/src/utils/currency'

function getTokenCardLabel(
  symbol: string | null | undefined,
  showChainLabel: boolean,
  chainId: number,
): string {
  const symbolPart = getSymbolDisplayText(symbol) ?? ''
  if (!showChainLabel) {
    return symbolPart
  }
  try {
    const label = getChainLabel(chainId as UniverseChainId)
    return `${symbolPart} · ${label}`
  } catch {
    return symbolPart
  }
}

function _TokenCard({
  onSelectCurrency,
  token,
  index,
  section,
  showChainLabel,
}: {
  onSelectCurrency: OnSelectCurrency
  token: TokenOption
  index: number
  section: OnchainItemSection<TokenOption[]>
  showChainLabel?: boolean
}): JSX.Element {
  const { currency } = token.currencyInfo

  const onPress = (): void => {
    onSelectCurrency?.(token.currencyInfo, section, index)
  }

  const tokenLabel = getTokenCardLabel(currency.symbol, Boolean(showChainLabel), currency.chainId)

  return (
    <TouchableArea
      hoverable
      borderRadius="$roundedFull"
      testID={tokenOptionTestId(currency.chainId, currency.symbol ?? '')}
      onPress={onPress}
    >
      <Flex
        centered
        backgroundColor="$surface2"
        hoverStyle={{ backgroundColor: '$surface1Hovered' }}
        borderRadius="$rounded16"
        px="$spacing16"
        py="$spacing12"
        gap="$gap4"
      >
        <CurrencyLogo currencyInfo={token.currencyInfo} size={iconSizes.icon24} />
        <Text color="$neutral1" variant="buttonLabel3">
          {tokenLabel}
        </Text>
      </Flex>
    </TouchableArea>
  )
}

export const TokenCard = memo(_TokenCard)

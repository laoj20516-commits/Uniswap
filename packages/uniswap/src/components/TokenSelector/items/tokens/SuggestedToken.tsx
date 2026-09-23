import { memo } from 'react'
import { TouchableArea, useMedia, useSporeColors } from 'ui/src'
import { iconSizes } from 'ui/src/theme'
import { CurrencyLogo } from 'uniswap/src/components/CurrencyLogo/CurrencyLogo'
import { OnSelectCurrency } from 'uniswap/src/components/TokenSelector/types'
import type { OnchainItemSection } from 'uniswap/src/components/lists/OnchainItemList/types'
import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { Pill } from 'uniswap/src/components/pill/Pill'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getChainLabel } from 'uniswap/src/features/chains/utils'
import { tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'
import { getSymbolDisplayText } from 'uniswap/src/utils/currency'

function getTokenPillLabel(
  symbol: string | undefined,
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

function _TokenPill({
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
  const colors = useSporeColors()
  const media = useMedia()

  const onPress = (): void => {
    onSelectCurrency?.(token.currencyInfo, section, index)
  }

  const label = getTokenPillLabel(currency.symbol, Boolean(showChainLabel), currency.chainId)

  return (
    <TouchableArea
      hoverable
      borderRadius="$roundedFull"
      testID={tokenOptionTestId(currency.chainId, currency.symbol ?? '')}
      onPress={onPress}
    >
      <Pill
        borderColor="$surface3Solid"
        borderRadius="$roundedFull"
        borderWidth="$spacing1"
        foregroundColor={colors.neutral1?.val}
        icon={<CurrencyLogo currencyInfo={token.currencyInfo} size={iconSizes.icon24} />}
        label={label}
        pl="$spacing4"
        pr="$spacing12"
        py="$spacing4"
        textVariant={media.xxs ? 'buttonLabel2' : 'buttonLabel1'}
      />
    </TouchableArea>
  )
}

export const TokenPill = memo(_TokenPill)

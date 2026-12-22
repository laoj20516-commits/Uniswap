import { memo } from 'react'
import { TouchableArea, useMedia, useSporeColors } from 'ui/src'
import { iconSizes } from 'ui/src/theme'
import { TokenLogo } from 'uniswap/src/components/CurrencyLogo/TokenLogo'
import { OnSelectCurrency } from 'uniswap/src/components/TokenSelector/types'
import type { OnchainItemSection } from 'uniswap/src/components/lists/OnchainItemList/types'
import { TokenOption } from 'uniswap/src/components/lists/items/types'
import { Pill } from 'uniswap/src/components/pill/Pill'
import { getChainLabel } from 'uniswap/src/features/chains/utils'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getSymbolDisplayText } from 'uniswap/src/utils/currency'

function getTokenPillLabel(symbol: string | undefined, showChainLabel: boolean, chainId: number): string {
  const symbolPart = getSymbolDisplayText(symbol) ?? ''
  if (!showChainLabel) {return symbolPart}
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
  const { currency, logoUrl } = token.currencyInfo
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
      testID={`token-option-${currency.chainId}-${currency.symbol}`}
      onPress={onPress}
    >
      <Pill
        borderColor="$surface3Solid"
        borderRadius="$roundedFull"
        borderWidth="$spacing1"
        foregroundColor={colors.neutral1?.val}
        icon={
          <TokenLogo
            chainId={currency.chainId}
            name={currency.name}
            size={iconSizes.icon24}
            symbol={currency.symbol}
            url={logoUrl}
          />
        }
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

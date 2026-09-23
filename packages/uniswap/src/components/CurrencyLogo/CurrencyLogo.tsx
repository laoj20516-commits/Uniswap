import { iconSizes } from 'ui/src/theme'
import { TokenLogo } from 'uniswap/src/components/CurrencyLogo/TokenLogo'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { resolveCurrencyLogoFromInfo } from 'uniswap/src/utils/resolveCurrencyLogoFromInfo'

type Maybe<T> = T | null | undefined
interface CurrencyLogoProps {
  currencyInfo: Maybe<CurrencyInfo>
  size?: number
  hideNetworkLogo?: boolean
  networkLogoBorderWidth?: number
}

export const STATUS_RATIO = 0.4

export function CurrencyLogo({
  currencyInfo,
  size = iconSizes.icon40,
  hideNetworkLogo,
  networkLogoBorderWidth,
}: CurrencyLogoProps): JSX.Element | null {
  if (!currencyInfo) {
    return null
  }

  const { uri, fallbackSrcs, chainId, symbol, name } = resolveCurrencyLogoFromInfo(currencyInfo)

  return (
    <TokenLogo
      chainId={chainId}
      fallbackSrcs={fallbackSrcs}
      hideNetworkLogo={hideNetworkLogo}
      name={name}
      networkLogoBorderWidth={networkLogoBorderWidth}
      size={size}
      symbol={symbol}
      url={uri}
    />
  )
}

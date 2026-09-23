import { Currency } from '@uniswap/sdk-core'
import { ReactComponent as UnknownStatus } from 'assets/svg/contract-interaction.svg'
import Identicon from 'components/Identicon'
import CurrencyLogo from 'components/Logo/CurrencyLogo'
import { DoubleCurrencyLogo } from 'components/Logo/DoubleLogo'
import React, { memo } from 'react'
import { Flex, useSporeColors } from 'ui/src'
import { UseSporeColorsReturn } from 'ui/src/hooks/useSporeColors'
import { SplitLogo } from 'uniswap/src/components/CurrencyLogo/SplitLogo'
import { TokenLogo } from 'uniswap/src/components/CurrencyLogo/TokenLogo'
import { SUPPORTED_TESTNET_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'

interface PortfolioLogoProps {
  chainId: UniverseChainId
  /** When true, render the chain badge even on mainnet (explore token tables). */
  showChainBadge?: boolean
  accountAddress?: string
  /** Prefer currencyInfos (symbol/name/logo); currencies kept for backward compat. */
  currencyInfos?: Array<CurrencyInfo | undefined>
  currencies?: Array<Currency | undefined>
  images?: Array<string | undefined>
  size?: number
  style?: React.CSSProperties
  customIcon?: React.ReactNode
}

const LOGO_DEFAULT_SIZE = 40

export const PortfolioLogo = memo(function PortfolioLogo(props: PortfolioLogoProps) {
  const colors = useSporeColors()
  const currencies =
    props.currencyInfos != null
      ? props.currencyInfos.map((c) => c?.currency)
      : props.currencies

  if (SUPPORTED_TESTNET_CHAIN_IDS.includes(props.chainId)) {
    return <CurrencyLogo currency={currencies?.[0]} size={props.size} />
  }

  return (
    <Flex alignItems="center" top={0} left={0} style={props.style}>
      <Flex position="relative">{getLogo({ ...props, currencies }, colors)}</Flex>
    </Flex>
  )
})

function getLogo(
  {
    accountAddress,
    currencies,
    images,
    chainId,
    customIcon,
    showChainBadge,
    size = LOGO_DEFAULT_SIZE,
  }: PortfolioLogoProps & { currencies?: Array<Currency | undefined> },
  colors: UseSporeColorsReturn,
) {
  if (accountAddress) {
    return <Identicon account={accountAddress} size={size} />
  }
  if (currencies && currencies.length) {
    return <DoubleCurrencyLogo currencies={currencies} size={size} customIcon={customIcon} />
  }
  if (images && images.length >= 2) {
    return (
      <SplitLogo
        inputLogoUrl={images[0]}
        outputLogoUrl={images[1]}
        inputCurrencyInfo={null}
        outputCurrencyInfo={null}
        chainId={chainId}
        size={size}
      />
    )
  }
  if (images && images.length === 1) {
    return (
      <TokenLogo
        url={images[0]}
        size={size}
        chainId={chainId}
        alwaysShowNetworkLogo={showChainBadge}
      />
    )
  }
  return <UnknownStatus width={size} height={size} color={colors.neutral2.val} />
}

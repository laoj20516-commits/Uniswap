import { NetworkStatus } from '@apollo/client'
import { Currency, CurrencyAmount, Price, Token, TradeType } from '@uniswap/sdk-core'
import { PollingInterval } from 'graphql/data/util'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import { useMemo, useRef } from 'react'
import { ClassicTrade, INTERNAL_ROUTER_PREFERENCE_PRICE, TradeState } from 'state/routing/types'
import { useRoutingAPITrade } from 'state/routing/useRoutingAPITrade'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import {
  Chain,
  useTokenSpotPriceQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { toGraphQLChain, toSupportedChainId } from 'uniswap/src/features/chains/utils'
import { getNativeTokenDBAddress } from 'utils/nativeTokens'

// ETH amounts used when calculating spot price for a given currency.
// The amount is large enough to filter low liquidity pairs.
function getEthAmountOut(chainId: UniverseChainId): CurrencyAmount<Currency> {
  return CurrencyAmount.fromRawAmount(
    nativeOnChain(chainId),
    chainId === UniverseChainId.Mainnet ? 50e18 : 10e18,
  )
}

function useETHPrice(currency?: Currency): {
  data?: Price<Currency, Currency>
  isLoading: boolean
} {
  const universeChainId = useMemo(() => toSupportedChainId(currency?.chainId), [currency?.chainId])
  const isSupported = Boolean(universeChainId && currency)

  const amountOut = isSupported && universeChainId ? getEthAmountOut(universeChainId) : undefined
  const { trade, state } = useRoutingAPITrade(
    !isSupported /* skip */,
    TradeType.EXACT_OUTPUT,
    amountOut,
    currency,
    INTERNAL_ROUTER_PREFERENCE_PRICE,
  )

  return useMemo(() => {
    if (!isSupported || !universeChainId) {
      return { data: undefined, isLoading: false }
    }

    // Use sdk-core `Currency.equals` (native vs `nativeOnChain`) — same as `ICurrency` / `Ether.equals` in entities.
    if (currency?.equals(nativeOnChain(universeChainId))) {
      return {
        data: new Price(currency, currency, '1', '1'),
        isLoading: false,
      }
    }

    if (!trade || state === TradeState.LOADING) {
      return { data: undefined, isLoading: state === TradeState.LOADING }
    }

    // if initial quoting fails, we may end up with a DutchOrderTrade
    if (trade && trade instanceof ClassicTrade && currency) {
      const { numerator, denominator } = trade.routes[0].midPrice
      const price = new Price(currency, nativeOnChain(universeChainId), denominator, numerator)
      return { data: price, isLoading: false }
    }

    return { data: undefined, isLoading: false }
  }, [currency, isSupported, state, trade, universeChainId])
}

/**
 * Returns the price in USDC of the input currency
 * @param currency currency to compute the USDC price of
 */
function useStablecoinPrice(currency?: Currency): {
  price?: Price<Currency, Token>
  state: TradeState
} {
  const chainId = useMemo(() => toSupportedChainId(currency?.chainId), [currency?.chainId])
  const amountOut = chainId ? getChainInfo(chainId).spotPriceStablecoinAmount : undefined
  const stablecoin = amountOut?.currency
  const skip = !currency || !amountOut
  const { trade, state } = useRoutingAPITrade(
    skip,
    TradeType.EXACT_OUTPUT,
    amountOut,
    currency,
    INTERNAL_ROUTER_PREFERENCE_PRICE,
  )
  const price = useMemo(() => {
    if (!currency || !stablecoin) {
      return undefined
    }
    // handle usdc
    if (currency?.wrapped.equals(stablecoin)) {
      return new Price(stablecoin, stablecoin, '1', '1')
    }
    // if initial quoting fails, we may end up with a DutchOrderTrade
    if (trade && trade instanceof ClassicTrade) {
      const { numerator, denominator } = trade.routes[0].midPrice
      return new Price(currency, stablecoin, denominator, numerator)
    }
    return undefined
  }, [currency, stablecoin, trade])
  const lastPrice = useRef(price)
  if (
    !price ||
    !lastPrice.current ||
    !price.equalTo(lastPrice.current) ||
    !price.baseCurrency.equals(lastPrice.current.baseCurrency)
  ) {
    lastPrice.current = price
  }
  return { price: lastPrice.current, state }
}

/**
 * Returns USD (fiat) value for a currency amount. Use for Limit, modals, and any flow that needs
 * fiat value of a currency amount. Same shape as useUSDPrice for compatibility with FiatValue UI.
 */
export function useCurrencyAmountFiatValue(
  currencyAmount?: CurrencyAmount<Currency>,
  prefetchCurrency?: Currency,
): {
  data?: number
  isLoading: boolean
} {
  const currency = currencyAmount?.currency ?? prefetchCurrency
  const resolvedChainId = useMemo(() => toSupportedChainId(currency?.chainId), [currency?.chainId])
  const { defaultChainId } = useEnabledChains()
  const chain = toGraphQLChain(resolvedChainId ?? defaultChainId)

  const isWindowVisible = useIsWindowVisible()
  const { data: tokenEthPrice, isLoading: isTokenEthPriceLoading } = useETHPrice(currency)
  const isTokenEthPriced = Boolean(tokenEthPrice || isTokenEthPriceLoading)
  const { data, networkStatus } = useTokenSpotPriceQuery({
    variables: {
      chain: chain ?? Chain.Ethereum,
      address: getNativeTokenDBAddress(chain ?? Chain.Ethereum),
    },
    skip: !isTokenEthPriced || !isWindowVisible,
    pollInterval: PollingInterval.Normal,
    notifyOnNetworkStatusChange: true,
    fetchPolicy: 'cache-first',
  })

  const { price: stablecoinPrice } = useStablecoinPrice(isTokenEthPriced ? undefined : currency)

  return useMemo(() => {
    if (!currencyAmount) {
      return { data: undefined, isLoading: false }
    }
    if (stablecoinPrice) {
      return {
        data: parseFloat(stablecoinPrice.quote(currencyAmount).toSignificant()),
        isLoading: false,
      }
    }
    const ethUSDPrice = data?.token?.project?.markets?.[0]?.price?.value
    if (ethUSDPrice && tokenEthPrice) {
      return {
        data: parseFloat(tokenEthPrice.quote(currencyAmount).toExact()) * ethUSDPrice,
        isLoading: false,
      }
    }
    return {
      data: undefined,
      isLoading: isTokenEthPriceLoading || networkStatus === NetworkStatus.loading,
    }
  }, [
    currencyAmount,
    data?.token?.project?.markets,
    tokenEthPrice,
    isTokenEthPriceLoading,
    networkStatus,
    stablecoinPrice,
  ])
}

/** @deprecated this should only be used in the legacy swap flow; use useCurrencyAmountFiatValue for Limit, modals, etc. */
export function useUSDPrice(
  currencyAmount?: CurrencyAmount<Currency>,
  prefetchCurrency?: Currency,
): {
  data?: number
  isLoading: boolean
} {
  return useCurrencyAmountFiatValue(currencyAmount, prefetchCurrency)
}

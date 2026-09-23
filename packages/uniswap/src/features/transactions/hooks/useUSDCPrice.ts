import { Currency, CurrencyAmount, Price, TradeType } from '@uniswap/sdk-core'
import { useEffect, useMemo, useRef } from 'react'
import { PollingInterval } from 'uniswap/src/constants/misc'
import { isUniverseChainId } from 'uniswap/src/features/chains/types'
import {
  STABLECOIN_AMOUNT_OUT,
  isCurrencySpotPriceStablecoin,
} from 'uniswap/src/features/transactions/hooks/spotPrice'
import { useTrade } from 'uniswap/src/features/transactions/swap/hooks/useTrade'
import { isClassic } from 'uniswap/src/features/transactions/swap/utils/routing'
import { currencyId } from 'uniswap/src/utils/currencyId'

export { STABLECOIN_AMOUNT_OUT } from 'uniswap/src/features/transactions/hooks/spotPrice'

/**
 * Returns the price in USDC of the input currency
 * @param currency currency to compute the USDC price of
 */
export function useUSDCPrice(
  currency?: Currency,
  pollInterval: PollingInterval = PollingInterval.Fast,
): {
  price: Price<Currency, Currency> | undefined
  isLoading: boolean
} {
  const chainId = currency?.chainId

  const quoteAmount = isUniverseChainId(chainId) ? STABLECOIN_AMOUNT_OUT[chainId] : undefined
  const stablecoin = quoteAmount?.currency

  // avoid requesting quotes for stablecoin input
  const currencyIsStablecoin = Boolean(
    stablecoin && currency && isCurrencySpotPriceStablecoin(currency, stablecoin),
  )
  const amountSpecified = currencyIsStablecoin ? undefined : quoteAmount
  const skipQuote = !quoteAmount || currencyIsStablecoin

  const { trade, isLoading, isFetching } = useTrade({
    amountSpecified,
    otherCurrency: currency,
    tradeType: TradeType.EXACT_OUTPUT,
    pollInterval,
    isUSDQuote: true,
    skip: skipQuote,
  })

  const quoteLoading = Boolean(isLoading || isFetching)
  const lastPriceEntryRef = useRef<{ currencyKey: string; price: Price<Currency, Currency> }>()

  const currencyKey = currency ? currencyId(currency) : undefined

  useEffect(() => {
    if (currencyKey !== lastPriceEntryRef.current?.currencyKey) {
      lastPriceEntryRef.current = undefined
    }
  }, [currencyKey])

  return useMemo(() => {
    if (!stablecoin) {
      return { price: undefined, isLoading: false }
    }

    if (currencyIsStablecoin) {
      // handle stablecoin
      return {
        price: new Price(stablecoin, stablecoin, '1', '1') as Price<Currency, Currency>,
        isLoading: false,
      }
    }

    if (trade && isClassic(trade) && trade.routes?.[0] && quoteAmount && currency && currencyKey) {
      const { numerator, denominator } = trade.routes[0].midPrice
      const price = new Price(currency, stablecoin, denominator, numerator) as Price<
        Currency,
        Currency
      >
      lastPriceEntryRef.current = { currencyKey, price }
      return { price, isLoading: quoteLoading }
    }

    if (quoteLoading && currencyKey && lastPriceEntryRef.current?.currencyKey === currencyKey) {
      return { price: lastPriceEntryRef.current.price, isLoading: true }
    }

    return { price: undefined, isLoading: quoteLoading }
  }, [currency, currencyIsStablecoin, currencyKey, quoteAmount, quoteLoading, stablecoin, trade])
}

export function useUSDCValue(
  currencyAmount: CurrencyAmount<Currency> | undefined | null,
): CurrencyAmount<Currency> | null {
  const { price } = useUSDCPrice(currencyAmount?.currency)

  return useMemo(() => {
    if (!price || !currencyAmount) {
      return null
    }
    try {
      return price.quote(currencyAmount)
    } catch {
      return null
    }
  }, [currencyAmount, price])
}

/**
 * @param currencyAmount
 * @returns Returns fiat value of the currency amount, and loading status of the currency<->stable quote
 */
export function useUSDCValueWithStatus(
  currencyAmount: CurrencyAmount<Currency> | undefined | null,
): {
  value: CurrencyAmount<Currency> | null
  isLoading: boolean
} {
  const { price, isLoading } = useUSDCPrice(currencyAmount?.currency)

  return useMemo(() => {
    if (!price || !currencyAmount) {
      return { value: null, isLoading }
    }
    try {
      return { value: price.quote(currencyAmount), isLoading }
    } catch {
      return {
        value: null,
        isLoading,
      }
    }
  }, [currencyAmount, isLoading, price])
}

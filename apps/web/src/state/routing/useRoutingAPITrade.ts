import { skipToken } from '@reduxjs/toolkit/query/react'
import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { Protocol } from '@uniswap/router-sdk'
import { Currency, CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import { useRoutingAPIArguments } from 'lib/hooks/routing/useRoutingAPIArguments'
import ms from 'ms'
import { useEffect, useMemo } from 'react'
import { useGetQuoteQuery, useGetQuoteQueryState } from 'state/routing/slice'
import { getCachedQuote, getQuoteCacheKey, setCachedQuote } from 'state/routing/quoteCache'
import {
  ClassicTrade,
  INTERNAL_ROUTER_PREFERENCE_PRICE,
  LimitOrderMarketPriceFields,
  QuoteIntent,
  QuoteMethod,
  QuoteState,
  RouterPreference,
  SubmittableTrade,
  TradeState,
} from 'state/routing/types'
import { isExactInput } from 'state/routing/utils'
import { AVERAGE_L1_BLOCK_TIME_MS } from 'uniswap/src/features/transactions/hooks/usePollingIntervalByChain'
import { getLogger } from 'utilities/src/logger/logger'

const TRADE_NOT_FOUND = {
  state: TradeState.NO_ROUTE_FOUND,
  trade: undefined,
  currentData: undefined,
} as const
const TRADE_LOADING = {
  state: TradeState.LOADING,
  trade: undefined,
  currentData: undefined,
} as const

export function useRoutingAPITrade<TTradeType extends TradeType>(
  skipFetch: boolean,
  tradeType: TTradeType,
  amountSpecified: CurrencyAmount<Currency> | undefined,
  otherCurrency: Currency | undefined,
  routerPreference: typeof INTERNAL_ROUTER_PREFERENCE_PRICE,
  account?: string,
  protocolPreferences?: Protocol[],
  quoteIntent?: QuoteIntent,
): {
  state: TradeState
  trade?: ClassicTrade
  currentTrade?: ClassicTrade
  swapQuoteLatency?: number
  limitOrderQuote?: LimitOrderMarketPriceFields
}

export function useRoutingAPITrade<TTradeType extends TradeType>(
  skipFetch: boolean,
  tradeType: TTradeType,
  amountSpecified: CurrencyAmount<Currency> | undefined,
  otherCurrency: Currency | undefined,
  routerPreference: RouterPreference,
  account?: string,
  protocolPreferences?: Protocol[],
  quoteIntent?: QuoteIntent,
): {
  state: TradeState
  trade?: SubmittableTrade
  currentTrade?: SubmittableTrade
  swapQuoteLatency?: number
  limitOrderQuote?: LimitOrderMarketPriceFields
}

/**
 * Returns the best trade by invoking the routing api or the smart order router on the client
 * @param tradeType whether the swap is an exact in/out
 * @param amountSpecified the exact amount to swap in/out
 * @param otherCurrency the desired output/payment currency
 */
export function useRoutingAPITrade<TTradeType extends TradeType>(
  skipFetch = false,
  tradeType: TTradeType,
  amountSpecified: CurrencyAmount<Currency> | undefined,
  otherCurrency: Currency | undefined,
  routerPreference: RouterPreference | typeof INTERNAL_ROUTER_PREFERENCE_PRICE,
  account?: string,
  protocolPreferences?: Protocol[],
  quoteIntent?: QuoteIntent,
): {
  state: TradeState
  trade?: SubmittableTrade
  currentTrade?: SubmittableTrade
  method?: QuoteMethod
  swapQuoteLatency?: number
  limitOrderQuote?: LimitOrderMarketPriceFields
} {
  const [currencyIn, currencyOut]: [Currency | undefined, Currency | undefined] = useMemo(
    () =>
      isExactInput(tradeType)
        ? [amountSpecified?.currency, otherCurrency]
        : [otherCurrency, amountSpecified?.currency],
    [amountSpecified, otherCurrency, tradeType],
  )

  const queryArgs = useRoutingAPIArguments({
    account,
    tokenIn: currencyIn,
    tokenOut: currencyOut,
    amount: amountSpecified,
    tradeType,
    routerPreference,
    protocolPreferences,
    quoteIntent,
  })
  // skip all pricing and quote requests if the window is not focused
  const isWindowVisible = useIsWindowVisible()

  const {
    isError,
    data: tradeResult,
    error,
    currentData,
    isFetching: isRtkQuoteFetching,
    isLoading: isRtkQuoteLoading,
    isUninitialized: isRtkQuoteUninitialized,
    status: quoteRequestStatus,
  } = useGetQuoteQueryState(queryArgs)
  useGetQuoteQuery(skipFetch || !isWindowVisible ? skipToken : queryArgs, {
    // Price-fetching and limit market reference are informational; poll less frequently.
    pollingInterval:
      routerPreference === INTERNAL_ROUTER_PREFERENCE_PRICE || quoteIntent === QuoteIntent.LimitMarketPrice
        ? ms(`1m`)
        : AVERAGE_L1_BLOCK_TIME_MS,
    // If latest quote from cache was fetched > 2m ago, instantly repoll for another instead of waiting for next poll period
    refetchOnMountOrArgChange: 2 * 60,
  })

  // 短 TTL 持久化：有结果时写入 localStorage，刷新后几秒内可作占位
  useEffect(() => {
    if (queryArgs === skipToken || !tradeResult) {
      return
    }
    setCachedQuote(getQuoteCacheKey(queryArgs), { state: tradeResult.state, timestamp: Date.now() })
  }, [queryArgs, tradeResult])

  useEffect(() => {
    if (
      !tradeResult ||
      tradeResult.state !== QuoteState.NOT_FOUND ||
      tradeResult.errorCode !== 'BridgeQuoteUnavailable' ||
      queryArgs === skipToken
    ) {
      return
    }

    const popupKey = `bridge-quote-unavailable:${queryArgs.tokenInChainId}:${queryArgs.tokenOutChainId}`
    popupRegistry.addPopup({ type: PopupType.BridgeQuoteUnavailable }, popupKey)
  }, [queryArgs, tradeResult])

  /** True while RTK is still resolving the latest quote vs `currentData` (not the HTTP in-flight flag). */
  const isTradeDataTransitioning = currentData !== tradeResult || !currentData

  /** Quote request is in flight (tab visible, fetch not skipped). Do not confuse with “empty API body”. */
  const isAwaitingQuoteResult =
    queryArgs !== skipToken &&
    !skipFetch &&
    isWindowVisible &&
    !isError &&
    (quoteRequestStatus === 'pending' ||
      quoteRequestStatus === 'uninitialized' ||
      isRtkQuoteUninitialized ||
      isRtkQuoteLoading ||
      isRtkQuoteFetching)

  return useMemo(() => {
    if (!tradeResult && !currentData) {
      if (queryArgs !== skipToken) {
        const cached = getCachedQuote(getQuoteCacheKey(queryArgs))
        if (cached) {
          return { ...TRADE_LOADING }
        }
        if (isAwaitingQuoteResult) {
          return { ...TRADE_LOADING }
        }
      }
      const isExpectedIdleState = queryArgs === skipToken || skipFetch || !isWindowVisible
      if (!isExpectedIdleState) {
        getLogger().debug(
          'useRoutingAPITrade',
          'useMemo',
          'No quote in RTK cache after request finished; using TradeState.INVALID',
        )
      }
      return {
        state: TradeState.INVALID,
        trade: undefined,
        currentTrade: undefined,
        swapQuoteLatency: undefined,
        limitOrderQuote: undefined,
      }
    }
    if (amountSpecified && otherCurrency && queryArgs === skipToken) {
      return {
        state: TradeState.STALE,
        trade: tradeResult?.trade,
        currentTrade: currentData?.trade,
        swapQuoteLatency: tradeResult?.latencyMs,
        limitOrderQuote:
          tradeResult?.state === QuoteState.SUCCESS ? tradeResult.limitOrderQuote : undefined,
      }
    } else if (!amountSpecified || isError || queryArgs === skipToken) {
      return {
        state: TradeState.INVALID,
        trade: undefined,
        currentTrade: currentData?.trade,
        error: JSON.stringify(error),
        limitOrderQuote: undefined,
      }
    } else if (tradeResult?.state === QuoteState.NOT_FOUND && !isTradeDataTransitioning) {
      return TRADE_NOT_FOUND
    } else if (!tradeResult?.trade) {
      return TRADE_LOADING
    } else {
      return {
        state: isTradeDataTransitioning ? TradeState.LOADING : TradeState.VALID,
        trade: tradeResult?.trade,
        currentTrade: currentData?.trade,
        swapQuoteLatency: tradeResult?.latencyMs,
        limitOrderQuote:
          tradeResult?.state === QuoteState.SUCCESS ? tradeResult.limitOrderQuote : undefined,
      }
    }
  }, [
    amountSpecified,
    error,
    isError,
    isAwaitingQuoteResult,
    isTradeDataTransitioning,
    isWindowVisible,
    queryArgs,
    skipFetch,
    tradeResult,
    currentData,
    otherCurrency,
    // Note: tradeResult and currentData are objects, so we include them directly
    // rather than their nested properties to avoid unnecessary re-renders
  ])
}

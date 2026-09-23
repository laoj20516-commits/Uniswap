import { Currency, CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import { type MutableRefObject, useEffect, useMemo, useRef, useState } from 'react'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import type { DiscriminatedQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { useTradingApiQuoteQuery } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiQuoteQuery'
import { TradeType as TradingApiTradeType } from 'uniswap/src/data/tradingApi/__generated__/index'
import { GasEstimate, type GasStrategy } from 'uniswap/src/data/tradingApi/types'
import { useActiveGasStrategy, useShadowGasStrategies } from 'uniswap/src/features/gas/hooks'
import { areEqualGasStrategies } from 'uniswap/src/features/gas/types'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { usePollingIntervalByChain } from 'uniswap/src/features/transactions/hooks/usePollingIntervalByChain'
import { useIndicativeTrade } from 'uniswap/src/features/transactions/swap/hooks/useIndicativeTrade'
import { useV4SwapEnabled } from 'uniswap/src/features/transactions/swap/hooks/useV4SwapEnabled'
import { useCheckPermissionsQuery } from 'uniswap/src/data/apiClients/tradingApi/useCheckPermissionsQuery'
import { isKnownPermissionedTokenAddress } from 'uniswap/src/data/permissionedTokens/registry'
import { TradeWithStatus, UseTradeArgs } from 'uniswap/src/features/transactions/swap/types/trade'
import {
  SWAP_GAS_URGENCY_OVERRIDE,
  getTokenAddressForApi,
  toTradingApiSupportedChainId,
  transformTradingApiResponseToTrade,
  useQuoteRoutingParams,
  useQuoteSlippageParams,
  validateTrade,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { GasFeeEstimates } from 'uniswap/src/features/transactions/types/transactionDetails'
import { CurrencyField } from 'uniswap/src/types/currency'
import { areCurrencyIdsEqual, currencyId } from 'uniswap/src/utils/currencyId'
import { getLogger } from 'utilities/src/logger/logger'
import { isMobileApp } from 'utilities/src/platform'
import { ONE_SECOND_MS, inXMinutesUnix } from 'utilities/src/time/time'

// error strings hardcoded in @uniswap/unified-routing-api
// https://github.com/Uniswap/unified-routing-api/blob/020ea371a00d4cc25ce9f9906479b00a43c65f2c/lib/util/errors.ts#L4
export const SWAP_QUOTE_ERROR = 'QUOTE_ERROR'

export const API_RATE_LIMIT_ERROR = 'TOO_MANY_REQUESTS'

// The TradingAPI requires an address for the swapper field; we supply a placeholder address if no account is connected.
// Note: This address was randomly generated.
const UNCONNECTED_ADDRESS = '0xAAAA44272dc658575Ba38f43C438447dDED45358'

const DEFAULT_SWAP_VALIDITY_TIME_MINS = 30

function logUseTradeQuoteSideEffects(
  error: Error | null | undefined,
  data: DiscriminatedQuoteResponse | undefined,
  isUSDQuote: boolean | undefined,
  quoteRequestArgs: Parameters<typeof useTradingApiQuoteQuery>[0]['params'] | undefined,
): void {
  if (error && (!isMobileApp || !(error instanceof FetchError)) && !isUSDQuote) {
    getLogger().error(error, {
      tags: { file: 'useTrade', function: 'quote' },
      extra: { ...quoteRequestArgs },
    })
  }
  if (data && !data.quote) {
    getLogger().error(new Error('Unexpected empty Trading API response'), {
      tags: { file: 'useTrade', function: 'quote' },
      extra: { quoteRequestArgs },
    })
  }
}

function gasEstimatesFromDiscriminatedQuote(
  data: DiscriminatedQuoteResponse | undefined,
  activeGasStrategy: GasStrategy,
): GasFeeEstimates | undefined {
  const quoteGasEstimates =
    data?.quote && 'gasEstimates' in data.quote ? data.quote.gasEstimates : undefined
  if (!Array.isArray(quoteGasEstimates) || quoteGasEstimates.length === 0) {
    return undefined
  }
  const activeGasEstimate = quoteGasEstimates.find((e: GasEstimate) =>
    areEqualGasStrategies(e.strategy, activeGasStrategy),
  )
  if (!activeGasEstimate) {
    return undefined
  }
  return {
    activeEstimate: activeGasEstimate,
    shadowEstimates: quoteGasEstimates.filter((e: GasEstimate) => e !== activeGasEstimate),
  }
}

type UseTradeMemoBuildArgs = {
  error: Error | null | undefined
  data: DiscriminatedQuoteResponse | undefined
  currencyIn: Currency | null | undefined
  currencyOut: Currency | null | undefined
  amount: CurrencyAmount<Currency> | null | undefined
  tradeType: TradeType
  isLoading: boolean
  isFetching: boolean
  isDebouncing: boolean | undefined
  isUSDQuote: boolean | undefined
  activeGasStrategy: GasStrategy
  quoteRequestArgs: Parameters<typeof useTradingApiQuoteQuery>[0]['params'] | undefined
  errorRef: MutableRefObject<Error | null>
  indicativeTrade: TradeWithStatus['indicativeTrade']
  indicativeIsLoading: boolean
}

function buildUseTradeMemoResult(p: UseTradeMemoBuildArgs): TradeWithStatus {
  logUseTradeQuoteSideEffects(p.error, p.data, p.isUSDQuote, p.quoteRequestArgs)
  const gasEstimates = gasEstimatesFromDiscriminatedQuote(p.data, p.activeGasStrategy)

  if (!p.data?.quote || !p.currencyIn || !p.currencyOut) {
    return {
      isLoading: p.isLoading,
      isFetching: p.isFetching,
      trade: null,
      indicativeTrade: p.isLoading ? p.indicativeTrade : undefined,
      isIndicativeLoading: p.indicativeIsLoading,
      error: p.errorRef.current,
      gasEstimates,
    }
  }

  const formattedTrade = transformTradingApiResponseToTrade({
    currencyIn: p.currencyIn,
    currencyOut: p.currencyOut,
    tradeType: p.tradeType,
    deadline: inXMinutesUnix(DEFAULT_SWAP_VALIDITY_TIME_MINS), // TODO(MOB-3050): set deadline as `quoteRequestArgs.deadline`
    data: p.data,
    isUsdSpotQuote: p.isUSDQuote,
  })

  if (!formattedTrade) {
    return {
      isLoading: p.isLoading,
      isFetching: p.isFetching,
      trade: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      error: new Error('Unable to validate trade'),
      gasEstimates,
    }
  }

  const exactCurrencyField =
    p.tradeType === TradeType.EXACT_INPUT ? CurrencyField.INPUT : CurrencyField.OUTPUT

  // USD spot / Buy 参考价：轮询与路由解析之间易出现瞬时 trade↔form 不一致；validateTrade 已安全丢弃（返回 null），勿打 WARN 刷屏（见 tradingApi#validateTrade 注释）。
  const logValidateMismatch = !p.isFetching && !p.isDebouncing && !p.isUSDQuote

  const trade = validateTrade({
    trade: formattedTrade,
    currencyIn: p.currencyIn,
    currencyOut: p.currencyOut,
    exactAmount: p.amount,
    exactCurrencyField,
    logMismatch: logValidateMismatch,
    skipExactAmountMatch: Boolean(p.isUSDQuote),
  })

  if (trade === null) {
    return {
      isLoading: p.isLoading,
      isFetching: p.isFetching,
      trade: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      error: new Error('Unable to validate trade'),
      gasEstimates,
    }
  }

  return {
    isLoading: Boolean(p.isDebouncing || p.isLoading),
    isFetching: p.isFetching,
    trade,
    indicativeTrade: p.indicativeTrade,
    isIndicativeLoading: p.indicativeIsLoading,
    error: p.error ?? null,
    gasEstimates,
  }
}

export function useTrade({
  account,
  amountSpecified: amount,
  otherCurrency,
  tradeType,
  pollInterval,
  customSlippageTolerance,
  isUSDQuote,
  skip,
  selectedProtocols,
  isDebouncing,
  getGeneratePermitAsTransaction,
  isV4HookPoolsEnabled,
}: UseTradeArgs): TradeWithStatus {
  const activeAccountAddress = account?.address

  /***** Format request arguments ******/

  const currencyIn = tradeType === TradeType.EXACT_INPUT ? amount?.currency : otherCurrency
  const currencyOut = tradeType === TradeType.EXACT_OUTPUT ? amount?.currency : otherCurrency
  const currencyInEqualsCurrencyOut =
    currencyIn &&
    currencyOut &&
    areCurrencyIdsEqual(currencyId(currencyIn), currencyId(currencyOut))

  const tokenInChainId = toTradingApiSupportedChainId(currencyIn?.chainId)
  const v4SwapEnabled = useV4SwapEnabled(tokenInChainId)

  const tokenOutChainId = toTradingApiSupportedChainId(currencyOut?.chainId)
  const tokenInAddress = getTokenAddressForApi(currencyIn)
  const tokenOutAddress = getTokenAddressForApi(currencyOut)
  const activeGasStrategy = useActiveGasStrategy(tokenInChainId, 'swap')
  const shadowGasStrategies = useShadowGasStrategies(tokenInChainId, 'swap')

  const generatePermitAsTransaction = getGeneratePermitAsTransaction?.(currencyIn?.chainId)

  const permissionsChainId = tokenInChainId ?? tokenOutChainId
  const permissionsTokens = useMemo(() => {
    const tokens = [tokenInAddress, tokenOutAddress].filter(
      (address): address is string => typeof address === 'string' && address.length > 0,
    )
    return tokens.length > 0 ? tokens : undefined
  }, [tokenInAddress, tokenOutAddress])

  useCheckPermissionsQuery({
    params:
      permissionsChainId && activeAccountAddress && permissionsTokens
        ? {
            chainId: permissionsChainId,
            walletAddress: activeAccountAddress,
            tokens: permissionsTokens,
          }
        : undefined,
    enabled: !skip && !isUSDQuote,
  })

  const isPermissionedSwap = useMemo(
    () =>
      Boolean(
        (permissionsChainId &&
          tokenInAddress &&
          isKnownPermissionedTokenAddress(permissionsChainId, tokenInAddress)) ||
          (permissionsChainId &&
            tokenOutAddress &&
            isKnownPermissionedTokenAddress(permissionsChainId, tokenOutAddress)),
      ),
    [permissionsChainId, tokenInAddress, tokenOutAddress],
  )

  const routingParams = useQuoteRoutingParams({
    selectedProtocols,
    tokenInChainId: currencyIn?.chainId,
    tokenOutChainId: currencyOut?.chainId,
    isUSDQuote,
    isV4HookPoolsEnabled,
  })
  const slippageParams = useQuoteSlippageParams({
    customSlippageTolerance,
    tokenInChainId: currencyIn?.chainId,
    tokenOutChainId: currencyOut?.chainId,
    isUSDQuote,
  })

  const requestTradeType =
    tradeType === TradeType.EXACT_INPUT
      ? TradingApiTradeType.EXACT_INPUT
      : TradingApiTradeType.EXACT_OUTPUT

  const isZeroAmount = amount?.quotient.toString() === '0'

  const skipQuery =
    skip ||
    !tokenInAddress ||
    !tokenOutAddress ||
    !tokenInChainId ||
    !tokenOutChainId ||
    !amount ||
    isZeroAmount ||
    currencyInEqualsCurrencyOut

  const quoteRequestArgs = useMemo(():
    | Parameters<typeof useTradingApiQuoteQuery>[0]['params']
    | undefined => {
    if (skipQuery) {
      return undefined
    }
    return {
      amount: amount.quotient.toString(),
      generatePermitAsTransaction,
      gasStrategies: [activeGasStrategy, ...(shadowGasStrategies ?? [])],
      isUSDQuote,
      swapper: activeAccountAddress ?? UNCONNECTED_ADDRESS,
      tokenIn: tokenInAddress,
      tokenInChainId,
      tokenOut: tokenOutAddress,
      tokenOutChainId,
      type: requestTradeType,
      urgency: SWAP_GAS_URGENCY_OVERRIDE,
      v4Enabled: v4SwapEnabled,
      permissionCheckChainId: tokenInChainId,
      permissionCheckTokenAddresses: [tokenInAddress, tokenOutAddress],
      isPermissionedToken: isPermissionedSwap,
      ...routingParams,
      ...slippageParams,
    }
  }, [
    activeAccountAddress,
    activeGasStrategy,
    amount,
    generatePermitAsTransaction,
    isUSDQuote,
    requestTradeType,
    routingParams,
    shadowGasStrategies,
    skipQuery,
    slippageParams,
    tokenInAddress,
    tokenInChainId,
    tokenOutAddress,
    tokenOutChainId,
    v4SwapEnabled,
    isPermissionedSwap,
  ])

  /***** Fetch quote from trading API  ******/

  const pollingIntervalForChain = usePollingIntervalByChain(currencyIn?.chainId)
  const internalPollInterval = pollInterval ?? pollingIntervalForChain

  const response = useTradingApiQuoteQuery({
    params: quoteRequestArgs,
    refetchInterval: internalPollInterval,
    // We set the `gcTime` to 15 seconds longer than the refetch interval so that there's more than enough time for a refetch to complete before we clear the stale data.
    // If the user loses internet connection (or leaves the app and comes back) for longer than this,
    // then we clear stale data and show a big loading spinner in the swap review screen.
    immediateGcTime: internalPollInterval + ONE_SECOND_MS * 15,
    // We want to retry once, rather than the default, in order to populate response.error / Error UI sooner.
    // The query will still poll after failed retries, due to staleness.
    retry: 1,
  })

  const {
    error,
    data,
    isLoading: queryIsLoading,
    isFetching,
    errorUpdatedAt,
    dataUpdatedAt,
    fetchStatus,
  } = response

  // Measure and report quote latency
  const [lastReqStart, setLastReqStart] = useState<number | undefined>()
  useEffect(() => {
    // Don't log USD quotes
    if (isUSDQuote) {
      return
    }

    // record start of fetching
    if (fetchStatus === 'fetching' && lastReqStart === undefined) {
      setLastReqStart(Date.now())
    }

    // log end of fetching
    if (fetchStatus === 'idle' && lastReqStart) {
      getLogger().info('useTrade', 'useTrade', 'Quote Latency', {
        quoteLatency: Date.now() - lastReqStart,
        chainIdIn: tokenInChainId,
        chainIdOut: tokenOutChainId,
        isBridging: currencyInEqualsCurrencyOut,
      })
      setLastReqStart(undefined)
    }
  }, [
    fetchStatus,
    lastReqStart,
    isUSDQuote,
    tokenInChainId,
    tokenOutChainId,
    currencyInEqualsCurrencyOut,
  ])

  const errorRef = useRef<Error | null>(error)

  // We want to keep the error while react-query is refetching, so that the error message doesn't go in and out while it's polling.
  if (errorUpdatedAt > dataUpdatedAt) {
    // If there's a new error, save the new one. If there's no error (we're re-fetching), keep the old one.
    errorRef.current = error ?? errorRef.current
  } else {
    errorRef.current = error
  }

  const isLoading = (amount && isDebouncing) || queryIsLoading
  const indicativeQuotesEnabled = useFeatureFlag(FeatureFlags.IndicativeSwapQuotes)

  const indicative = useIndicativeTrade({
    quoteRequestArgs,
    currencyIn,
    currencyOut,
    skip: !indicativeQuotesEnabled || isUSDQuote,
  })

  /***** Format `trade` type, add errors if needed.  ******/

  return useMemo(
    () =>
      buildUseTradeMemoResult({
        error,
        data,
        currencyIn,
        currencyOut,
        amount,
        tradeType,
        isLoading,
        isFetching,
        isDebouncing,
        isUSDQuote,
        activeGasStrategy,
        quoteRequestArgs,
        errorRef,
        indicativeTrade: indicative.trade,
        indicativeIsLoading: indicative.isLoading,
      }),
    [
      activeGasStrategy,
      amount,
      currencyIn,
      currencyOut,
      data,
      error,
      isDebouncing,
      isFetching,
      isLoading,
      isUSDQuote,
      indicative.trade,
      indicative.isLoading,
      quoteRequestArgs,
      tradeType,
    ],
  )
}

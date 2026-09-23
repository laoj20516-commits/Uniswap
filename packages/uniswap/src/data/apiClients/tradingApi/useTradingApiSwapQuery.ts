import { UseQueryResult, skipToken } from '@tanstack/react-query'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { useQueryWithImmediateGarbageCollection } from 'uniswap/src/data/apiClients/hooks/useQueryWithImmediateGarbageCollection'
import { tradingApiParamsKeyOrSkip } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'
import {
  WithV4Flag,
  fetchSwap,
  fetchSwap5792,
} from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { UseQueryWithImmediateGarbageCollectionApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import { getTradeSettingsDeadline, omitTradeSettingsDeadlineForQueryKey } from 'uniswap/src/data/apiClients/tradingApi/utils/getTradeSettingsDeadline'
import { CreateSwapRequest } from 'uniswap/src/data/tradingApi/__generated__'
import {
  SwapData,
  convertSwap5792ResponseToSwapData,
  convertSwapResponseToSwapData,
} from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/evm/evmSwapRepository'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

type SwapQueryArgs = UseQueryWithImmediateGarbageCollectionApiHelperHookArgs<
  WithV4Flag<CreateSwapRequest>,
  SwapData
> & {
  /**
   * TransactionSettings custom deadline in minutes. Absolute unix `deadline` is applied in
   * `queryFn` (and omitted from the query key) so RQ keys stay stable across renders.
   */
  deadlineMinutes?: number
}

export function useTradingApiSwapQuery(
  { params, deadlineMinutes, ...rest }: SwapQueryArgs,
  config?: { canBatchTransactions?: boolean },
): UseQueryResult<SwapData> {
  // Include the trading-api path in the key: `canBatchTransactions` only swaps `queryFn`, so a
  // legacy `/v1/swap` result must not be reused after wallet capabilities flip on for `/v1/swap_5792`.
  const swapPath = config?.canBatchTransactions
    ? uniswapUrls.tradingApiPaths.swap5792
    : uniswapUrls.tradingApiPaths.swap
  const queryKey = [
    ReactQueryCacheKey.TradingApi,
    swapPath,
    tradingApiParamsKeyOrSkip(
      omitTradeSettingsDeadlineForQueryKey(params as Record<string, unknown> | undefined),
    ),
    // Minutes setting affects the body deadline; include so toggling settings refetches.
    deadlineMinutes ?? 'default-deadline',
  ]
  const fetch = config?.canBatchTransactions ? fetch5792 : fetchLegacy

  return useQueryWithImmediateGarbageCollection<SwapData>({
    queryKey,
    queryFn: params
      ? (): Promise<SwapData> =>
          fetch({
            ...params,
            deadline: getTradeSettingsDeadline(deadlineMinutes),
          })
      : skipToken,
    ...rest,
  })
}

async function fetchLegacy(params: WithV4Flag<CreateSwapRequest>): Promise<SwapData> {
  return convertSwapResponseToSwapData(await fetchSwap(params))
}

async function fetch5792(params: WithV4Flag<CreateSwapRequest>): Promise<SwapData> {
  return convertSwap5792ResponseToSwapData(await fetchSwap5792(params))
}

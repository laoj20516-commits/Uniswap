import { UseQueryResult, skipToken } from '@tanstack/react-query'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { useQueryWithImmediateGarbageCollection } from 'uniswap/src/data/apiClients/hooks/useQueryWithImmediateGarbageCollection'
import {
  DiscriminatedQuoteResponse,
  WithV4Flag,
  fetchQuote,
} from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { tradingApiParamsKeyOrSkip } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'
import { UseQueryWithImmediateGarbageCollectionApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import { QuoteRequest } from 'uniswap/src/data/tradingApi/__generated__'
import { logSwapQuoteFetch } from 'uniswap/src/features/transactions/swap/analytics'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

/** Params for swap quote React Query: official {@link QuoteRequest} (includes optional `isUSDQuote` extension) + `v4Enabled` for headers. */
export type TradingApiQuoteQueryParams = WithV4Flag<QuoteRequest>

export function useTradingApiQuoteQuery({
  params,
  ...rest
}: UseQueryWithImmediateGarbageCollectionApiHelperHookArgs<
  TradingApiQuoteQueryParams,
  DiscriminatedQuoteResponse
>): UseQueryResult<DiscriminatedQuoteResponse> {
  const queryKey = [
    ReactQueryCacheKey.TradingApi,
    uniswapUrls.tradingApiPaths.quote,
    tradingApiParamsKeyOrSkip(params as Record<string, unknown> | undefined),
  ]

  return useQueryWithImmediateGarbageCollection<DiscriminatedQuoteResponse>({
    queryKey,
    queryFn: params
      ? async (): ReturnType<typeof fetchQuote> => {
          if (params.tokenInChainId) {
            logSwapQuoteFetch({ chainId: params.tokenInChainId, isUSDQuote: params.isUSDQuote })
          }
          return await fetchQuote(params)
        }
      : skipToken,
    ...rest,
  })
}

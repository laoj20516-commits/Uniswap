import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { decreaseLpPosition } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { tradingApiParamsKeyOrSkip } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'
import {
  getTradeSettingsDeadline,
  omitTradeSettingsDeadlineForQueryKey,
} from 'uniswap/src/data/apiClients/tradingApi/utils/getTradeSettingsDeadline'
import { UseQueryApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import {
  DecreaseLPPositionRequest,
  DecreaseLPPositionResponse,
} from 'uniswap/src/data/tradingApi/__generated__'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

export function useDecreaseLpPositionCalldataQuery({
  params,
  deadlineInMinutes,
  ...rest
}: UseQueryApiHelperHookArgs<DecreaseLPPositionRequest, DecreaseLPPositionResponse> & {
  deadlineInMinutes: number | undefined
}): UseQueryResult<DecreaseLPPositionResponse> {
  const queryKey = [
    ReactQueryCacheKey.TradingApi,
    uniswapUrls.tradingApiPaths.decreaseLp,
    tradingApiParamsKeyOrSkip(
      omitTradeSettingsDeadlineForQueryKey(params as Record<string, unknown> | undefined),
    ),
    deadlineInMinutes ?? 'default-deadline',
  ]

  return useQuery<DecreaseLPPositionResponse>({
    queryKey,
    queryFn: async () => {
      if (!params) {
        throw { name: 'Params are required' }
      }
      return await decreaseLpPosition({
        ...params,
        deadline: getTradeSettingsDeadline(deadlineInMinutes),
      })
    },
    ...rest,
  })
}

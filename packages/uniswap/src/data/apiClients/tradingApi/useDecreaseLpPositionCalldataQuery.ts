import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { decreaseLpPosition } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { tradingApiParamsKeyOrSkip } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'
import { getTradeSettingsDeadline } from 'uniswap/src/data/apiClients/tradingApi/utils/getTradeSettingsDeadline'
import { UseQueryApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import { DecreaseLPPositionRequest, DecreaseLPPositionResponse } from 'uniswap/src/data/tradingApi/__generated__'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

export function useDecreaseLpPositionCalldataQuery({
  params,
  deadlineInMinutes,
  ...rest
}: UseQueryApiHelperHookArgs<DecreaseLPPositionRequest, DecreaseLPPositionResponse> & {
  deadlineInMinutes: number | undefined
}): UseQueryResult<DecreaseLPPositionResponse> {
  const deadline = getTradeSettingsDeadline(deadlineInMinutes)
  const paramsWithDeadline = params ? { ...params, deadline } : undefined
  const queryKey = [
    ReactQueryCacheKey.TradingApi,
    uniswapUrls.tradingApiPaths.decreaseLp,
    tradingApiParamsKeyOrSkip(paramsWithDeadline as Record<string, unknown> | undefined),
  ]

  return useQuery<DecreaseLPPositionResponse>({
    queryKey,
    queryFn: async () => {
      if (!params || !paramsWithDeadline) {
        throw { name: 'Params are required' }
      }
      return await decreaseLpPosition(paramsWithDeadline)
    },
    ...rest,
  })
}

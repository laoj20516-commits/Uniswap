import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { createLpPosition } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { tradingApiParamsKeyOrSkip } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'
import { getTradeSettingsDeadline } from 'uniswap/src/data/apiClients/tradingApi/utils/getTradeSettingsDeadline'
import { UseQueryApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import { CreateLPPositionRequest, CreateLPPositionResponse } from 'uniswap/src/data/tradingApi/__generated__'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

export function useCreateLpPositionCalldataQuery({
  params,
  deadlineInMinutes,
  ...rest
}: UseQueryApiHelperHookArgs<CreateLPPositionRequest, CreateLPPositionResponse> & {
  deadlineInMinutes?: number
}): UseQueryResult<CreateLPPositionResponse> {
  const deadline = getTradeSettingsDeadline(deadlineInMinutes)
  const paramsWithDeadline = params ? { ...params, deadline } : undefined
  const queryKey = [
    ReactQueryCacheKey.TradingApi,
    uniswapUrls.tradingApiPaths.createLp,
    tradingApiParamsKeyOrSkip(paramsWithDeadline as Record<string, unknown> | undefined),
  ]

  return useQuery<CreateLPPositionResponse>({
    queryKey,
    queryFn: async () => {
      if (!params || !paramsWithDeadline) {
        throw { name: 'Params are required' }
      }
      return await createLpPosition(paramsWithDeadline)
    },
    ...rest,
  })
}

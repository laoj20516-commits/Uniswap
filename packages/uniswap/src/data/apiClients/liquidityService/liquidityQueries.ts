import { queryOptions, type QueryKey, type UseQueryOptions } from '@tanstack/react-query'
import type {
  HookListRequest,
  HookListResponse,
} from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/api_pb'
import type { UseQueryApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import { V2LiquidityServiceClient } from 'uniswap/src/data/apiClients/liquidityService/LiquidityServiceClient'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { ONE_MINUTE_MS } from 'utilities/src/time/time'

const HOOK_LIST_STALE_TIME = 5 * ONE_MINUTE_MS
const HOOK_LIST_GC_TIME = 30 * ONE_MINUTE_MS

function getHookListQueryOptions(
  client: typeof V2LiquidityServiceClient,
  { params, ...rest }: UseQueryApiHelperHookArgs<HookListRequest, HookListResponse>,
): UseQueryOptions<HookListResponse, Error, HookListResponse, QueryKey> {
  return queryOptions({
    queryKey: [ReactQueryCacheKey.LiquidityService, 'hookList', params] as QueryKey,
    queryFn: async () => {
      if (!params) {
        throw new Error('params required')
      }
      return client.hookList(params)
    },
    staleTime: HOOK_LIST_STALE_TIME,
    gcTime: HOOK_LIST_GC_TIME,
    ...rest,
  })
}

export const liquidityQueries = {
  hookList: (
    input: UseQueryApiHelperHookArgs<HookListRequest, HookListResponse>,
  ): ReturnType<typeof getHookListQueryOptions> =>
    getHookListQueryOptions(V2LiquidityServiceClient, input),
}

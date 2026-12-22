import { UseQueryResult, skipToken, useQuery } from '@tanstack/react-query'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import { UseQueryApiHelperHookArgs } from 'uniswap/src/data/apiClients/types'
import { fetchUsername } from 'uniswap/src/data/apiClients/unitagsApi/UnitagsApiClient'
import { UnitagUsernameRequest, UnitagUsernameResponse } from 'uniswap/src/features/unitags/types'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'
import { ONE_MINUTE_MS, REACT_QUERY_GC_TIME_MS } from 'utilities/src/time/time'

function shouldRetryUnitagsUsernameQuery(failureCount: number, error: unknown): boolean {
  // SharedQueryClient only retries HTTP 500; username checks also need transport-timeout recovery
  // (axios ECONNABORTED → FetchError 504) when the dev-server → backend hop briefly stalls.
  if (failureCount >= 2) {
    return false
  }
  if (!(error instanceof FetchError)) {
    return false
  }
  const status = error.response?.status
  return status === 500 || status === 504
}

export function useUnitagsUsernameQuery({
  params,
  ...rest
}: UseQueryApiHelperHookArgs<
  UnitagUsernameRequest,
  UnitagUsernameResponse
>): UseQueryResult<UnitagUsernameResponse> {
  const queryKey = [ReactQueryCacheKey.UnitagsApi, 'username', params]

  return useQuery<UnitagUsernameResponse>({
    queryKey,
    queryFn: params
      ? async ({ signal }): ReturnType<typeof fetchUsername> => await fetchUsername(params, signal)
      : skipToken,
    staleTime: ONE_MINUTE_MS,
    gcTime: REACT_QUERY_GC_TIME_MS,
    retry: shouldRetryUnitagsUsernameQuery,
    // Keep retries snappy: username typing already debounces 700ms; long backoff stalls Continue.
    retryDelay: (attemptIndex) => Math.min(250 * 2 ** attemptIndex, 1_000),
    ...rest,
  })
}

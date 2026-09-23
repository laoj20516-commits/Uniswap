import { skipToken, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { FetchError } from 'uniswap/src/data/apiClients/FetchError'
import * as TradingApiClient from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { seedKnownPermissionedTokens } from 'uniswap/src/data/apiClients/tradingApi/permissionedTokenStatusCache'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import type {
  CheckPermissionsRequest,
  CheckPermissionsResponse,
} from 'uniswap/src/data/tradingApi/types/checkPermissions'
import { ApiError } from 'uniswap/src/data/tradingApi/__generated__/core/ApiError'
import { getLogger } from 'utilities/src/logger/logger'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

const STALE_TIME_MS = 300_000

type UseCheckPermissionsQueryArgs = {
  params: CheckPermissionsRequest | undefined
  enabled?: boolean
}

function isPermissionsDurationLimitError(error: unknown): boolean {
  if (error instanceof FetchError && error.response.status === 504) {
    return true
  }
  if (error instanceof ApiError && error.status === 504) {
    return true
  }
  // createApiClient maps ECONNABORTED → FetchError 504; OpenAPI then rethrows ApiError
  // with this errors[504] message. Also match message if status is missing on a wrap.
  if (error instanceof Error && error.message.includes('Request duration limit reached')) {
    return true
  }
  const axiosLike = error as { code?: string; cause?: { code?: string } }
  if (axiosLike.code === 'ECONNABORTED' || axiosLike.cause?.code === 'ECONNABORTED') {
    return true
  }
  return false
}

function emptyPermissionsResponse(chainId: number): CheckPermissionsResponse {
  return {
    requestId: `permissions_fail_open_${chainId}`,
    results: [],
  }
}

export function useCheckPermissionsQuery({
  params,
  enabled = true,
}: UseCheckPermissionsQueryArgs): UseQueryResult<CheckPermissionsResponse> {
  const queryKey = [ReactQueryCacheKey.TradingApi, uniswapUrls.tradingApiPaths.permissions, params]
  const queryClient = useQueryClient()

  return useQuery({
    queryKey,
    enabled: enabled && !!params,
    queryFn: params
      ? async (): Promise<CheckPermissionsResponse> => {
          try {
            const response = await TradingApiClient.fetchCheckPermissions(params)
            try {
              seedKnownPermissionedTokens({
                queryClient,
                chainId: params.chainId,
                results: response.results,
              })
            } catch (seedError) {
              getLogger().warn(
                'useCheckPermissionsQuery',
                'seedKnownPermissionedTokens',
                'Failed to cache permissioned-token status',
                { error: seedError, chainId: params.chainId },
              )
            }
            return response
          } catch (error) {
            // Axios ECONNABORTED (10s client timeout) is mapped to FetchError/ApiError 504
            // ("Request duration limit reached"). Permissions is advisory for UR version /
            // allowlist UX — fail open so classic swaps are not blocked by a stalled TAPI hop.
            if (isPermissionsDurationLimitError(error)) {
              getLogger().warn(
                'useCheckPermissionsQuery',
                'queryFn',
                'TAPI CheckPermissions duration limit — failing open',
                { chainId: params.chainId },
              )
              return emptyPermissionsResponse(params.chainId)
            }
            getLogger().warn('useCheckPermissionsQuery', 'queryFn', 'TAPI CheckPermissions failed', {
              error,
              chainId: params.chainId,
            })
            throw error
          }
        }
      : skipToken,
    staleTime: STALE_TIME_MS,
    retry: (failureCount, error): boolean => {
      if (failureCount >= 1) {
        return false
      }
      // Do not retry duration-limit / client timeouts — fail open on first 504.
      if (isPermissionsDurationLimitError(error)) {
        return false
      }
      if (error instanceof FetchError && error.response.status >= 500) {
        return true
      }
      return false
    },
  })
}

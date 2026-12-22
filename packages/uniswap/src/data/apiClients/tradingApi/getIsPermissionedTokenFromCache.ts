import type { QueryClient } from '@tanstack/react-query'
import type { CheckPermissionsResponse } from 'uniswap/src/data/tradingApi/types/checkPermissions'
import { hasKnownPermissionedToken } from 'uniswap/src/data/apiClients/tradingApi/permissionedTokenStatusCache'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

const CHECK_PERMISSIONS_PATH = uniswapUrls.tradingApiPaths.permissions

/** Synchronous permissioned-token probe for UR version header selection (no network). */
export function getIsPermissionedTokenFromCache({
  queryClient,
  tokenAddresses,
  chainId,
}: {
  queryClient: QueryClient
  tokenAddresses: (string | undefined)[]
  chainId: number | undefined
}): boolean {
  if (!chainId) {
    return false
  }

  const targets = new Set(
    tokenAddresses.filter((address): address is string => !!address).map((a) => a.toLowerCase()),
  )
  if (targets.size === 0) {
    return false
  }

  if (
    hasKnownPermissionedToken({
      queryClient,
      chainId,
      tokenAddresses: Array.from(targets),
    })
  ) {
    return true
  }

  const entries = queryClient.getQueriesData<CheckPermissionsResponse>({
    queryKey: [ReactQueryCacheKey.TradingApi, CHECK_PERMISSIONS_PATH],
  })

  return entries.some(([queryKey, data]) => {
    if (!data || getChainIdFromPermissionsKey(queryKey) !== chainId) {
      return false
    }
    return data.results.some(
      (result) => result.isPermissioned && targets.has(result.token.toLowerCase()),
    )
  })
}

function getChainIdFromPermissionsKey(queryKey: readonly unknown[]): number | undefined {
  const params = queryKey[2]
  if (typeof params !== 'object' || params === null) {
    return undefined
  }
  const chainId = (params as Record<string, unknown>).chainId
  return typeof chainId === 'number' ? chainId : undefined
}

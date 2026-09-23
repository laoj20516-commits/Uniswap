import type { QueryClient } from '@tanstack/react-query'
import type { CheckPermissionsResult } from 'uniswap/src/data/tradingApi/types/checkPermissions'
import { ReactQueryCacheKey } from 'utilities/src/reactQuery/cache'

function permissionedTokenStatusKey(
  chainId: number,
  tokenAddress: string,
): [ReactQueryCacheKey, number, string] {
  return [ReactQueryCacheKey.PermissionedTokenStatus, chainId, tokenAddress.toLowerCase()]
}

/** Records confirmed-permissioned tokens from `/permissions` (positives only). */
export function seedKnownPermissionedTokens({
  queryClient,
  chainId,
  results,
}: {
  queryClient: QueryClient
  chainId: number
  results: CheckPermissionsResult[]
}): void {
  for (const result of results) {
    if (result.isPermissioned) {
      queryClient.setQueryData<boolean>(permissionedTokenStatusKey(chainId, result.token), true)
    }
  }
}

export function hasKnownPermissionedToken({
  queryClient,
  chainId,
  tokenAddresses,
}: {
  queryClient: QueryClient
  chainId: number
  tokenAddresses: (string | undefined)[]
}): boolean {
  return tokenAddresses.some(
    (address) =>
      !!address && queryClient.getQueryData<boolean>(permissionedTokenStatusKey(chainId, address)) === true,
  )
}

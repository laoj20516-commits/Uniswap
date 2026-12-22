import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { getIsPermissionedTokenFromCache } from 'uniswap/src/data/apiClients/tradingApi/getIsPermissionedTokenFromCache'
import { UniversalRouterVersion } from 'uniswap/src/data/tradingApi/__generated__'
import {
  UNIVERSAL_ROUTER_VERSION_PERMISSIONED,
  type TradingApiUniversalRouterVersion,
} from 'uniswap/src/data/tradingApi/types/checkPermissions'

export type UniversalRouterVersionHeaderOptions = {
  v4Enabled?: boolean
  chainId?: number
  isPermissionedToken?: boolean
  permissionCheckTokenAddresses?: (string | undefined)[]
}

/**
 * Universal Router 2.2.0 is required for permissioned v4 pools; 2.0/1.2 cannot route through them.
 * Fails closed to the standard v4/non-v4 branch when permissioned status is unknown.
 */
export function resolveUniversalRouterVersionHeader(
  options: UniversalRouterVersionHeaderOptions,
): TradingApiUniversalRouterVersion {
  if (isPermissionedTokenRequest(options)) {
    return UNIVERSAL_ROUTER_VERSION_PERMISSIONED
  }

  return options.v4Enabled ? UniversalRouterVersion._2_0 : UniversalRouterVersion._1_2
}

function isPermissionedTokenRequest(options: UniversalRouterVersionHeaderOptions): boolean {
  if (options.isPermissionedToken !== undefined) {
    return options.isPermissionedToken
  }
  if (options.permissionCheckTokenAddresses?.length) {
    return getIsPermissionedTokenFromCache({
      queryClient: SharedQueryClient,
      tokenAddresses: options.permissionCheckTokenAddresses,
      chainId: options.chainId,
    })
  }
  return false
}

export function buildUniversalRouterVersionHeaders(
  options: UniversalRouterVersionHeaderOptions,
): Record<string, string> {
  return {
    'x-universal-router-version': resolveUniversalRouterVersionHeader(options),
  }
}

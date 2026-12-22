/**
 * Routes served by Cloudflare Pages functions (not CRA SPA routes in `pages/paths.ts`).
 * Shared by `functions` handlers, `getPool` / `getToken`, client metatags, and Jest.
 */

import { DEFAULT_NATIVE_PLACEHOLDER_ADDRESS, NATIVE_CHAIN_ID } from 'constants/tokens'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  exploreUrlParamToGraphqlChain,
  isExploreChainUrlParam,
} from 'uniswap/src/features/chains/exploreUrlParamToGraphqlChain'
import {
  CLOUD_API_IMAGE_ROOT,
  isCloudFunctionApiPathname as isCloudFunctionApiPathnameImpl,
} from 'shared-cloud/cloudFunctionApiPrefixes'

export { exploreUrlParamToGraphqlChain, isExploreChainUrlParam }

const POLYGON_NATIVE_GRAPHQL_ADDRESS = '0x0000000000000000000000000000000000001010'
const CELO_NATIVE_GRAPHQL_ADDRESS = '0x471EcE3750Da237f93B8E339c536989b8978a438'

const CLOUD_API_IMAGE_POOLS_SEGMENT = 'pools' as const
const CLOUD_API_IMAGE_TOKENS_SEGMENT = 'tokens' as const

export const CLOUD_API_IMAGE_POOLS_PREFIX =
  `${CLOUD_API_IMAGE_ROOT}/${CLOUD_API_IMAGE_POOLS_SEGMENT}` as const
export const CLOUD_API_IMAGE_TOKENS_PREFIX =
  `${CLOUD_API_IMAGE_ROOT}/${CLOUD_API_IMAGE_TOKENS_SEGMENT}` as const

export function buildPoolOgImagePath(chainName: string, poolAddress: string): string {
  return `${CLOUD_API_IMAGE_POOLS_PREFIX}/${chainName}/${poolAddress}`
}

/**
 * Canonical token segment for OG URLs and Worker cache keys (`NATIVE` vs `0xeeee…`).
 * Aligns with `isNativeTokenUrlParam` / backend `metaWebDataService` path segments.
 */
export function normalizeOgTokenPathSegment(pathTokenAddress: string): string {
  if (pathTokenAddress === NATIVE_CHAIN_ID) {
    return NATIVE_CHAIN_ID
  }
  if (pathTokenAddress.toLowerCase() === DEFAULT_NATIVE_PLACEHOLDER_ADDRESS.toLowerCase()) {
    return NATIVE_CHAIN_ID
  }
  return pathTokenAddress
}

/**
 * GraphQL `token(chain, address)` variable — native on most chains is `null` (see `TokenWeb` / backend meta).
 */
export function tokenGraphqlAddressFromPath(chainName: string, pathTokenAddress: string): string | null {
  const normalized = normalizeOgTokenPathSegment(pathTokenAddress)
  if (normalized !== NATIVE_CHAIN_ID) {
    return normalized
  }
  const gqlChain = exploreUrlParamToGraphqlChain(chainName)
  if (gqlChain === Chain.Polygon) {
    return POLYGON_NATIVE_GRAPHQL_ADDRESS
  }
  if (gqlChain === Chain.Celo) {
    return CELO_NATIVE_GRAPHQL_ADDRESS
  }
  return null
}

/** Worker Cache API key — shared by explore HTML and `/api/image/tokens/` (same asset, one GraphQL fetch). */
export function buildTokenMetaCacheKey(origin: string, chainName: string, pathTokenAddress: string): string {
  const segment = normalizeOgTokenPathSegment(pathTokenAddress)
  return `${normalizeOrigin(origin)}/tokens/${chainName.toLowerCase()}/${segment}`
}

/** Worker Cache API key — shared by explore HTML and `/api/image/pools/`. */
export function buildPoolMetaCacheKey(origin: string, chainName: string, poolAddress: string): string {
  return `${normalizeOrigin(origin)}/pools/${chainName.toLowerCase()}/${poolAddress}`
}

export function buildTokenOgImagePath(chainName: string, tokenAddress: string): string {
  const segment = normalizeOgTokenPathSegment(tokenAddress)
  return `${CLOUD_API_IMAGE_TOKENS_PREFIX}/${chainName}/${segment}`
}

export function buildPoolOgImageUrl(origin: string, chainName: string, poolAddress: string): string {
  return `${normalizeOrigin(origin)}${buildPoolOgImagePath(chainName, poolAddress)}`
}

export function buildTokenOgImageUrl(origin: string, chainName: string, tokenAddress: string): string {
  return `${normalizeOrigin(origin)}${buildTokenOgImagePath(chainName, tokenAddress)}`
}

/** SPA explore pool route (see `paths.ts` `/explore/pools/:chainName/:poolAddress`). */
export function buildExplorePoolPagePath(chainName: string, poolAddress: string): string {
  return `/explore/pools/${chainName}/${poolAddress}`
}

/** SPA explore token route (see `paths.ts` `/explore/tokens/:chainName/:tokenAddress`). */
export function buildExploreTokenPagePath(chainName: string, tokenAddress: string): string {
  return `/explore/tokens/${chainName}/${tokenAddress}`
}

export function isCloudFunctionApiPathname(pathname: string): boolean {
  return isCloudFunctionApiPathnameImpl(pathname)
}

/**
 * Canonical loopback host for Worker Cache API keys so `localhost` and `127.0.0.1` share one entry.
 */
export function normalizeLoopbackOrigin(origin: string): string {
  const trimmed = origin.endsWith('/') ? origin.slice(0, -1) : origin
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`)
    if (url.hostname === '127.0.0.1') {
      url.hostname = 'localhost'
    }
    return url.origin
  } catch {
    return trimmed
  }
}

function normalizeOrigin(origin: string): string {
  return normalizeLoopbackOrigin(origin)
}

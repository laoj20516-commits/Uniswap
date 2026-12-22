/**
 * Position list/detail data-source policy — prefer authoritative low-latency sources.
 *
 * Production PoolsService index (subgraph / Uniswap API) is primary for historical
 * coverage, but Anvil forks and brand-new NFT mints are never indexed promptly.
 * In those cases PositionManager eth_call is the official V4 periphery contract path
 * (same as v4-periphery PositionManager used by Universal Router LP flows).
 */

import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { parseServiceEnvBool } from './config/parseServiceEnvBool.js'
import { isLocalAnvilForkExclusiveQuoteMode } from './config/quoteDataSourceConfig.js'

const DEFAULT_LIST_SUBGRAPH_CEILING_MS = 2_500
const DEFAULT_GET_API_CEILING_MS = 2_000

/** Fork-exclusive Anvil: skip Uniswap API / The Graph — they never see fork state. */
export function shouldSkipIndexedPositionLookups(): boolean {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return parseServiceEnvBool('POSITIONS_SKIP_INDEXED_LOOKUPS_ON_ANVIL', true)
  }
  return parseServiceEnvBool('POSITIONS_SKIP_INDEXED_LOOKUPS', false)
}

/**
 * Known V4 NFT id → PositionManager is O(1) and ownership-authoritative.
 * Default on: avoids 10–15s indexed miss before a few eth_calls.
 */
export function shouldFetchV4TokenIdFromPositionManagerFirst(
  protocolVersion: ProtocolVersion | undefined,
  tokenId: string | undefined,
): boolean {
  if (!tokenId?.trim()) {
    return false
  }
  const isV4 =
    protocolVersion === undefined ||
    protocolVersion === ProtocolVersion.V4 ||
    protocolVersion === ProtocolVersion.UNSPECIFIED
  if (!isV4) {
    return false
  }
  if (shouldSkipIndexedPositionLookups()) {
    return true
  }
  return parseServiceEnvBool('POSITIONS_V4_TOKEN_ID_ONCHAIN_FIRST', true)
}

/** ListPositions subgraph budget; 0 = skip. Caps wasted wait before on-chain PM. */
export function resolveListPositionsSubgraphTimeoutMs(configuredMs: number): number {
  if (shouldSkipIndexedPositionLookups()) {
    return 0
  }
  const ceilingRaw = Number.parseInt(process.env.LIST_POSITIONS_SUBGRAPH_TIMEOUT_CEILING_MS ?? '', 10)
  const ceiling =
    Number.isFinite(ceilingRaw) && ceilingRaw > 0 ? ceilingRaw : DEFAULT_LIST_SUBGRAPH_CEILING_MS
  return Math.min(Math.max(0, configuredMs), ceiling)
}

/** GetPosition external API budget when indexed lookups are allowed. */
export function resolveGetPositionApiTimeoutMs(configuredMs: number): number {
  if (shouldSkipIndexedPositionLookups()) {
    return 0
  }
  const ceilingRaw = Number.parseInt(process.env.GET_POSITION_API_TIMEOUT_CEILING_MS ?? '', 10)
  const ceiling =
    Number.isFinite(ceilingRaw) && ceilingRaw > 0 ? ceilingRaw : DEFAULT_GET_API_CEILING_MS
  return Math.min(Math.max(0, configuredMs), ceiling)
}

export function shouldUseExternalApiForGetPosition(configured: boolean): boolean {
  if (shouldSkipIndexedPositionLookups()) {
    return false
  }
  return configured
}

export function shouldUseSubgraphForGetPosition(configured: boolean): boolean {
  if (shouldSkipIndexedPositionLookups()) {
    return false
  }
  return configured
}

export function shouldUseSubgraphForListPositions(configured: boolean): boolean {
  if (shouldSkipIndexedPositionLookups()) {
    return false
  }
  return configured
}

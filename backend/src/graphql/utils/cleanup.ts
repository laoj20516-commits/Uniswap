/**
 * Data Cleanup and Sanitization Utilities
 *
 * Provides functions to clean, normalize, and sanitize data from subgraph and external APIs
 * before returning it to the frontend. Ensures data consistency and removes invalid/null values.
 */

import type { Maybe, Nullable } from '../../constants/chainAddresses.js'
import { VALID_CHAINS } from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type {
  Amount,
  LocalPoolDataSource,
  LocalTokenDataSource,
  LocalTransactionDataSource,
  TokenReference as TokenReferenceDataSource,
  V4PoolHookDataSource,
} from '../../types/dataSource.types.js'
import type { ProtocolVersion } from '../../types/graphql.js'
import {
  Currency as CurrencyEnum,
  GraphQLTypename,
  PoolTransactionType,
  ProtocolVersion as ProtocolVersionEnum,
} from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId } from '../client.js'
import { getPoolIdToAddressMap } from '../services/localDataService.js'
import { currencyFromChainAndAddress, isNativeCurrency } from './currencyResolver.js'
import { AddressValidator, resolveGraphqlChainFromTokenFields } from './validation.js'

/** Resolve TokenReference.chain from local wire variants (enum / chainId / "1"). */
function tokenReferenceChain(
  tokenChain: Chain | number | string | undefined,
  tokenChainId: number | undefined,
  fallback: Chain,
): Chain {
  return resolveGraphqlChainFromTokenFields(tokenChain, tokenChainId) ?? fallback
}

/** GraphQL Chain enum membership (rejects chainId strings like "1"). */
const GRAPHQL_CHAIN_ENUM_SET: ReadonlySet<string> = new Set(VALID_CHAINS)

function isGraphqlChainEnumValue(chain: unknown): chain is Chain {
  return typeof chain === 'string' && GRAPHQL_CHAIN_ENUM_SET.has(chain)
}

/** 是否为 V4 风格 64/66 字符 poolId（0x + 62 或 64 hex） */
function is64CharPoolId(s: string): boolean {
  const t = s.trim().toLowerCase()
  return /^0x[a-f0-9]{62}$/.test(t) || /^0x[a-f0-9]{64}$/.test(t)
}

/** 将 64/66 字符 poolId 规范为 66 字符，与 getPoolIdToAddressMap 的键一致 */
function normalizePoolId64To66(poolId: string): string {
  const t = poolId.trim().toLowerCase()
  if (/^0x[a-f0-9]{64}$/.test(t)) {
    return t
  }
  if (/^0x[a-f0-9]{62}$/.test(t)) {
    return '0x00' + t.slice(2)
  }
  return t
}

/**
 * 从 V2/V3 poolId→address 映射中解析 42 字符 address
 * @param chainId - 链 ID (number)
 * @param poolId64 - 64 或 66 字符的 poolId
 * @returns 42 字符 address 或 null
 */
function getAddressFromPoolIdMapping(chainId: number, poolId64: string): string | null {
  const map = getPoolIdToAddressMap(chainId)
  const key = normalizePoolId64To66(poolId64)
  return map[key] ?? null
}

/**
 * Clean and normalize token data from subgraph
 *
 * @param p0 - Local token data source (from localTokens.json) used as fallback for missing fields
 * @param validatedChain - Validated chain enum value (used as fallback if token.chain is missing)
 * @param token - Token reference data from subgraph or other sources
 * @returns Cleaned token reference data or null if invalid
 */
export function cleanTokenData(
  p0: LocalTokenDataSource,
  validatedChain: Chain,
  token: TokenReferenceDataSource | null | undefined,
): TokenReferenceDataSource | null | undefined {
  if (
    !token ||
    typeof token !== 'object' ||
    !('address' in token && token.address) ||
    !('id' in token && token.id)
  ) {
    return null
  }

  try {
    // Extract address from id if it's in "chainId:address" format
    let tokenAddress = token.address
    if (!tokenAddress && token.id) {
      // Check if id is in "chainId:address" format
      if (typeof token.id === 'string' && token.id.includes(':')) {
        const parts = token.id.split(':')
        if (parts.length >= 2) {
          // Extract address part (handle cases where address might contain ':')
          tokenAddress = parts.slice(1).join(':')
        }
      } else {
        tokenAddress = token.id
      }
    }

    // Use validatedChain as fallback if token.chain is missing or invalid
    let tokenChain: Chain = validatedChain
    if (token.chain) {
      try {
        tokenChain = AddressValidator.validateChain(token.chain as string) as Chain
      } catch {
        // If validation fails, use validatedChain
        tokenChain = validatedChain
      }
    }

    // Prefer GraphQL Chain enum when local row stored numeric/string chainId (e.g. 1 / "1")
    if (p0?.chain != null) {
      try {
        const fromLocal =
          typeof p0.chain === 'number' || (typeof p0.chain === 'string' && /^\d+$/.test(p0.chain))
            ? AddressValidator.validateChainFromChainId(p0.chain, 'chain')
            : AddressValidator.validateChain(String(p0.chain), 'chain')
        if (fromLocal) {
          tokenChain = fromLocal
        }
      } catch {
        // keep tokenChain from token / validatedChain
      }
    }

    const sanitizedAddress =
      AddressValidator.sanitize(tokenAddress) ?? (tokenAddress as string | undefined | null) ?? ''
    if (!sanitizedAddress) {
      getLogger().warn('Token data missing required address field', {
        token,
        p0: p0 ? { id: p0.id, address: p0.address } : null,
        validatedChain,
      })
      return null
    }

    // Use p0 (local data source) as fallback for missing fields (symbol, name, decimals)
    const cleaned: TokenReferenceDataSource = {
      // GraphQL Token.id: "{ChainEnum}:{address}" (never chainId prefix)
      id: `${tokenChain}:${sanitizedAddress}`,
      address: sanitizedAddress,
      chain: tokenChain,
      // Preserve symbol, name, decimals from token, fallback to p0 if missing
      symbol:
        'symbol' in token && token.symbol !== undefined && token.symbol !== null
          ? (token.symbol as string | null | undefined)
          : p0?.symbol ?? undefined,
      name:
        'name' in token && token.name !== undefined && token.name !== null
          ? (token.name as string | null | undefined)
          : p0?.name ?? undefined,
      decimals:
        'decimals' in token && token.decimals !== undefined && token.decimals !== null
          ? (token.decimals as number | null | undefined)
          : p0?.decimals ?? undefined,
      __typename: GraphQLTypename.Token,
    }

    // Optional fields (for backward compatibility, but not part of TokenReference)
    // These are kept for internal use but won't be in the final TokenReference type

    // Validate required fields
    if (!cleaned.id || !cleaned.address) {
      getLogger().warn('Token data missing required address field', {
        token,
        p0: p0 ? { id: p0.id, address: p0.address } : null,
        validatedChain,
      })
      return null
    }

    return cleaned
  } catch (error) {
    getLogger().error('Error cleaning token data:', {
      error,
      token,
      p0: p0 ? { id: p0.id, address: p0.address } : null,
      validatedChain,
    })
    return null
  }
}

/**
 * Clean and normalize pool data from subgraph
 */
/**
 * Helper function to fix truncated addresses by padding with zeros
 * If address is shorter than 42 characters (0x + 40 hex), pad it
 *
 * Note: This is a best-effort fix. Truncated addresses may not be recoverable
 * if the truncation happened in the middle or end of the address.
 */
function fixTruncatedAddress(address: Maybe<string>): Nullable<string> {
  if (!address || typeof address !== 'string') {
    return null
  }

  const trimmed = address.trim().toLowerCase()

  // If already valid (42 chars: 0x + 40 hex), return as-is
  if (/^0x[a-f0-9]{40}$/.test(trimmed)) {
    return trimmed
  }

  // If it starts with 0x but is shorter, try to pad it with zeros
  // This assumes the address was truncated from the end
  if (trimmed.startsWith('0x') && trimmed.length > 2 && trimmed.length < 42) {
    const hexPart = trimmed.slice(2)
    // Only pad if it's valid hex and has at least some characters
    // We need at least 8 characters to have a reasonable chance of being correct
    if (/^[a-f0-9]+$/.test(hexPart) && hexPart.length >= 8) {
      const padded = '0x' + hexPart.padEnd(40, '0')
      if (/^0x[a-f0-9]{40}$/.test(padded)) {
        // Log warning about truncated address fix
        getLogger().debug('Fixed truncated address by padding with zeros', {
          original: address,
          fixed: padded,
          note: 'Address was truncated and padded. This may not be the correct address.',
        })
        return padded
      }
    }
  }

  // If 0x + more than 40 hex (e.g. 44 hex = 48 chars from some data sources like WORLDCHAIN pools),
  // take first 42 chars to get a valid Ethereum address (0x + 40 hex)
  if (trimmed.startsWith('0x') && /^0x[a-f0-9]+$/.test(trimmed) && trimmed.length > 42) {
    const candidate = trimmed.substring(0, 42)
    if (/^0x[a-f0-9]{40}$/.test(candidate)) {
      return candidate
    }
  }

  return null
}

/**
 * Extract full address from pool's related fields
 *
 * @param pool - Pool data input (can be from subgraph or local data source)
 * @returns Extracted address string or null if not found
 */
function extractAddressFromPool(pool: PoolDataInput): string | null {
  // Try volumeUSD.id (format: "0x..._volumeUSD" or "pool_volume_...")
  if (
    pool.volumeUSD &&
    typeof pool.volumeUSD === 'object' &&
    'id' in pool.volumeUSD &&
    typeof pool.volumeUSD.id === 'string'
  ) {
    // Format 1: "0x..._volumeUSD" (contains full address)
    const match1 = pool.volumeUSD.id.match(/^(0x[a-f0-9]{40})_/)
    if (match1) {
      return match1[1].toLowerCase()
    }
    // Format 2: "pool_volume_..." (doesn't contain address, skip)
  }

  // Try totalValueLockedUSD.id (format: "0x..._tvlUSD" or "pool_tvl_...")
  if (
    pool.totalValueLockedUSD &&
    typeof pool.totalValueLockedUSD === 'object' &&
    'id' in pool.totalValueLockedUSD &&
    typeof pool.totalValueLockedUSD.id === 'string'
  ) {
    // Format 1: "0x..._tvlUSD" (contains full address)
    const match2 = pool.totalValueLockedUSD.id.match(/^(0x[a-f0-9]{40})_/)
    if (match2) {
      return match2[1].toLowerCase()
    }
    // Format 2: "pool_tvl_..." (doesn't contain address, skip)
  }

  // Try to extract from pool.id if it's in format "CHAINID:0x..."
  if (pool.id && typeof pool.id === 'string') {
    const chainIdMatch = pool.id.match(/^\d+:(0x[a-f0-9]{40})$/)
    if (chainIdMatch) {
      return chainIdMatch[1].toLowerCase()
    }
  }

  return null
}

/**
 * Cleaned pool data structure
 *
 * ⚠️ Note: This is an internal type used for data cleaning and transformation.
 * It is NOT directly mapped to GraphQL schema types (V2Pair, V3Pool, V4Pool).
 *
 * This type is extended to match LocalPoolDataSource for compatibility with QueryResolver.
 * The actual GraphQL schema types are resolved by V2PairResolver, V3PoolResolver, V4PoolResolver.
 *
 * Key differences from GraphQL schema:
 * - Includes chainId (internal use, not in schema)
 * - token0/token1 are TokenReferenceDataSource (will be converted to Token by resolvers)
 * - Includes additional fields for internal processing (reserveUSD, volumeUSD, etc.)
 */
export interface CleanedPoolData {
  id: string
  address: string
  chain: Chain
  chainId: number // Required for compatibility with LocalPoolDataSource
  protocolVersion: 'V2' | 'V3' | 'V4' // Required for compatibility with LocalPoolDataSource
  poolId?: string // For V4 pools
  createdAtTimestamp?: number | null
  feeTier?: number | null
  txCount: number
  token0?: TokenReferenceDataSource | null
  token1?: TokenReferenceDataSource | null
  token0Supply?: string | null
  token1Supply?: string | null
  totalValueLockedToken0?: string | null
  totalValueLockedToken1?: string | null
  totalValueLockedUSD?: string | null
  totalValueLockedETH?: string | null
  reserveUSD?: string | null
  reserve0?: string | null
  reserve1?: string | null
  totalSupply?: string | null
  volumeUSD?: string | null
  feesUSD?: string | null
  token0Price?: string | null
  token1Price?: string | null
  liquidity?: string | null
  sqrtPrice?: string | null
  tick?: number | null
}

/**
 * Input pool data type (can be from subgraph or local data source)
 *
 * ⚠️ V4 Pool 特殊处理：
 * - V4 pools 必须提供 poolId (64-char hash)
 * - V4 pools 必须提供 hook 字段（可以是 null）
 * - V4 pools 不使用 address 字段（如果提供会被忽略）
 *
 * ⚠️ V2/V3 Pool 特殊处理：
 * - V2/V3 pools 必须提供 address (42-char)
 * - V2/V3 pools 不使用 poolId 字段
 * - V2/V3 pools 不使用 hook 字段
 */
export type PoolDataInput = Partial<LocalPoolDataSource> & {
  id?: string | null | undefined
  address?: string | null | undefined
  protocolVersion?: 'V2' | 'V3' | 'V4' | undefined
  /**
   * Pool ID（仅 V4，V4 Pool 必需）
   *
   * V4: 64 字符哈希 (0x + 62 hex)
   * V2/V3: 不使用此字段
   *
   * ⚠️ 对于 V4 pools，此字段是必需的（即使标记为可选，实际使用时必须提供）
   */
  poolId?: string | null | undefined
  /**
   * Hook 地址（仅 V4，V4 Pool 必需）
   *
   * V4: 必须存在（可以是 null，但字段必须存在）
   * V2/V3: 不使用此字段
   *
   * ⚠️ 对于 V4 pools，此字段是必需的（即使标记为可选，实际使用时必须提供）
   *
   * 对应 GraphQL schema: V4Pool.hook: V4PoolHook
   * - hook 可以是 null（表示没有 hook）
   * - 如果 hook 存在，id 和 address 都是必需字段
   * - hook.address 必须是有效的以太坊地址（42 chars: 0x + 40 hex）
   */
  hook?: V4PoolHookDataSource | null | undefined
  /**
   * 奖励活动（仅 V4，V4 Pool 可选）
   *
   * V4: 可选字段，如果存在则包含奖励活动信息
   * V2/V3: 不使用此字段
   */
  rewardsCampaign?:
    | {
        id?: string | null | undefined
        boostedApr?: number | null | undefined
        startTimestamp?: number | null | undefined
        endTimestamp?: number | null | undefined
        totalRewardAllocation?: string | null | undefined
        distributedRewards?: string | null | undefined
      }
    | null
    | undefined
  volumeUSD?:
    | { id?: string; value?: string | number | { value: string | number; currency?: string } }
    | string
    | number
    | Amount
    | { value: string | number; currency?: string }
    | null
    | undefined
  totalValueLockedUSD?:
    | { id?: string; value?: string | number | { value: string | number; currency?: string } }
    | string
    | number
    | Amount
    | { value: string | number; currency?: string }
    | null
    | undefined
  totalLiquidity?:
    | string
    | number
    | Amount
    | { value: string | number; currency?: string }
    | null
    | undefined
  reserveUSD?:
    | string
    | number
    | Amount
    | { value: string | number; currency?: string }
    | null
    | undefined
  feesUSD?: string | number | null | undefined
  token0Price?: string | number | null | undefined
  token1Price?: string | number | null | undefined
  liquidity?: string | number | null | undefined
  sqrtPrice?: string | number | null | undefined
  tick?: string | number | null | undefined // ✅ Accept string | number to match LocalPoolDataSource.tick type
  createdAtTimestamp?: number | string | null | undefined
  feeTier?: string | number | null | undefined
  txCount?: number | string | null | undefined
  token0?: LocalTokenDataSource | null | undefined
  token1?: LocalTokenDataSource | null | undefined
  totalValueLockedToken0?: string | number | null | undefined
  totalValueLockedToken1?: string | number | null | undefined
  totalValueLockedETH?: string | number | Amount | null | undefined
  reserve0?: string | number | null | undefined
  reserve1?: string | number | null | undefined
  totalSupply?: string | number | null | undefined
}

export function cleanPoolData(pool: PoolDataInput, chain: Chain): CleanedPoolData | null {
  if (!pool || typeof pool !== 'object') {
    return null
  }

  try {
    // Determine protocol version for address/poolId validation
    const protocolVersion = pool.protocolVersion as 'V2' | 'V3' | 'V4' | undefined
    const isV4 =
      protocolVersion === 'V4' ||
      (typeof protocolVersion === 'string' && protocolVersion.toUpperCase() === 'V4')

    // V4 pools use poolId (64-char hash) instead of address (42-char)
    if (isV4) {
      // For V4 pools, prioritize poolId over address
      let poolId: string | null = null

      // Priority 1: Use pool.poolId if valid (V4 specific)
      if ('poolId' in pool && pool.poolId) {
        poolId = AddressValidator.sanitizePool(pool.poolId, 'V4')
      }

      // Priority 2: Use pool.id if it's a valid V4 poolId (64 chars)
      if (!poolId && pool.id) {
        const sanitized = AddressValidator.sanitizePool(pool.id, 'V4')
        if (sanitized) {
          poolId = sanitized
        }
      }

      // Priority 3: Use pool.address if it's a valid V4 poolId (64 chars)
      if (!poolId && pool.address) {
        const sanitized = AddressValidator.sanitizePool(pool.address, 'V4')
        if (sanitized) {
          poolId = sanitized
        }
      }

      // If still no valid poolId, log warning and return null
      if (!poolId) {
        getLogger().warn('V4 Pool data missing required poolId field', {
          pool: {
            id: pool.id,
            address: pool.address,
            poolId: 'poolId' in pool ? pool.poolId : undefined,
            chain: pool.chain,
            chainId: pool.chainId,
            protocolVersion: pool.protocolVersion,
          },
          chain,
        })
        return null
      }

      // Get chainId from chain (required field)
      const chainId = getChainId(chain)
      const chainIdNumber = chainId !== null ? Number(chainId) : 1 // Default to 1 (Ethereum) if chainId is null

      const cleaned: CleanedPoolData = {
        id: poolId, // V4 pools use poolId as id
        chain,
        address: poolId, // V4 pools may use poolId as address for compatibility, but schema uses poolId
        chainId: chainIdNumber,
        protocolVersion: 'V4',
        poolId, // Required for V4 pools
        createdAtTimestamp: cleanTimestamp(pool.createdAtTimestamp),
        feeTier: cleanFeeTier(pool.feeTier),
        txCount: cleanInteger(pool.txCount, 0),
      }

      // Token data - preserve symbol, name, decimals
      if (pool.token0) {
        const token0Ref: TokenReferenceDataSource = {
          id:
            (pool.token0 as LocalTokenDataSource).id ||
            (pool.token0 as LocalTokenDataSource).address ||
            '',
          address: (pool.token0 as LocalTokenDataSource).address || '',
          chain: tokenReferenceChain(
            (pool.token0 as LocalTokenDataSource).chain,
            (pool.token0 as LocalTokenDataSource).chainId,
            chain,
          ),
          symbol:
            (pool.token0 as LocalTokenDataSource).symbol ??
            (pool.token0 as { symbol?: string }).symbol ??
            undefined,
          name:
            (pool.token0 as LocalTokenDataSource).name ??
            (pool.token0 as { name?: string }).name ??
            undefined,
          decimals:
            (pool.token0 as LocalTokenDataSource).decimals ??
            (pool.token0 as { decimals?: number }).decimals ??
            undefined,
          __typename: GraphQLTypename.Token,
        }
        cleaned.token0 = cleanTokenData(pool.token0 as LocalTokenDataSource, chain, token0Ref)
      }
      if (pool.token1) {
        const token1Ref: TokenReferenceDataSource = {
          id:
            (pool.token1 as LocalTokenDataSource).id ||
            (pool.token1 as LocalTokenDataSource).address ||
            '',
          address: (pool.token1 as LocalTokenDataSource).address || '',
          chain: tokenReferenceChain(
            (pool.token1 as LocalTokenDataSource).chain,
            (pool.token1 as LocalTokenDataSource).chainId,
            chain,
          ),
          symbol:
            (pool.token1 as LocalTokenDataSource).symbol ??
            (pool.token1 as { symbol?: string }).symbol ??
            undefined,
          name:
            (pool.token1 as LocalTokenDataSource).name ??
            (pool.token1 as { name?: string }).name ??
            undefined,
          decimals:
            (pool.token1 as LocalTokenDataSource).decimals ??
            (pool.token1 as { decimals?: number }).decimals ??
            undefined,
          __typename: GraphQLTypename.Token,
        }
        cleaned.token1 = cleanTokenData(pool.token1 as LocalTokenDataSource, chain, token1Ref)
      }

      // Token supplies (for compatibility with LocalPoolDataSource)
      if ('token0Supply' in pool && pool.token0Supply !== undefined) {
        cleaned.token0Supply = cleanNumericString(pool.token0Supply)
      }
      if ('token1Supply' in pool && pool.token1Supply !== undefined) {
        cleaned.token1Supply = cleanNumericString(pool.token1Supply)
      }

      // Liquidity data
      if (pool.totalValueLockedToken0) {
        cleaned.totalValueLockedToken0 = cleanNumericString(pool.totalValueLockedToken0)
      }
      if (pool.totalValueLockedToken1) {
        cleaned.totalValueLockedToken1 = cleanNumericString(pool.totalValueLockedToken1)
      }
      if (pool.totalValueLockedUSD) {
        // Handle both string format (from subgraph) and object format (from localPools.json)
        if (
          typeof pool.totalValueLockedUSD === 'object' &&
          pool.totalValueLockedUSD !== null &&
          'value' in pool.totalValueLockedUSD &&
          pool.totalValueLockedUSD.value !== undefined
        ) {
          // Object format: { value: number, currency: string }
          cleaned.totalValueLockedUSD = cleanNumericString(pool.totalValueLockedUSD.value)
        } else {
          // String format: "123.45" or Amount type
          cleaned.totalValueLockedUSD = cleanNumericString(pool.totalValueLockedUSD)
        }
      }
      // Also check totalLiquidity field (from localPools.json)
      if (!cleaned.totalValueLockedUSD && pool.totalLiquidity) {
        cleaned.totalValueLockedUSD = cleanNumericString(pool.totalLiquidity)
      }
      if (pool.totalValueLockedETH) {
        cleaned.totalValueLockedETH = cleanNumericString(pool.totalValueLockedETH)
      }

      // V2-specific fields (reserveUSD, reserve0, reserve1)
      if (pool.reserveUSD) {
        // Handle both string format (from subgraph) and object format (from localPools.json)
        if (
          typeof pool.reserveUSD === 'object' &&
          pool.reserveUSD !== null &&
          'value' in pool.reserveUSD &&
          pool.reserveUSD.value !== undefined
        ) {
          // Object format: { value: number, currency: string }
          cleaned.reserveUSD = cleanNumericString(pool.reserveUSD.value)
        } else {
          // String format: "123.45" or Amount type
          cleaned.reserveUSD = cleanNumericString(pool.reserveUSD)
        }
      }
      // Also check totalLiquidity field for V2 pairs (from localPools.json)
      if (!cleaned.reserveUSD && pool.totalLiquidity) {
        cleaned.reserveUSD = cleanNumericString(pool.totalLiquidity)
      }
      if (pool.reserve0) {
        cleaned.reserve0 = cleanNumericString(pool.reserve0)
      }
      if (pool.reserve1) {
        cleaned.reserve1 = cleanNumericString(pool.reserve1)
      }
      if (pool.totalSupply) {
        cleaned.totalSupply = cleanNumericString(pool.totalSupply)
      }

      // Volume and fees
      if (pool.volumeUSD) {
        // Handle both string format (from subgraph) and object format (from localPools.json)
        if (
          typeof pool.volumeUSD === 'object' &&
          pool.volumeUSD !== null &&
          'value' in pool.volumeUSD &&
          pool.volumeUSD.value !== undefined
        ) {
          // Object format: { value: number, currency: string }
          cleaned.volumeUSD = cleanNumericString(pool.volumeUSD.value)
        } else {
          // String format: "123.45" or Amount type
          cleaned.volumeUSD = cleanNumericString(pool.volumeUSD)
        }
      }
      if (pool.feesUSD) {
        cleaned.feesUSD = cleanNumericString(pool.feesUSD)
      }

      // Price data
      if (pool.token0Price) {
        cleaned.token0Price = cleanNumericString(pool.token0Price)
      }
      if (pool.token1Price) {
        cleaned.token1Price = cleanNumericString(pool.token1Price)
      }

      // V3-specific fields
      if (pool.liquidity) {
        cleaned.liquidity = cleanNumericString(pool.liquidity)
      }
      if (pool.sqrtPrice) {
        cleaned.sqrtPrice = cleanNumericString(pool.sqrtPrice)
      }
      if (pool.tick !== null && pool.tick !== undefined) {
        cleaned.tick = cleanInteger(pool.tick, 0)
      }

      // Validate required fields for V4 pools
      if (!cleaned.id || !cleaned.poolId) {
        getLogger().warn('V4 Pool data missing required poolId field', { pool, chain, cleaned })
        return null
      }

      return cleaned
    } else {
      // V2/V3 pools use address (42-char) instead of poolId
      // Try to get valid address from multiple sources
      let poolAddress: string | null = null

      // Priority 1: Use pool.address if valid
      if (pool.address) {
        poolAddress =
          AddressValidator.sanitizePool(pool.address, protocolVersion) ||
          AddressValidator.sanitize(pool.address) ||
          fixTruncatedAddress(pool.address)
      }

      // Priority 2: Use pool.id if valid
      if (!poolAddress && pool.id) {
        poolAddress =
          AddressValidator.sanitizePool(pool.id, protocolVersion) ||
          AddressValidator.sanitize(pool.id) ||
          fixTruncatedAddress(pool.id)
      }

      // Priority 3: Try to extract from related fields (volumeUSD.id, totalValueLockedUSD.id)
      // Note: This only works for V2/V3 pools with 42-char addresses
      if (!poolAddress) {
        poolAddress = extractAddressFromPool(pool)
      }

      // Priority 4: Try to fix truncated pool.id
      if (!poolAddress && pool.id) {
        const fixed = fixTruncatedAddress(pool.id)
        if (fixed && /^0x[a-f0-9]{40}$/.test(fixed)) {
          poolAddress = fixed
        }
      }

      // Priority 5: V2/V3 poolId→address 映射（数据源中仅有 64 字符 id 时，从映射解析 42 字符 address）
      if (!poolAddress) {
        const raw64 = pool.id || pool.address
        if (raw64 && typeof raw64 === 'string' && is64CharPoolId(raw64)) {
          const chainIdNum = getChainId(chain)
          const mapped = getAddressFromPoolIdMapping(chainIdNum, raw64)
          if (mapped) {
            poolAddress = mapped
          }
        }
      }

      // If still no valid address, log warning and return null
      if (!poolAddress) {
        getLogger().warn('Pool data missing required address field', {
          pool: {
            id: pool.id,
            address: pool.address,
            chain: pool.chain,
            chainId: pool.chainId,
            protocolVersion: pool.protocolVersion,
          },
          chain,
        })
        return null
      }

      // Get chainId from chain (required field)
      const chainId = getChainId(chain)
      const chainIdNumber = chainId !== null ? Number(chainId) : 1 // Default to 1 (Ethereum) if chainId is null

      const cleaned: CleanedPoolData = {
        id: poolAddress,
        chain,
        address: poolAddress,
        chainId: chainIdNumber,
        protocolVersion: protocolVersion || 'V3', // Default to V3 if not specified
        createdAtTimestamp: cleanTimestamp(pool.createdAtTimestamp),
        feeTier: cleanFeeTier(pool.feeTier),
        txCount: cleanInteger(pool.txCount, 0),
      }

      // Token data - preserve symbol, name, decimals
      if (pool.token0) {
        const token0Ref: TokenReferenceDataSource = {
          id:
            (pool.token0 as LocalTokenDataSource).id ||
            (pool.token0 as LocalTokenDataSource).address ||
            '',
          address: (pool.token0 as LocalTokenDataSource).address || '',
          chain: tokenReferenceChain(
            (pool.token0 as LocalTokenDataSource).chain,
            (pool.token0 as LocalTokenDataSource).chainId,
            chain,
          ),
          symbol:
            (pool.token0 as LocalTokenDataSource).symbol ??
            (pool.token0 as { symbol?: string }).symbol ??
            undefined,
          name:
            (pool.token0 as LocalTokenDataSource).name ??
            (pool.token0 as { name?: string }).name ??
            undefined,
          decimals:
            (pool.token0 as LocalTokenDataSource).decimals ??
            (pool.token0 as { decimals?: number }).decimals ??
            undefined,
          __typename: GraphQLTypename.Token,
        }
        cleaned.token0 = cleanTokenData(pool.token0 as LocalTokenDataSource, chain, token0Ref)
      }
      if (pool.token1) {
        const token1Ref: TokenReferenceDataSource = {
          id:
            (pool.token1 as LocalTokenDataSource).id ||
            (pool.token1 as LocalTokenDataSource).address ||
            '',
          address: (pool.token1 as LocalTokenDataSource).address || '',
          chain: tokenReferenceChain(
            (pool.token1 as LocalTokenDataSource).chain,
            (pool.token1 as LocalTokenDataSource).chainId,
            chain,
          ),
          symbol:
            (pool.token1 as LocalTokenDataSource).symbol ??
            (pool.token1 as { symbol?: string }).symbol ??
            undefined,
          name:
            (pool.token1 as LocalTokenDataSource).name ??
            (pool.token1 as { name?: string }).name ??
            undefined,
          decimals:
            (pool.token1 as LocalTokenDataSource).decimals ??
            (pool.token1 as { decimals?: number }).decimals ??
            undefined,
          __typename: GraphQLTypename.Token,
        }
        cleaned.token1 = cleanTokenData(pool.token1 as LocalTokenDataSource, chain, token1Ref)
      }

      // Token supplies (for compatibility with LocalPoolDataSource)
      if ('token0Supply' in pool && pool.token0Supply !== undefined) {
        cleaned.token0Supply = cleanNumericString(pool.token0Supply)
      }
      if ('token1Supply' in pool && pool.token1Supply !== undefined) {
        cleaned.token1Supply = cleanNumericString(pool.token1Supply)
      }

      // Liquidity data
      if (pool.totalValueLockedToken0) {
        cleaned.totalValueLockedToken0 = cleanNumericString(pool.totalValueLockedToken0)
      }
      if (pool.totalValueLockedToken1) {
        cleaned.totalValueLockedToken1 = cleanNumericString(pool.totalValueLockedToken1)
      }
      if (pool.totalValueLockedUSD) {
        // Handle both string format (from subgraph) and object format (from localPools.json)
        if (
          typeof pool.totalValueLockedUSD === 'object' &&
          pool.totalValueLockedUSD !== null &&
          'value' in pool.totalValueLockedUSD &&
          pool.totalValueLockedUSD.value !== undefined
        ) {
          // Object format: { value: number, currency: string }
          cleaned.totalValueLockedUSD = cleanNumericString(pool.totalValueLockedUSD.value)
        } else {
          // String format: "123.45" or Amount type
          cleaned.totalValueLockedUSD = cleanNumericString(pool.totalValueLockedUSD)
        }
      }
      // Also check totalLiquidity field (from localPools.json)
      if (!cleaned.totalValueLockedUSD && pool.totalLiquidity) {
        cleaned.totalValueLockedUSD = cleanNumericString(pool.totalLiquidity)
      }
      if (pool.totalValueLockedETH) {
        cleaned.totalValueLockedETH = cleanNumericString(pool.totalValueLockedETH)
      }

      // V2-specific fields (reserveUSD, reserve0, reserve1)
      if (pool.reserveUSD) {
        // Handle both string format (from subgraph) and object format (from localPools.json)
        if (
          typeof pool.reserveUSD === 'object' &&
          pool.reserveUSD !== null &&
          'value' in pool.reserveUSD &&
          pool.reserveUSD.value !== undefined
        ) {
          // Object format: { value: number, currency: string }
          cleaned.reserveUSD = cleanNumericString(pool.reserveUSD.value)
        } else {
          // String format: "123.45" or Amount type
          cleaned.reserveUSD = cleanNumericString(pool.reserveUSD)
        }
      }
      // Also check totalLiquidity field for V2 pairs (from localPools.json)
      if (!cleaned.reserveUSD && pool.totalLiquidity) {
        cleaned.reserveUSD = cleanNumericString(pool.totalLiquidity)
      }
      if (pool.reserve0) {
        cleaned.reserve0 = cleanNumericString(pool.reserve0)
      }
      if (pool.reserve1) {
        cleaned.reserve1 = cleanNumericString(pool.reserve1)
      }
      if (pool.totalSupply) {
        cleaned.totalSupply = cleanNumericString(pool.totalSupply)
      }

      // Volume and fees
      if (pool.volumeUSD) {
        // Handle both string format (from subgraph) and object format (from localPools.json)
        if (
          typeof pool.volumeUSD === 'object' &&
          pool.volumeUSD !== null &&
          'value' in pool.volumeUSD &&
          pool.volumeUSD.value !== undefined
        ) {
          // Object format: { value: number, currency: string }
          cleaned.volumeUSD = cleanNumericString(pool.volumeUSD.value)
        } else {
          // String format: "123.45" or Amount type
          cleaned.volumeUSD = cleanNumericString(pool.volumeUSD)
        }
      }
      if (pool.feesUSD) {
        cleaned.feesUSD = cleanNumericString(pool.feesUSD)
      }

      // Price data
      if (pool.token0Price) {
        cleaned.token0Price = cleanNumericString(pool.token0Price)
      }
      if (pool.token1Price) {
        cleaned.token1Price = cleanNumericString(pool.token1Price)
      }

      // V3-specific fields
      if (pool.liquidity) {
        cleaned.liquidity = cleanNumericString(pool.liquidity)
      }
      if (pool.sqrtPrice) {
        cleaned.sqrtPrice = cleanNumericString(pool.sqrtPrice)
      }
      if (pool.tick !== null && pool.tick !== undefined) {
        cleaned.tick = cleanInteger(pool.tick, 0)
      }

      // Validate required fields for V2/V3 pools
      if (!cleaned.id || !cleaned.address) {
        getLogger().warn('Pool data missing required address field', { pool, chain, cleaned })
        return null
      }

      return cleaned
    }
  } catch (error) {
    getLogger().error('Error cleaning pool data:', { error, pool, chain })
    return null
  }
}

/**
 * Cleaned transaction data structure
 *
 * ✅ 完全基于 GraphQL schema 的 PoolTransaction 类型
 *
 * 对应 GraphQL schema:
 * ```graphql
 * type PoolTransaction {
 *   id: ID!
 *   chain: Chain!
 *   protocolVersion: ProtocolVersion!
 *   type: PoolTransactionType!
 *   hash: String!
 *   timestamp: Int!
 *   usdValue: Amount!
 *   account: String!
 *   token0: Token!
 *   token0Quantity: String!
 *   token1: Token!
 *   token1Quantity: String!
 * }
 * ```
 *
 * 注意：这是类型别名，实际返回的是 ResolversParentTypes['PoolTransaction']
 * 所有字段都是必需的（non-nullable），与 schema 完全匹配
 */
export type CleanedTransactionData = ResolversParentTypes['PoolTransaction']

/**
 * Input transaction data type (can be from subgraph or local data source)
 */
export type TransactionDataInput = Partial<LocalTransactionDataSource> & {
  id?: string | null | undefined
  hash?: string | null | undefined
  account?: string | null | undefined
  from?: string | null | undefined
  origin?: string | null | undefined
  sender?: string | null | undefined
  protocolVersion?: 'V2' | 'V3' | 'V4' | string | null | undefined
  version?: 'V2' | 'V3' | 'V4' | string | null | undefined
  type?:
    | 'SWAP'
    | 'ADD'
    | 'REMOVE'
    | 'MINT'
    | 'BURN'
    | 'SEND'
    | 'TRANSFER'
    | string
    | null
    | undefined
  timestamp?: number | string | null | undefined
  transaction?:
    | {
        id?: string | null | undefined
        timestamp?: number | string | null | undefined
      }
    | null
    | undefined
  usdValue?:
    | {
        value?: string | number | null | undefined
        currency?: string | null | undefined
      }
    | null
    | undefined
  amountUSD?: string | number | null | undefined
  amountInUSD?:
    | {
        value?: string | number | null | undefined
      }
    | null
    | undefined
  amountOutUSD?:
    | {
        value?: string | number | null | undefined
      }
    | null
    | undefined
  token0?: LocalTokenDataSource | LocalTransactionDataSource['token0'] | null | undefined
  token1?: LocalTokenDataSource | LocalTransactionDataSource['token1'] | null | undefined
  tokenIn?: LocalTokenDataSource | LocalTransactionDataSource['tokenIn'] | null | undefined
  tokenOut?: LocalTokenDataSource | LocalTransactionDataSource['tokenOut'] | null | undefined
  pool?:
    | {
        token0?: LocalTokenDataSource | LocalTransactionDataSource['token0'] | null | undefined
        token1?: LocalTokenDataSource | LocalTransactionDataSource['token1'] | null | undefined
      }
    | null
    | undefined
  token0Quantity?: string | number | null | undefined
  token1Quantity?: string | number | null | undefined
  amount0?: string | number | null | undefined
  amount1?: string | number | null | undefined
  amountIn?: string | number | null | undefined
  amountOut?: string | number | null | undefined
}

/**
 * Clean transaction data
 */
export function cleanTransactionData(
  transaction: TransactionDataInput,
  chain: Chain,
): CleanedTransactionData | null {
  if (!transaction || typeof transaction !== 'object') {
    return null
  }

  try {
    // Determine protocol version from transaction data
    let protocolVersion: ProtocolVersion = ProtocolVersionEnum.V3
    if (transaction.protocolVersion) {
      const version = String(transaction.protocolVersion).toUpperCase()
      if (version === 'V2' || version === ProtocolVersionEnum.V2) {
        protocolVersion = ProtocolVersionEnum.V2
      } else if (version === 'V3' || version === ProtocolVersionEnum.V3) {
        protocolVersion = ProtocolVersionEnum.V3
      } else if (version === 'V4' || version === ProtocolVersionEnum.V4) {
        protocolVersion = ProtocolVersionEnum.V4
      }
    } else if (transaction.version) {
      const version = String(transaction.version).toUpperCase()
      if (version === 'V2' || version === ProtocolVersionEnum.V2) {
        protocolVersion = ProtocolVersionEnum.V2
      } else if (version === 'V3' || version === ProtocolVersionEnum.V3) {
        protocolVersion = ProtocolVersionEnum.V3
      } else if (version === 'V4' || version === ProtocolVersionEnum.V4) {
        protocolVersion = ProtocolVersionEnum.V4
      }
    }

    // Validate and normalize transaction type
    // PoolTransactionType enum only supports: 'SWAP' | 'ADD' | 'REMOVE' (per frontend schema.graphql)
    // Filter out non-pool transactions (SEND, TRANSFER, etc.) that don't have pool data
    let transactionType: PoolTransactionType | null = null as PoolTransactionType | null
    const rawType = (transaction.type || '').toUpperCase()

    // Check if this is a pool transaction (has token0/token1 or tokenIn/tokenOut)
    const hasPoolData = !!(
      transaction.token0 ||
      transaction.token1 ||
      transaction.tokenIn ||
      transaction.tokenOut
    )

    // Only process transactions that have pool-related data
    if (!hasPoolData) {
      // Not a pool transaction, filter it out
      getLogger().debug('Filtering out non-pool transaction (no pool data)', {
        type: rawType,
        id: transaction.id,
      })
      return null
    }

    // Helper function to determine transaction type from quantity signs
    // In Uniswap pools:
    // - SWAP: one quantity positive, one negative (token in/out)
    // - ADD: both quantities positive (adding liquidity)
    // - REMOVE: both quantities negative (removing liquidity)
    const inferTypeFromQuantities = (): PoolTransactionType | null => {
      // Get quantities from various possible field names
      const qty0Str = String(
        transaction.token0Quantity || transaction.amount0 || transaction.amountIn || '0',
      )
      const qty1Str = String(
        transaction.token1Quantity || transaction.amount1 || transaction.amountOut || '0',
      )

      const qty0 = parseFloat(qty0Str)
      const qty1 = parseFloat(qty1Str)

      // Check if quantities are valid numbers
      if (isNaN(qty0) || isNaN(qty1)) {
        return null // Cannot determine if quantities are invalid
      }

      // Determine signs
      const qty0Positive = qty0 > 0
      const qty0Negative = qty0 < 0
      const qty1Positive = qty1 > 0
      const qty1Negative = qty1 < 0
      const qty0Zero = qty0 === 0
      const qty1Zero = qty1 === 0

      // SWAP: one positive, one negative (one token in, one token out)
      // This is the most common case and must be explicitly detected
      if ((qty0Positive && qty1Negative) || (qty0Negative && qty1Positive)) {
        return PoolTransactionType.Swap
      }

      // ADD: both positive (both tokens added to pool)
      // Must have at least one positive quantity
      if (qty0Positive && qty1Positive) {
        return PoolTransactionType.Add
      }

      // REMOVE: both negative (both tokens removed from pool)
      // Must have at least one negative quantity
      if (qty0Negative && qty1Negative) {
        return PoolTransactionType.Remove
      }

      // Edge cases: one or both are zero
      // If one is zero and one is positive, it's a partial ADD (adding liquidity with one token)
      if ((qty0Zero && qty1Positive) || (qty0Positive && qty1Zero)) {
        return PoolTransactionType.Add // Partial liquidity addition
      }

      // If one is zero and one is negative, it's a partial REMOVE (removing liquidity with one token)
      if ((qty0Zero && qty1Negative) || (qty0Negative && qty1Zero)) {
        return PoolTransactionType.Remove // Partial liquidity removal
      }

      // Both zero - cannot determine type (invalid transaction data)
      if (qty0Zero && qty1Zero) {
        return null
      }

      // Fallback: cannot determine (should not happen with valid data)
      return null
    }

    // Map transaction types to valid PoolTransactionType enum values
    // Priority: declared type > inferred from quantities > filter out if cannot determine
    if (rawType === 'SWAP' || rawType === PoolTransactionType.Swap) {
      transactionType = PoolTransactionType.Swap
      // Verify with quantity signs for consistency (log mismatch but don't override)
      const inferredType = inferTypeFromQuantities()
      if (inferredType && inferredType !== transactionType) {
        getLogger().debug('Transaction type mismatch with quantity signs', {
          declaredType: transactionType,
          inferredType,
          id: transaction.id,
          token0Quantity: transaction.token0Quantity || transaction.amount0 || transaction.amountIn,
          token1Quantity:
            transaction.token1Quantity || transaction.amount1 || transaction.amountOut,
        })
      }
    } else if (rawType === 'ADD' || rawType === PoolTransactionType.Add) {
      transactionType = PoolTransactionType.Add
      // Verify with quantity signs for consistency (log mismatch but don't override)
      const inferredType = inferTypeFromQuantities()
      if (inferredType && inferredType !== transactionType) {
        getLogger().debug('Transaction type mismatch with quantity signs', {
          declaredType: transactionType,
          inferredType,
          id: transaction.id,
          token0Quantity: transaction.token0Quantity || transaction.amount0 || transaction.amountIn,
          token1Quantity:
            transaction.token1Quantity || transaction.amount1 || transaction.amountOut,
        })
      }
    } else if (rawType === 'REMOVE' || rawType === PoolTransactionType.Remove) {
      transactionType = PoolTransactionType.Remove
      // Verify with quantity signs for consistency (log mismatch but don't override)
      const inferredType = inferTypeFromQuantities()
      if (inferredType && inferredType !== transactionType) {
        getLogger().debug('Transaction type mismatch with quantity signs', {
          declaredType: transactionType,
          inferredType,
          id: transaction.id,
          token0Quantity: transaction.token0Quantity || transaction.amount0 || transaction.amountIn,
          token1Quantity:
            transaction.token1Quantity || transaction.amount1 || transaction.amountOut,
        })
      }
    } else if (rawType === 'MINT') {
      // MINT in pool context is always ADD liquidity
      transactionType = PoolTransactionType.Add
      getLogger().debug('Mapping MINT to ADD for pool transaction', { id: transaction.id })
    } else if (rawType === 'BURN') {
      // BURN in pool context is always REMOVE liquidity
      transactionType = PoolTransactionType.Remove
      getLogger().debug('Mapping BURN to REMOVE for pool transaction', { id: transaction.id })
    } else if (rawType === 'SEND' || rawType === 'TRANSFER') {
      // SEND/TRANSFER with pool data - must infer from quantity signs
      // Cannot default to SWAP without verification
      const inferredType = inferTypeFromQuantities()
      if (inferredType) {
        transactionType = inferredType
        getLogger().debug('Mapping SEND/TRANSFER to inferred type based on quantity signs', {
          originalType: rawType,
          inferredType,
          id: transaction.id,
        })
      } else {
        // Cannot determine type from quantities - filter out invalid transaction
        getLogger().warn(
          'Cannot determine transaction type for SEND/TRANSFER (invalid quantities)',
          {
            id: transaction.id,
            token0Quantity:
              transaction.token0Quantity || transaction.amount0 || transaction.amountIn,
            token1Quantity:
              transaction.token1Quantity || transaction.amount1 || transaction.amountOut,
          },
        )
        return null
      }
    } else if (rawType === '') {
      // No type specified - must infer from quantity signs
      const inferredType = inferTypeFromQuantities()
      if (inferredType) {
        transactionType = inferredType
        getLogger().debug('Inferred transaction type from quantity signs', {
          inferredType,
          id: transaction.id,
        })
      } else {
        // Cannot determine type from quantities - filter out invalid transaction
        getLogger().warn(
          'Cannot determine transaction type (no type specified and invalid quantities)',
          {
            id: transaction.id,
            token0Quantity:
              transaction.token0Quantity || transaction.amount0 || transaction.amountIn,
            token1Quantity:
              transaction.token1Quantity || transaction.amount1 || transaction.amountOut,
          },
        )
        return null
      }
    } else {
      // Unknown type with pool data - try to infer from quantity signs
      const inferredType = inferTypeFromQuantities()
      if (inferredType) {
        transactionType = inferredType
        getLogger().debug('Mapping unknown type to inferred type based on quantity signs', {
          originalType: rawType,
          inferredType,
          id: transaction.id,
        })
      } else {
        // Cannot determine type from quantities - filter out invalid transaction
        getLogger().warn(
          'Cannot determine transaction type for unknown type (invalid quantities)',
          {
            originalType: rawType,
            id: transaction.id,
            token0Quantity:
              transaction.token0Quantity || transaction.amount0 || transaction.amountIn,
            token1Quantity:
              transaction.token1Quantity || transaction.amount1 || transaction.amountOut,
          },
        )
        return null
      }
    }

    // Final validation: transactionType must be one of the valid enum values
    // This ensures we never return a transaction with an invalid type
    if (
      transactionType !== PoolTransactionType.Swap &&
      transactionType !== PoolTransactionType.Add &&
      transactionType !== PoolTransactionType.Remove
    ) {
      getLogger().warn('Transaction type validation failed - invalid type', {
        id: transaction.id,
        transactionType,
        rawType,
      })
      return null
    }

    // ✅ 构建符合 GraphQL schema 的 PoolTransaction 对象
    // Note: transactionType is validated above and will not be null at this point
    const cleanedTimestamp = cleanTimestamp(
      transaction.timestamp || transaction.transaction?.timestamp,
    )
    if (cleanedTimestamp === null) {
      getLogger().warn('Transaction data missing required timestamp field', { transaction, chain })
      return null
    }

    const cleaned: Partial<ResolversParentTypes['PoolTransaction']> = {
      id: transaction.id || '',
      chain,
      protocolVersion,
      type: transactionType as PoolTransactionType, // Validated above, guaranteed to be non-null
      hash: transaction.hash || transaction.transaction?.id || transaction.id || '',
      timestamp: cleanedTimestamp,
      // Account field: support multiple field names (account, from, origin, sender)
      account:
        cleanString(
          transaction.account || transaction.from || transaction.origin || transaction.sender || '',
        ) || '',
    }

    // USD value - support multiple formats
    let usdValue = 0
    if (transaction.usdValue?.value !== undefined) {
      usdValue = parseFloat(transaction.usdValue.value.toString())
    } else if (transaction.amountUSD !== undefined) {
      usdValue = parseFloat(transaction.amountUSD.toString())
    } else if (transaction.amountInUSD?.value !== undefined) {
      // For local data format: use amountInUSD or amountOutUSD (prefer the larger one)
      const amountIn = parseFloat(transaction.amountInUSD.value.toString() || '0')
      const amountOut = transaction.amountOutUSD?.value
        ? parseFloat(transaction.amountOutUSD.value.toString() || '0')
        : 0
      usdValue = Math.max(amountIn, amountOut)
    } else if (transaction.amountOutUSD?.value !== undefined) {
      usdValue = parseFloat(transaction.amountOutUSD.value.toString() || '0')
    }

    const finalUsdValue = isNaN(usdValue) ? 0 : Math.max(0, usdValue)
    cleaned.usdValue = {
      id: `amount-${finalUsdValue}-${CurrencyEnum.Usd}`,
      value: finalUsdValue,
      currency: CurrencyEnum.Usd,
      __typename: GraphQLTypename.Amount,
    }

    // Token data - support both token0/token1 (subgraph format) and tokenIn/tokenOut (local data format)
    // Priority: token0/token1 > tokenIn/tokenOut > pool.token0/token1
    const token0Data = transaction.token0 || transaction.tokenIn || transaction.pool?.token0
    const token1Data = transaction.token1 || transaction.tokenOut || transaction.pool?.token1

    // Convert token data to TokenReference format for cleanTokenData
    const token0Ref: TokenReferenceDataSource | null = token0Data
      ? {
          id:
            (token0Data as LocalTokenDataSource).id ||
            (token0Data as LocalTokenDataSource).address ||
            '',
          address: (token0Data as LocalTokenDataSource).address || '',
          chain: tokenReferenceChain(
            (token0Data as LocalTokenDataSource).chain,
            (token0Data as LocalTokenDataSource).chainId,
            chain,
          ),
        }
      : null

    const token1Ref: TokenReferenceDataSource | null = token1Data
      ? {
          id:
            (token1Data as LocalTokenDataSource).id ||
            (token1Data as LocalTokenDataSource).address ||
            '',
          address: (token1Data as LocalTokenDataSource).address || '',
          chain: tokenReferenceChain(
            (token1Data as LocalTokenDataSource).chain,
            (token1Data as LocalTokenDataSource).chainId,
            chain,
          ),
        }
      : null

    const cleanedToken0 = token0Ref
      ? cleanTokenData(token0Data as LocalTokenDataSource, chain, token0Ref)
      : null
    const cleanedToken1 = token1Ref
      ? cleanTokenData(token1Data as LocalTokenDataSource, chain, token1Ref)
      : null

    // Assign tokens (will be validated below for non-null)
    // GraphQL schema requires Token (non-nullable), so we use undefined instead of null
    cleaned.token0 = cleanedToken0 ? (cleanedToken0 as ResolversParentTypes['Token']) : undefined
    cleaned.token1 = cleanedToken1 ? (cleanedToken1 as ResolversParentTypes['Token']) : undefined

    // Token quantities - support multiple formats
    // Priority: token0Quantity/token1Quantity > amount0/amount1 > amountIn/amountOut
    cleaned.token0Quantity =
      cleanNumericString(
        transaction.token0Quantity || transaction.amount0 || transaction.amountIn || '0',
      ) ?? '0'

    cleaned.token1Quantity =
      cleanNumericString(
        transaction.token1Quantity || transaction.amount1 || transaction.amountOut || '0',
      ) ?? '0'

    // Validate required fields - token0 and token1 are required (non-nullable in GraphQL schema)
    if (
      !cleaned.id ||
      !cleaned.hash ||
      cleaned.timestamp === null ||
      !cleaned.token0 ||
      !cleaned.token1 ||
      !cleaned.usdValue ||
      !cleaned.token0Quantity ||
      !cleaned.token1Quantity
    ) {
      getLogger().warn('Transaction data missing required fields', {
        transaction,
        chain,
        missingFields: {
          id: !cleaned.id,
          hash: !cleaned.hash,
          timestamp: cleaned.timestamp === null,
          token0: !cleaned.token0,
          token1: !cleaned.token1,
          usdValue: !cleaned.usdValue,
          token0Quantity: !cleaned.token0Quantity,
          token1Quantity: !cleaned.token1Quantity,
        },
      })
      return null
    }

    // Ensure all required fields are present and return as CleanedTransactionData
    // ✅ Type matches GraphQL schema: PoolTransaction
    // Schema fields: id: ID!, chain: Chain!, protocolVersion: ProtocolVersion!, type: PoolTransactionType!,
    //                hash: String!, timestamp: Int!, usdValue: Amount!, account: String!,
    //                token0: Token!, token1: Token!, token0Quantity: String!, token1Quantity: String!
    // Type assertions are safe here because we validated above that all fields are present
    const result: CleanedTransactionData = {
      id: cleaned.id!,
      chain: cleaned.chain!,
      protocolVersion: cleaned.protocolVersion!,
      type: cleaned.type!,
      hash: cleaned.hash!,
      timestamp: cleaned.timestamp!,
      account: cleaned.account!,
      usdValue: cleaned.usdValue!,
      token0: cleaned.token0!,
      token1: cleaned.token1!,
      token0Quantity: cleaned.token0Quantity!,
      token1Quantity: cleaned.token1Quantity!,
    }
    return result
  } catch (error) {
    getLogger().error('Error cleaning transaction data:', { error, transaction, chain })
    return null
  }
}

/**
 * Clean string value (remove null, undefined, trim, limit length)
 */
export function cleanString(value: Maybe<string>, maxLength = 1000): Nullable<string> {
  if (value === null || value === undefined) {
    return null
  }

  if (typeof value !== 'string') {
    return String(value).trim() || null
  }

  const cleaned = value.trim()
  if (cleaned.length === 0) {
    return null
  }

  if (cleaned.length > maxLength) {
    getLogger().warn(`String value truncated from ${cleaned.length} to ${maxLength} characters`)
    return cleaned.substring(0, maxLength)
  }

  return cleaned
}

/**
 * Extract numeric value from Amount type or primitive
 */
function extractNumericValue(
  value:
    | string
    | number
    | bigint
    | Amount
    | { value?: string | number; currency?: string }
    | null
    | undefined,
): string | number | bigint | null | undefined {
  if (value === null || value === undefined) {
    return null
  }

  // Handle primitive types directly
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint') {
    return value
  }

  // Handle Amount type or object with value property
  if (typeof value === 'object' && value !== null && 'value' in value) {
    const objValue = value.value
    if (objValue === null || objValue === undefined) {
      return null
    }
    return objValue
  }

  // Fallback: if it's an object without value property, return null
  return null
}

/**
 * Clean numeric string (BigInt, number, string, or Amount to string)
 */
export function cleanNumericString(
  value:
    | string
    | number
    | bigint
    | Amount
    | { value?: string | number; currency?: string }
    | null
    | undefined,
): string | null {
  const extractedValue = extractNumericValue(value)
  if (extractedValue === null || extractedValue === undefined) {
    return null
  }

  if (typeof extractedValue === 'bigint') {
    return extractedValue.toString()
  }

  if (typeof extractedValue === 'number') {
    if (isNaN(extractedValue) || !isFinite(extractedValue)) {
      return null
    }
    return extractedValue.toString()
  }

  if (typeof extractedValue === 'string') {
    const trimmed = extractedValue.trim()
    if (trimmed.length === 0) {
      return null
    }
    // Validate it's a valid number string
    const num = parseFloat(trimmed)
    if (isNaN(num) || !isFinite(num)) {
      getLogger().warn(`Invalid numeric string: ${trimmed}`)
      return null
    }
    return trimmed
  }

  return null
}

/**
 * Clean integer value
 */
export function cleanInteger(
  value: string | number | bigint | null | undefined,
  defaultValue = 0,
): number {
  if (value === null || value === undefined) {
    return defaultValue
  }

  if (typeof value === 'number') {
    if (isNaN(value) || !isFinite(value)) {
      return defaultValue
    }
    return Math.floor(value)
  }

  if (typeof value === 'bigint') {
    return Number(value)
  }

  if (typeof value === 'string') {
    const parsed = parseInt(value.trim(), 10)
    if (isNaN(parsed)) {
      return defaultValue
    }
    return parsed
  }

  return defaultValue
}

/**
 * Clean decimals value (must be between 0 and 18)
 */
export function cleanDecimals(value: string | number | null | undefined): number | null {
  const cleaned = cleanInteger(value, -1)
  if (cleaned < 0 || cleaned > 18) {
    return null
  }
  return cleaned
}

/**
 * Clean fee tier (ensure it's in basis points as integer, e.g., 3000 for 0.3%)
 * ✅ 统一语义：所有 API 的 feeTier 都返回 bps 整数（如 3000），而不是小数（如 0.3）
 * 前端期望整数用于 Percent 构造函数：new Percent(feeTier, BIPS_BASE * 100)
 * Percent 构造函数需要整数（BigInt），不能是浮点数
 */
export function cleanFeeTier(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null
  }

  const num = typeof value === 'number' ? value : parseFloat(String(value))
  if (isNaN(num) || !isFinite(num)) {
    return null
  }

  // ✅ 统一语义：确保返回 bps 整数
  // 如果值 < 1，说明已经是小数形式（如 0.0003），需要转换为整数（0.0003 * 10000 = 3）
  // 如果值 >= 1，说明已经是整数形式（如 3000），直接返回
  if (num < 1) {
    // 已经是小数形式，转换为整数（乘以 10000）
    const result = num * 10000
    return isNaN(result) || !isFinite(result) ? null : Math.round(result)
  } else {
    // 已经是整数形式，直接返回（四舍五入以确保是整数）
    return Math.round(num)
  }
}

/**
 * Safely parse a float value, returning null if the result is NaN or Infinity
 * This prevents GraphQL Float type errors
 */
export function safeParseFloat(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null
  }

  // Handle NaN explicitly
  if (typeof value === 'number' && (isNaN(value) || !isFinite(value))) {
    return null
  }

  const num = typeof value === 'number' ? value : parseFloat(String(value))
  if (isNaN(num) || !isFinite(num)) {
    return null
  }

  return num
}

/**
 * Safely parse a float value with a default fallback, ensuring the result is never NaN
 * This prevents GraphQL Float type errors for required Float fields
 */
export function safeParseFloatWithDefault(
  value: string | number | null | undefined,
  defaultValue: number = 0,
): number {
  const parsed = safeParseFloat(value)
  if (parsed === null) {
    // Ensure defaultValue is also valid
    if (isNaN(defaultValue) || !isFinite(defaultValue)) {
      return 0
    }
    return defaultValue
  }
  return parsed
}

/**
 * Clean timestamp (convert to integer seconds)
 */
export function cleanTimestamp(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null
  }

  const num = typeof value === 'number' ? value : parseInt(String(value), 10)
  if (isNaN(num) || !isFinite(num)) {
    return null
  }

  // If timestamp is in milliseconds (13 digits), convert to seconds
  if (num > 1e12) {
    return Math.floor(num / 1000)
  }

  return Math.floor(num)
}

/**
 * Clean URL string
 */
export function cleanUrl(url: Maybe<string>, maxLength = 2048): Nullable<string> {
  const cleaned = cleanString(url, maxLength)
  if (!cleaned) {
    return null
  }

  // Basic URL validation
  // Allow relative paths (starting with /) and data URLs
  if (cleaned.startsWith('/') || cleaned.startsWith('data:')) {
    return cleaned
  }

  // For absolute URLs, validate with URL constructor
  try {
    new URL(cleaned)
    return cleaned
  } catch {
    getLogger().warn(`Invalid URL format: ${cleaned}`)
    return null
  }
}

/**
 * Remove null/undefined values from object
 */
export function removeNullValues<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const cleaned: Partial<T> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (value !== null && value !== undefined) {
      cleaned[key as keyof T] = value as T[keyof T]
    }
  }
  return cleaned
}

/**
 * Clean array of items, filtering out null/invalid values
 */
export function cleanArray<TIn, TOut>(
  items: TIn[] | null | undefined,
  cleaner: (item: TIn) => TOut | null,
): TOut[] {
  if (!Array.isArray(items)) {
    return []
  }

  const cleaned: TOut[] = []
  for (const item of items) {
    try {
      const cleanedItem = cleaner(item)
      if (cleanedItem !== null && cleanedItem !== undefined) {
        cleaned.push(cleanedItem)
      }
    } catch (error) {
      getLogger().debug('Error cleaning array item, skipping:', { error, item })
    }
  }

  return cleaned
}

/**
 * Lightweight validation for cached transaction data
 * Only checks critical fields (token0, token1) without full re-cleaning
 * This is a performance optimization for cache validation
 *
 * @param tx - Transaction object to validate
 * @returns true if transaction has valid critical fields, false otherwise
 */
/**
 * Validate transaction cache data matches frontend GraphQL schema requirements
 *
 * Frontend requires (from PoolTx fragment):
 * - id, chain, protocolVersion, timestamp, hash, account (all non-nullable)
 * - token0: Token! (with id, address, symbol, chain, decimals)
 * - token1: Token! (with id, address, symbol, chain, decimals)
 * - token0Quantity, token1Quantity, usdValue, type
 */
export function validateTransactionCache(tx: unknown): boolean {
  // Quick type check
  if (!tx || typeof tx !== 'object') {
    return false
  }

  const row = tx as Partial<ResolversParentTypes['PoolTransaction']> & {
    token0?: {
      id?: string
      address?: string
      symbol?: string
      chain?: string
      decimals?: number
    } | null
    token1?: {
      id?: string
      address?: string
      symbol?: string
      chain?: string
      decimals?: number
    } | null
  }

  // Check all non-nullable fields from PoolTransaction schema
  if (!row.id || typeof row.id !== 'string') {
    return false
  }

  if (!row.chain || typeof row.chain !== 'string') {
    return false
  }

  if (!row.protocolVersion || typeof row.protocolVersion !== 'string') {
    return false
  }

  if (row.timestamp === null || row.timestamp === undefined || typeof row.timestamp !== 'number') {
    return false
  }

  if (!row.hash || typeof row.hash !== 'string') {
    return false
  }

  if (!row.account || typeof row.account !== 'string') {
    return false
  }

  // Check token0 and token1 (required non-nullable fields)
  if (!('token0' in row) || !row.token0 || typeof row.token0 !== 'object') {
    return false
  }

  if (!('token1' in row) || !row.token1 || typeof row.token1 !== 'object') {
    return false
  }

  // Validate token0 structure (matching TransactionToken fragment requirements)
  // Required: id, address, symbol, chain, decimals
  if (!row.token0.id && !row.token0.address) {
    return false
  }

  if (!row.token0.symbol || typeof row.token0.symbol !== 'string') {
    return false
  }

  if (!row.token0.chain || typeof row.token0.chain !== 'string') {
    return false
  }

  if (
    row.token0.decimals === null ||
    row.token0.decimals === undefined ||
    typeof row.token0.decimals !== 'number'
  ) {
    return false
  }

  // Validate token1 structure (matching TransactionToken fragment requirements)
  if (!row.token1.id && !row.token1.address) {
    return false
  }

  if (!row.token1.symbol || typeof row.token1.symbol !== 'string') {
    return false
  }

  if (!row.token1.chain || typeof row.token1.chain !== 'string') {
    return false
  }

  if (
    row.token1.decimals === null ||
    row.token1.decimals === undefined ||
    typeof row.token1.decimals !== 'number'
  ) {
    return false
  }

  // Check quantity fields (required by schema)
  if (!row.token0Quantity || typeof row.token0Quantity !== 'string') {
    return false
  }

  if (!row.token1Quantity || typeof row.token1Quantity !== 'string') {
    return false
  }

  // Check usdValue (required non-nullable Amount type)
  if (!row.usdValue || typeof row.usdValue !== 'object') {
    return false
  }

  if (
    !row.usdValue.value ||
    (typeof row.usdValue.value !== 'string' && typeof row.usdValue.value !== 'number')
  ) {
    return false
  }

  // Check type (required PoolTransactionType enum)
  if (!row.type || typeof row.type !== 'string') {
    return false
  }

  const validTypes = ['SWAP', 'ADD', 'REMOVE']
  if (!validTypes.includes(row.type)) {
    return false
  }

  // Token.chain must be GraphQL Chain enum (reject chainId strings like "1")
  if (!isGraphqlChainEnumValue(row.token0.chain) || !isGraphqlChainEnumValue(row.token1.chain)) {
    return false
  }

  return true
}

/**
 * Convert LocalPoolDataSource to V4Pool format (for GraphQL schema)
 *
 * ⚠️ 完全匹配前端 GraphQL schema 和实际查询字段，不使用回退逻辑
 *
 * 前端实际查询的字段（来自 pool.graphql 和 topPools.graphql）：
 * - id: ID! (必需)
 * - protocolVersion: ProtocolVersion! (必需)
 * - poolId: String! (必需)
 * - chain: Chain! (必需)
 * - hook: V4PoolHook (必需，但可以是 null)
 * - token0: Token (必需，但可以是 null，由 resolver 处理)
 * - token1: Token (必需，但可以是 null，由 resolver 处理)
 * - token0Supply: Float
 * - token1Supply: Float
 * - txCount: Int
 * - feeTier: Float
 * - totalLiquidity: Amount
 * - totalLiquidityPercentChange24h: Amount (由 resolver 处理)
 * - rewardsCampaign: RewardsCampaign (由 resolver 处理)
 * - cumulativeVolume, historicalVolume, priceHistory, transactions, ticks (由 resolver 处理)
 *
 * @param pool - LocalPoolDataSource from localPools.json
 * @returns V4Pool format compatible with GraphQL schema, or null if pool is not V4 or missing required fields
 */
export async function convertLocalPoolToV4Pool(
  pool: LocalPoolDataSource & { protocolVersion: 'V4'; poolId: string; chain: Chain },
): Promise<ResolversParentTypes['V4Pool'] | null> {
  // Only process V4 pools
  if (pool.protocolVersion !== 'V4') {
    return null
  }

  try {
    // ✅ poolId: V4 pools 必须使用 poolId 字段（64-char hash）
    // 优先级：pool.poolId > pool.id > pool.address
    // 实际数据中，V4 pools 的 poolId 字段是 64 字符哈希（必需）
    let poolId: string | null = null

    // Priority 1: Use pool.poolId if valid (V4 specific field)
    if (pool.poolId && typeof pool.poolId === 'string') {
      try {
        poolId = AddressValidator.validateV4PoolId(pool.poolId, 'poolId')
      } catch (error) {
        // pool.poolId exists but invalid format, try next option
        getLogger().debug('convertLocalPoolToV4Pool: pool.poolId invalid format, trying pool.id', {
          poolId: pool.poolId,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // Priority 2: Use pool.id if it's a valid V4 poolId (64 chars)
    if (!poolId && pool.id && typeof pool.id === 'string') {
      try {
        poolId = AddressValidator.validateV4PoolId(pool.id, 'id')
      } catch (error) {
        // pool.id exists but invalid format, try next option
        getLogger().debug('convertLocalPoolToV4Pool: pool.id invalid format, trying pool.address', {
          id: pool.id,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // Priority 3: Use pool.address if it's a valid V4 poolId (64 chars)
    if (!poolId && pool.address && typeof pool.address === 'string') {
      try {
        poolId = AddressValidator.validateV4PoolId(pool.address, 'address')
      } catch (error) {
        // pool.address exists but invalid format
        getLogger().debug('convertLocalPoolToV4Pool: pool.address invalid format', {
          address: pool.address,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // If still no valid poolId, return null
    if (!poolId) {
      // ✅ 记录详细的错误信息，但使用 debug 级别（因为可能是数据源问题，不是代码错误）
      getLogger().debug(
        'convertLocalPoolToV4Pool: Missing or invalid poolId for V4 pool, skipping conversion',
        {
          id: pool.id,
          poolId: pool.poolId,
          address: pool.address,
          protocolVersion: pool.protocolVersion,
          chain: pool.chain,
          note: 'V4 pools require a valid 64-character poolId (0x + 62 hex). This pool will be skipped.',
        },
      )
      return null
    }

    // ✅ hook: V4Pool 必须提供 hook 字段（可以是 null，但字段必须存在）
    // 前端查询: hook { id, address }
    // GraphQL schema: V4PoolHook { id: ID!, address: String! }
    // 对应数据源: V4PoolHookDataSource { id: string, address: string }
    //
    // ⚠️ 重要：hook 字段必须符合 V4PoolHookDataSource 结构
    // - id: ID! (必需) - Hook 的唯一标识符
    // - address: String! (必需) - Hook 地址（42 字符以太坊地址：0x + 40 hex）
    let hook: ResolversParentTypes['V4PoolHook'] | null
    if (pool.hook === null || pool.hook === undefined) {
      // 如果数据源中没有 hook 字段，设置为 null（符合 GraphQL schema）
      hook = null
    } else if (pool.hook && typeof pool.hook === 'object') {
      // ✅ 验证 hook 字段符合 V4PoolHookDataSource 结构
      // 必须确保 id 和 address 都存在且有效（GraphQL schema 要求：id: ID!, address: String!）
      const hookId = pool.hook.id
      let hookAddressRaw = pool.hook.address

      // ✅ 数据源兼容：若仅有 hook.id（格式 0x<62hex>:hook），从 id 推导 address（V4 中常用 poolId 作 hook 标识）
      if (
        !hookAddressRaw ||
        typeof hookAddressRaw !== 'string' ||
        hookAddressRaw.trim().length === 0
      ) {
        const idTrimmed = typeof hookId === 'string' ? hookId.trim() : ''
        const match = idTrimmed.match(/^(0x[a-f0-9]{62}):hook$/i)
        if (match) {
          hookAddressRaw = match[1]
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug(
              'convertLocalPoolToV4Pool: derived hook.address from hook.id (data source had only id)',
              {
                poolId,
                hookId: idTrimmed,
                derivedAddress: hookAddressRaw,
              },
            )
          }
        }
      }

      // ✅ 验证 hook.id 和 hook.address（或推导的 address）都存在且有效
      if (!hookId || typeof hookId !== 'string' || hookId.trim().length === 0) {
        getLogger().debug(
          'convertLocalPoolToV4Pool: hook missing required id field, setting hook to null',
          {
            poolId,
            hook: pool.hook,
            note: 'GraphQL schema allows hook to be null',
          },
        )
        hook = null
      } else if (!hookAddressRaw || hookAddressRaw.trim().length === 0) {
        getLogger().debug(
          'convertLocalPoolToV4Pool: hook missing required address field, setting hook to null',
          {
            poolId,
            hook: pool.hook,
            note: 'GraphQL schema allows hook to be null',
          },
        )
        hook = null
      } else {
        // ✅ 验证 hook.address 是有效的地址（根据链类型）
        // Schema: V4PoolHook { id: ID!, address: String! }
        let normalizedAddress: string
        try {
          const chainForValidation = pool.chain || ChainEnum.Ethereum
          const trimmedAddress = hookAddressRaw.trim()

          if (chainForValidation && AddressValidator.isSolana(chainForValidation)) {
            if (!AddressValidator.isValid(trimmedAddress, chainForValidation)) {
              throw new Error(`Invalid Solana address format: ${trimmedAddress}`)
            }
            normalizedAddress = await AddressValidator.validateForChain(
              trimmedAddress,
              chainForValidation,
              'hook.address',
            )
          } else {
            // EVM：支持 42 字符（0x+40 hex）、62/64/66 字符（V4 pool ID：62 hex 无前缀 或 0x+62 hex）
            const addressLength = trimmedAddress.length

            if (addressLength === 42) {
              const currencyHook = currencyFromChainAndAddress(chainForValidation, trimmedAddress)
              if (currencyHook !== null && isNativeCurrency(currencyHook)) {
                getLogger().warn(
                  'convertLocalPoolToV4Pool: hook.address is a native token address (unexpected)',
                  {
                    poolId,
                    hookAddress: trimmedAddress,
                    chain: chainForValidation,
                  },
                )
              }
              normalizedAddress = AddressValidator.validate(trimmedAddress, 'hook.address')
            } else if (addressLength === 62 && /^[a-f0-9]{62}$/i.test(trimmedAddress)) {
              // 62 字符无 0x 前缀（数据源常见）
              normalizedAddress = `0x${trimmedAddress.toLowerCase()}`
              if (!/^0x[a-f0-9]{62}$/.test(normalizedAddress)) {
                throw new Error(`Invalid V4 pool ID format for hook.address: ${trimmedAddress}`)
              }
            } else if (addressLength === 62 || addressLength === 64) {
              // 64 字符多为 0x+62 hex（数据源常见）；62 字符为无 0x 的 62 hex
              if (trimmedAddress.startsWith('0x')) {
                normalizedAddress = trimmedAddress.toLowerCase()
              } else {
                normalizedAddress = `0x${trimmedAddress.toLowerCase()}`
              }
              if (!/^0x[a-f0-9]{62}$/.test(normalizedAddress)) {
                throw new Error(`Invalid V4 pool ID format for hook.address: ${trimmedAddress}`)
              }
              if (process.env.VERBOSE_LOGS === 'true') {
                getLogger().debug(
                  'convertLocalPoolToV4Pool: hook.address is V4 pool ID format, accepting as valid',
                  {
                    poolId,
                    hookAddress: trimmedAddress,
                    normalizedAddress,
                    chain: chainForValidation,
                  },
                )
              }
            } else if (addressLength === 66 && /^0x[a-f0-9]{64}$/i.test(trimmedAddress)) {
              // 66 字符 = 0x+64 hex（完整 bytes32 / V4 poolId，数据源常见）
              normalizedAddress = trimmedAddress.toLowerCase()
            } else {
              throw new Error(
                `Invalid hook.address length: ${addressLength} (expected 42, 62, 64, or 66 characters)`,
              )
            }
          }

          // ✅ 构建 V4PoolHook 对象，完全匹配 GraphQL schema: V4PoolHook { id: ID!, address: String! }
          hook = {
            id: hookId.trim(), // GraphQL schema: id: ID!
            address: normalizedAddress, // GraphQL schema: address: String! (已验证为有效地址)
            __typename: GraphQLTypename.V4PoolHook,
          } as ResolversParentTypes['V4PoolHook']
        } catch (error) {
          // ✅ hook.address 验证失败，将 hook 设置为 null（符合 GraphQL schema: hook: V4PoolHook）
          // 这样 V4 pool 仍然可以创建，只是没有 hook 字段
          // ✅ 仅在详细日志模式下输出，减少日志噪音（这是正常的数据清理行为）
          const errMsg = error instanceof Error ? error.message : String(error)
          if (process.env.VERBOSE_LOGS === 'true') {
            getLogger().debug(
              `convertLocalPoolToV4Pool: hook.address is not a valid address, setting hook to null: ${errMsg}`,
              {
                poolId,
                hookAddress: hookAddressRaw,
                hook: pool.hook,
                chain: pool.chain,
                error: errMsg,
                note:
                  pool.chain && AddressValidator.isSolana(pool.chain)
                    ? 'hook.address must be a valid Solana address (Base58, 32-44 chars). Setting hook to null.'
                    : 'hook.address must be a valid 42-char Ethereum address or 62/64/66-char V4 pool ID. Setting hook to null.',
              },
            )
          }
          hook = null
        }
      }
    } else {
      // 无效的 hook 格式
      getLogger().error(
        'convertLocalPoolToV4Pool: Invalid hook format (must be V4PoolHookDataSource object or null)',
        {
          poolId,
          hook: pool.hook,
          hookType: typeof pool.hook,
          note: 'hook must be an object with id and address fields (V4PoolHookDataSource) or null',
        },
      )
      return null
    }

    // ✅ rewardsCampaign: 可选字段，但如果存在必须完全匹配前端查询字段
    // 前端查询: rewardsCampaign { id, boostedApr, startTimestamp, endTimestamp, totalRewardAllocation, distributedRewards }
    // GraphQL schema: rewardsCampaign: RewardsCampaign
    // 注意：rewardsCampaign 由 V4PoolResolver 处理，这里只设置基础字段
    let rewardsCampaign: ResolversParentTypes['RewardsCampaign'] | null | undefined = undefined
    if (pool.rewardsCampaign !== undefined) {
      if (pool.rewardsCampaign === null) {
        rewardsCampaign = null
      } else if (pool.rewardsCampaign && typeof pool.rewardsCampaign === 'object') {
        // 必须确保必需字段存在（id, boostedApr）
        if (
          !pool.rewardsCampaign.id ||
          pool.rewardsCampaign.boostedApr === undefined ||
          pool.rewardsCampaign.boostedApr === null
        ) {
          getLogger().error(
            'convertLocalPoolToV4Pool: rewardsCampaign missing required fields (id or boostedApr)',
            {
              poolId,
              rewardsCampaign: pool.rewardsCampaign,
            },
          )
          return null
        }
        rewardsCampaign = {
          id: pool.rewardsCampaign.id,
          boostedApr: pool.rewardsCampaign.boostedApr,
          startTimestamp: pool.rewardsCampaign.startTimestamp ?? undefined,
          endTimestamp: pool.rewardsCampaign.endTimestamp ?? undefined,
          totalRewardAllocation: pool.rewardsCampaign.totalRewardAllocation ?? undefined,
          distributedRewards: pool.rewardsCampaign.distributedRewards ?? undefined,
          __typename: GraphQLTypename.RewardsCampaign,
        } as ResolversParentTypes['RewardsCampaign']
      } else {
        getLogger().error('convertLocalPoolToV4Pool: Invalid rewardsCampaign format', {
          poolId,
          rewardsCampaign: pool.rewardsCampaign,
        })
        return null
      }
    }

    // ✅ token0Supply/token1Supply: 必须从数据源获取，转换为 Float
    // 前端查询: token0Supply, token1Supply
    // GraphQL schema: token0Supply: Float, token1Supply: Float
    if (!pool.token0Supply || typeof pool.token0Supply !== 'string') {
      getLogger().error('convertLocalPoolToV4Pool: Missing required token0Supply field', {
        poolId,
        token0Supply: pool.token0Supply,
      })
      return null
    }
    if (!pool.token1Supply || typeof pool.token1Supply !== 'string') {
      getLogger().error('convertLocalPoolToV4Pool: Missing required token1Supply field', {
        poolId,
        token1Supply: pool.token1Supply,
      })
      return null
    }
    const token0Supply = safeParseFloat(pool.token0Supply)
    const token1Supply = safeParseFloat(pool.token1Supply)
    if (token0Supply === null || token1Supply === null) {
      getLogger().error('convertLocalPoolToV4Pool: Invalid token0Supply or token1Supply format', {
        poolId,
        token0Supply: pool.token0Supply,
        token1Supply: pool.token1Supply,
      })
      return null
    }

    // ✅ feeTier: 必须从数据源获取，转换为 Float
    // 前端查询: feeTier
    // GraphQL schema: feeTier: Float
    // ⚠️ 重要：前端会将 feeTier 转换为 BigInt，所以不能返回 NaN 或 null
    if (pool.feeTier === undefined || pool.feeTier === null) {
      getLogger().error('convertLocalPoolToV4Pool: Missing required feeTier field', {
        poolId,
        feeTier: pool.feeTier,
      })
      return null
    }
    // ✅ 使用 safeParseFloat 处理所有情况（包括 number 类型的 NaN）
    const feeTier = safeParseFloat(pool.feeTier)
    // ✅ 严格验证：确保 feeTier 是有效的数字（不是 null, NaN, 或 Infinity）
    if (feeTier === null || !isFinite(feeTier) || isNaN(feeTier)) {
      getLogger().error('convertLocalPoolToV4Pool: Invalid feeTier format (NaN/Infinity/null)', {
        poolId,
        feeTier: pool.feeTier,
        parsedFeeTier: feeTier,
      })
      return null
    }
    // ✅ 确保 feeTier 是整数（前端需要整数用于 BigInt 转换）
    const feeTierInt = feeTier < 1 ? Math.round(feeTier * 10000) : Math.round(feeTier)
    // ✅ 最终验证：确保结果不是 NaN
    if (!isFinite(feeTierInt) || isNaN(feeTierInt)) {
      getLogger().error('convertLocalPoolToV4Pool: Invalid feeTier after conversion (NaN)', {
        poolId,
        feeTier: pool.feeTier,
        feeTierInt,
      })
      return null
    }

    // ✅ txCount: 必须从数据源获取，转换为 Int
    // 前端查询: txCount
    // GraphQL schema: txCount: Int
    if (pool.txCount === undefined || pool.txCount === null) {
      getLogger().error('convertLocalPoolToV4Pool: Missing required txCount field', {
        poolId,
        txCount: pool.txCount,
      })
      return null
    }
    // 处理字符串类型的 txCount（V4 pools 可能使用字符串）
    const txCount = typeof pool.txCount === 'string' ? parseInt(pool.txCount, 10) : pool.txCount
    if (isNaN(txCount) || txCount < 0) {
      getLogger().error('convertLocalPoolToV4Pool: Invalid txCount format', {
        poolId,
        txCount: pool.txCount,
      })
      return null
    }

    // ✅ createdAtTimestamp: 可选字段，使用 createdAtTimestamp 或 createdAt
    // 前端查询: 不直接查询，但 schema 定义: createdAtTimestamp: Int
    const createdAtTimestamp = pool.createdAtTimestamp ?? pool.createdAt ?? undefined

    // ✅ totalLiquidity: 必须从数据源获取，转换为 Amount 格式
    // 前端查询: totalLiquidity { value }
    // GraphQL schema: totalLiquidity: Amount
    let totalLiquidity: ResolversParentTypes['Amount'] | undefined = undefined
    if (pool.totalLiquidity) {
      if (typeof pool.totalLiquidity === 'object' && 'value' in pool.totalLiquidity) {
        // 已经是 Amount 格式
        const value =
          typeof pool.totalLiquidity.value === 'number'
            ? pool.totalLiquidity.value
            : safeParseFloat(pool.totalLiquidity.value)
        if (value === null) {
          getLogger().error('convertLocalPoolToV4Pool: Invalid totalLiquidity.value format', {
            poolId,
            totalLiquidity: pool.totalLiquidity,
          })
          return null
        }
        totalLiquidity = {
          id: pool.totalLiquidity.id || `${poolId}:totalLiquidity`,
          value,
          currency: pool.totalLiquidity.currency || CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        } as ResolversParentTypes['Amount']
      } else if (typeof pool.totalLiquidity === 'string') {
        // 字符串格式，转换为 Amount
        const value = safeParseFloat(pool.totalLiquidity)
        if (value === null) {
          getLogger().error('convertLocalPoolToV4Pool: Invalid totalLiquidity string format', {
            poolId,
            totalLiquidity: pool.totalLiquidity,
          })
          return null
        }
        totalLiquidity = {
          id: `${poolId}:totalLiquidity`,
          value,
          currency: CurrencyEnum.Usd,
          __typename: GraphQLTypename.Amount,
        } as ResolversParentTypes['Amount']
      } else {
        getLogger().error('convertLocalPoolToV4Pool: Invalid totalLiquidity format', {
          poolId,
          totalLiquidity: pool.totalLiquidity,
        })
        return null
      }
    } else if (pool.totalLiquidityAmount) {
      // 使用 totalLiquidityAmount（如果存在）
      const value =
        typeof pool.totalLiquidityAmount.value === 'number'
          ? pool.totalLiquidityAmount.value
          : safeParseFloat(pool.totalLiquidityAmount.value)
      if (value === null) {
        getLogger().error('convertLocalPoolToV4Pool: Invalid totalLiquidityAmount.value format', {
          poolId,
          totalLiquidityAmount: pool.totalLiquidityAmount,
        })
        return null
      }
      totalLiquidity = {
        id: pool.totalLiquidityAmount.id || `${poolId}:totalLiquidity`,
        value,
        currency: pool.totalLiquidityAmount.currency || CurrencyEnum.Usd,
        __typename: GraphQLTypename.Amount,
      } as ResolversParentTypes['Amount']
    } else {
      // totalLiquidity 是可选字段，但如果前端查询了，应该提供
      // 这里不返回 null，而是设置为 undefined（让 resolver 处理）
      getLogger().debug('convertLocalPoolToV4Pool: totalLiquidity not found in data source', {
        poolId,
      })
    }

    // ✅ 验证必需字段：token0 和 token1 必须存在
    // 前端查询: token0 { ...SimpleTokenDetails }, token1 { ...SimpleTokenDetails }
    // GraphQL schema: token0: Token, token1: Token
    if (!pool.token0 || !pool.token1) {
      getLogger().error('convertLocalPoolToV4Pool: Missing required token0 or token1 fields', {
        poolId,
        hasToken0: !!pool.token0,
        hasToken1: !!pool.token1,
      })
      return null
    }

    // ✅ Build V4Pool object matching GraphQL schema exactly
    // 完全匹配前端查询字段，不使用回退逻辑
    const v4Pool: ResolversParentTypes['V4Pool'] = {
      __typename: GraphQLTypename.V4Pool,
      // 必需字段（前端查询: id, protocolVersion, poolId, chain）
      id: poolId, // GraphQL schema: id: ID!
      poolId, // GraphQL schema: poolId: String!
      protocolVersion: ProtocolVersionEnum.V4, // GraphQL schema: protocolVersion: ProtocolVersion!
      chain: pool.chain, // GraphQL schema: chain: Chain!
      // 必需字段（前端查询: hook）
      // ✅ 使用之前验证和创建的 hook 对象（第 1636-1752 行）
      // ⚠️ 重要：不要使用 pool.id 和 pool.address，因为它们可能无效或类型错误
      // hook 对象已经在上面正确验证和创建，确保 id 和 address 都是有效的字符串
      hook, // GraphQL schema: hook: V4PoolHook (必需，但可以是 null)
      // 必需字段（前端查询: token0, token1）
      // 注意：token0 和 token1 由 V4PoolResolver 处理，这里不设置
      // 但确保数据源中存在这些字段
      // 可选字段（前端查询: token0Supply, token1Supply, txCount, feeTier, totalLiquidity, createdAtTimestamp）
      token0Supply, // GraphQL schema: token0Supply: Float
      token1Supply, // GraphQL schema: token1Supply: Float
      txCount, // GraphQL schema: txCount: Int
      feeTier: feeTierInt, // GraphQL schema: feeTier: Float (使用验证后的整数，确保不是 NaN)
      totalLiquidity, // GraphQL schema: totalLiquidity: Amount
      createdAtTimestamp, // GraphQL schema: createdAtTimestamp: Int
      // 可选字段（前端查询: rewardsCampaign）
      rewardsCampaign, // GraphQL schema: rewardsCampaign: RewardsCampaign
      // 以下字段由 V4PoolResolver 处理（前端查询但由 resolver 提供）:
      // - token0, token1 (由 TokenResolver 处理)
      // - totalLiquidityPercentChange24h (由 resolver 计算)
      // - cumulativeVolume (由 resolver 查询)
      // - historicalVolume (由 resolver 查询)
      // - priceHistory (由 resolver 查询)
      // - transactions (由 resolver 查询)
      // - ticks (由 resolver 查询)
    } as ResolversParentTypes['V4Pool']

    return v4Pool
  } catch (error) {
    getLogger().error('convertLocalPoolToV4Pool: Error converting pool', {
      error: error instanceof Error ? error.message : String(error),
      poolId: pool.poolId || pool.id,
      protocolVersion: pool.protocolVersion,
    })
    return null
  }
}

/**
 * Normalize reserveUSD to Amount format
 *
 * Converts reserveUSD from various formats (Amount object, string, number) to standardized Amount format
 * for V2 pairs. This ensures consistent data structure across the application.
 *
 * @param reserveUSD - Reserve USD value in various formats (Amount | string | number | null | undefined)
 * @param pairId - Pair ID for generating Amount.id field
 * @returns Normalized Amount object or undefined if reserveUSD is null/undefined
 *
 * @example
 * ```typescript
 * // From Amount object
 * normalizeReserveUSD({ value: 1000, currency: 'USD', __typename: 'Amount' }, '0x123...')
 * // Returns: { value: 1000, currency: 'USD', __typename: 'Amount', id: '0x123...:reserveUSD' }
 *
 * // From string
 * normalizeReserveUSD('1000', '0x123...')
 * // Returns: { value: 1000, currency: 'USD', __typename: 'Amount', id: '0x123...:reserveUSD' }
 *
 * // From number
 * normalizeReserveUSD(1000, '0x123...')
 * // Returns: { value: 1000, currency: 'USD', __typename: 'Amount', id: '0x123...:reserveUSD' }
 *
 * // From null/undefined
 * normalizeReserveUSD(null, '0x123...')
 * // Returns: undefined
 * ```
 */
export function normalizeReserveUSD(
  reserveUSD: Amount | string | number | null | undefined,
  pairId: string,
): ResolversParentTypes['Amount'] | undefined {
  if (reserveUSD === null || reserveUSD === undefined) {
    return undefined
  }

  // If already in Amount format, ensure it has all required fields
  if (typeof reserveUSD === 'object' && reserveUSD !== null && 'value' in reserveUSD) {
    const value = safeParseFloat(reserveUSD.value?.toString())
    if (value === null || isNaN(value) || !isFinite(value)) {
      return undefined
    }
    return {
      value,
      currency: (reserveUSD as Amount).currency || CurrencyEnum.Usd,
      __typename: GraphQLTypename.Amount,
      id: (reserveUSD as Amount).id || `${pairId}:reserveUSD`,
    } as ResolversParentTypes['Amount']
  }

  // Convert from string or number to Amount format
  const value = safeParseFloat(reserveUSD.toString())
  if (value === null || isNaN(value) || !isFinite(value)) {
    return undefined
  }

  return {
    value,
    currency: CurrencyEnum.Usd,
    __typename: GraphQLTypename.Amount,
    id: `${pairId}:reserveUSD`,
  } as ResolversParentTypes['Amount']
}

/**
 * Sort pool transactions by field (WEB-3236).
 * Supports USD_VALUE, TOKEN0_QUANTITY, TOKEN1_QUANTITY, TIMESTAMP.
 * @param txs - Array of PoolTransaction
 * @param orderBy - PoolTransactionSortableField (optional, default: TIMESTAMP)
 * @param asc - Sort ascending (default: false = desc)
 */
export function sortPoolTransactionsByField<
  T extends {
    usdValue?: { value?: unknown }
    token0Quantity?: string | number
    token1Quantity?: string | number
    timestamp?: number
  },
>(txs: T[], orderBy?: string | null, asc?: boolean | null): T[] {
  if (!txs.length || !orderBy) {
    return txs
  }
  const mult = asc === true ? 1 : -1
  return [...txs].sort((a, b) => {
    let va: number
    let vb: number
    switch (orderBy) {
      case 'USD_VALUE':
        va = parseFloat(String(a.usdValue?.value ?? 0)) || 0
        vb = parseFloat(String(b.usdValue?.value ?? 0)) || 0
        break
      case 'TOKEN0_QUANTITY':
        va = Math.abs(parseFloat(String(a.token0Quantity ?? 0)) || 0)
        vb = Math.abs(parseFloat(String(b.token0Quantity ?? 0)) || 0)
        break
      case 'TOKEN1_QUANTITY':
        va = Math.abs(parseFloat(String(a.token1Quantity ?? 0)) || 0)
        vb = Math.abs(parseFloat(String(b.token1Quantity ?? 0)) || 0)
        break
      case 'TIMESTAMP':
      default:
        va = Number(a.timestamp ?? 0)
        vb = Number(b.timestamp ?? 0)
        break
    }
    const diff = va - vb
    return mult * (diff > 0 ? 1 : diff < 0 ? -1 : 0)
  })
}

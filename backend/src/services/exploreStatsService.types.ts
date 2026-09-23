/**
 * Explore Stats Service Types
 *
 * Type definitions for explore stats service
 *
 * This file provides unified type definitions that are compatible with:
 * 1. GraphQL Schema types (from packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts)
 * 2. Local JSON data structures (from server/src/web/localPools.json and localTokens.json)
 * 3. ConnectRPC protobuf types (from @uniswap/client-explore)
 *
 * The types are designed to be flexible enough to handle data from multiple sources
 * while maintaining type safety and compatibility with the frontend expectations.
 */

import type {
  Chain,
  ProtocolVersion,
  Currency,
  Amount as GraphQLAmount,
  ProtectionResult,
  ProtectionAttackType,
  SafetyLevel,
} from '../types/graphql.js'

/**
 * Base type for Amount objects (compatible with GraphQL Amount type)
 *
 * Extends the GraphQL Amount type to support flexible value types (number | string)
 * and string currency (in addition to Currency enum) for compatibility with:
 * - GraphQL schema types (strict: number value, Currency enum)
 * - Local JSON data (flexible: string | number value, string currency)
 * - ConnectRPC protobuf format
 *
 * @see GraphQL Amount type in graphql/types.ts for the base type
 */
export interface Amount extends Omit<GraphQLAmount, 'value' | 'currency'> {
  __typename?: 'Amount'
  /**
   * Value can be number (from GraphQL) or string (from JSON files)
   * This flexibility allows handling data from multiple sources
   */
  value: number | string
  /**
   * Currency can be Currency enum (from GraphQL) or string (from JSON files)
   * This flexibility allows handling data from multiple sources
   */
  currency?: Currency | string
}

/**
 * Base type for Token objects (compatible with GraphQL Token type)
 * Matches the structure from GraphQL schema and local JSON files
 */
export interface Token {
  __typename?: 'Token'
  id?: string
  address?: string
  chain?: Chain
  decimals?: number
  name?: string
  symbol?: string
  standard?: 'NATIVE' | 'ERC20' | 'ERC721' | 'ERC1155' | string
  project?: {
    __typename?: 'TokenProject'
    id?: string
    name?: string
    logoUrl?: string | null
    logo?: {
      __typename?: 'Image'
      id?: string
      url?: string | null
    } | null
    isSpam?: boolean
    safetyLevel?: 'VERIFIED' | 'MEDIUM_WARNING' | 'STRONG_WARNING' | 'BLOCKED' | null
    spamCode?: number | string | null
  } | null
}

// Re-export validation functions for convenience
export {
  validateExploreStatsResponse,
  validateExploreStatsResponseLightweight,
  validatePoolStat,
  validateTokenStat,
  validatePoolsByVersion,
  validateTokenStats,
  logValidationResults,
  type ExploreStatsValidationResult,
  type ItemValidationResult,
  type PoolVersionValidation,
  type ValidationOptions,
} from './exploreStatsValidation.js'

/**
 * Safety Level for token projects
 * Re-exported from graphql/types.ts for convenience
 * @see SafetyLevel in graphql/types.ts
 */
// SafetyLevel is already imported from graphql/types.ts above

/**
 * Project Data - Represents token project information
 * Based on actual data from localTokens.json and tokenProjectService
 *
 * Supports both formats:
 * - From localTokens.json: has logoURI field
 * - From tokenProjectService: has logo object with { id, url }
 */
export interface ProjectData {
  id?: string
  name?: string | null
  // Support both logoURI (from localTokens.json) and logo object (from tokenProjectService)
  logoURI?: string | null  // From localTokens.json
  logoUrl?: string | null   // Deprecated alias for logoURI
  logo?: {
    id?: string
    url?: string | null
  } | null
  description?: string | null
  homepageUrl?: string | null
  twitterName?: string | null
  isSpam?: boolean
  safetyLevel?: SafetyLevel | null
  spamCode?: number | string | null
  tokens?: PoolTokenData[]
  __typename?: string
}

/**
 * V2 Pair - Unified type compatible with GraphQL schema and local JSON data
 *
 * Based on GraphQL schema: V2Pair implements IPool
 * Compatible with:
 * - GraphQL resolver responses (from QueryResolver.ts)
 * - Local JSON data (from localPools.json via LocalPoolData)
 * - ConnectRPC protobuf format (via PoolStatsV2)
 *
 * Key differences from GraphQL schema:
 * - Fields are optional to handle partial data from different sources
 * - Includes additional computed fields (totalValueLockedUSD, reserveUSD, volume24h, volume30d)
 * - Supports wrapper objects ({ pair?: V2Pair }) for GraphQL query results
 */
export interface V2Pair {
  // Required fields (from GraphQL IPool interface)
  id: string
  protocolVersion?: ProtocolVersion  // Use ProtocolVersion type for consistency
  chain?: Chain
  address: string

  // Optional fields from GraphQL IPool
  createdAtTimestamp?: number
  totalLiquidity?: Amount | { value: string | number } | string | number
  token0?: Token | null
  token0Supply?: number | string
  token1?: Token | null
  token1Supply?: number | string
  txCount?: number
  totalLiquidityPercentChange24h?: Amount | { value: string | number } | string | number
  cumulativeVolume?: Amount | { value: string | number } | string | number
  historicalVolume?: Array<{ timestamp: number; value: number | string }>
  priceHistory?: Array<any>
  transactions?: Array<any>

  // Additional fields from local JSON data and computed values
  poolId?: string | null  // Not in GraphQL schema, but present in some data sources
  feeTier?: number | string | null  // V2 doesn't have feeTier in schema, but may be present in data
  totalValueLockedUSD?: Amount | { value: string | number } | string | number  // Computed from totalLiquidity
  reserveUSD?: string | number  // V2 specific (from reserves)
  volume24h?: Amount | { value: string | number } | string | number  // Computed from cumulativeVolume
  volume30d?: Amount | { value: string | number } | string | number  // Computed from cumulativeVolume

  // Wrapper object support (for GraphQL query results)
  pool?: V2Pair
  pair?: V2Pair
}

/**
 * ProtocolVersion type - Re-exported from types/graphql.js for consistency
 * @see ProtocolVersion in types/graphql.js
 */
export type { ProtocolVersion }

/**
 * V3 Pool - Unified type compatible with GraphQL schema and local JSON data
 *
 * Based on GraphQL schema: V3Pool implements IPool
 * Compatible with:
 * - GraphQL resolver responses (from QueryResolver.ts)
 * - Local JSON data (from localPools.json via LocalPoolData)
 * - ConnectRPC protobuf format (via PoolStatsV3)
 *
 * Key differences from GraphQL schema:
 * - Fields are optional to handle partial data from different sources
 * - Includes additional computed fields (totalValueLockedUSD, reserveUSD, volume24h, volume30d)
 * - Supports wrapper objects ({ pool?: V3Pool }) for GraphQL query results
 */
export interface V3Pool {
  // Required fields (from GraphQL IPool interface)
  id: string
  protocolVersion?: ProtocolVersion  // Use ProtocolVersion type for consistency
  chain?: Chain
  address: string

  // Optional fields from GraphQL IPool
  createdAtTimestamp?: number
  totalLiquidity?: Amount | { value: string | number } | string | number
  token0?: Token | null
  token0Supply?: number | string
  token1?: Token | null
  token1Supply?: number | string
  txCount?: number
  totalLiquidityPercentChange24h?: Amount | { value: string | number } | string | number
  cumulativeVolume?: Amount | { value: string | number } | string | number
  historicalVolume?: Array<{ timestamp: number; value: number | string }>
  priceHistory?: Array<any>
  transactions?: Array<any>

  // V3 specific fields (from GraphQL schema)
  feeTier?: number | string | null

  // Additional fields from local JSON data and computed values
  poolId?: string | null  // Not in GraphQL schema, but present in some data sources
  totalValueLockedUSD?: Amount | { value: string | number } | string | number  // Computed from totalLiquidity
  reserveUSD?: string | number  // May be present in some data sources
  volume24h?: Amount | { value: string | number } | string | number  // Computed from cumulativeVolume
  volume30d?: Amount | { value: string | number } | string | number  // Computed from cumulativeVolume
  ticks?: Array<any>  // V3PoolTick[] from GraphQL schema

  // Wrapper object support (for GraphQL query results)
  pool?: V3Pool
  pair?: V3Pool
}

/**
 * V4 Pool - Unified type compatible with GraphQL schema and local JSON data
 *
 * Based on GraphQL schema: V4Pool (does NOT implement IPool, has poolId instead of address)
 * Compatible with:
 * - GraphQL resolver responses (from QueryResolver.ts)
 * - Local JSON data (from localPools.json via LocalPoolData)
 * - ConnectRPC protobuf format (via PoolStatsV4)
 *
 * Key differences from GraphQL schema:
 * - Fields are optional to handle partial data from different sources
 * - Includes additional computed fields (totalValueLockedUSD, reserveUSD, volume24h, volume30d)
 * - Supports wrapper objects ({ pool?: V4Pool }) for GraphQL query results
 * - V4 uses poolId instead of address (but address may be present in some data sources)
 */
export interface V4Pool {
  // Required fields (from GraphQL V4Pool type)
  id: string
  protocolVersion?: ProtocolVersion  // Use ProtocolVersion type for consistency
  chain?: Chain
  poolId: string  // V4 uses poolId, not address (but address may be present)
  address?: string  // Not in GraphQL schema, but may be present in local JSON data

  // Optional fields from GraphQL V4Pool
  createdAtTimestamp?: number
  totalLiquidity?: Amount | { value: string | number } | string | number
  token0?: Token | null
  token0Supply?: number | string
  token1?: Token | null
  token1Supply?: number | string
  txCount?: number
  totalLiquidityPercentChange24h?: Amount | { value: string | number } | string | number
  cumulativeVolume?: Amount | { value: string | number } | string | number
  historicalVolume?: Array<{ timestamp: number; value: number | string }>
  priceHistory?: Array<any>
  transactions?: Array<any>

  // V4 specific fields (from GraphQL schema)
  feeTier?: number | string | null
  hook?: {
    __typename?: 'V4PoolHook'
    id?: string
    address?: string
  } | null
  rewardsCampaign?: any  // RewardsCampaign from GraphQL schema
  ticks?: Array<any>  // V4PoolTick[] from GraphQL schema

  // Additional fields from local JSON data and computed values
  totalValueLockedUSD?: Amount | { value: string | number } | string | number  // Computed from totalLiquidity
  reserveUSD?: string | number  // May be present in some data sources
  volume24h?: Amount | { value: string | number } | string | number  // Computed from cumulativeVolume
  volume30d?: Amount | { value: string | number } | string | number  // Computed from cumulativeVolume

  // Wrapper object support (for GraphQL query results)
  pool?: V4Pool
  pair?: V4Pool
}

/**
 * Base Pool Stats - Common fields for all pool versions
 */
export interface BasePoolStats {
  id: string
  chain: Chain
  address: string
  totalLiquidity: {
    value: string
  }
  totalLiquidityPercentChange24h?: {
    value: string
  } | undefined
  volume1Day?: {
    value: string
  } | undefined
  volume30Day?: {
    value: string
  } | undefined
  txCount: number
  token0: {
    id: string
    address: string
    symbol?: string
    name?: string
    decimals?: number
    logoUrl?: string | null
  } | null
  token1: {
    id: string
    address: string
    symbol?: string
    name?: string
    decimals?: number
    logoUrl?: string | null
  } | null
  boostedApr?: number | null
}

/**
 * Wrapper type for pool data that can come in different formats:
 * - Direct pool objects (V2Pair, V3Pool, V4Pool)
 * - Wrapped in objects with 'pair' field (for V2Pair)
 * - Wrapped in objects with 'pool' field (for V3Pool, V4Pool)
 *
 * This type handles GraphQL query results which may wrap pool data in parent objects.
 * When T is a union type (V2Pair | V3Pool | V4Pool), it allows all wrapper formats.
 *
 * @template T - The pool type (V2Pair, V3Pool, V4Pool, or union of these)
 */
export type PoolDataInputRawObjectWrapper<T extends V2Pair | V3Pool | V4Pool> =
  | T
  | { pair?: V2Pair }
  | { pool?: V3Pool | V4Pool }

/**
 * Pool Stats V2 - V2 specific pool statistics
 */
export interface PoolStatsV2 extends BasePoolStats {
  protocolVersion: 'V2'
  poolId?: never  // V2 doesn't have poolId
  feeTier?: never  // V2 doesn't have feeTier (or defaults to 3000, but not in this format)
  hook?: never  // V2 doesn't have hook
}

/**
 * Pool Stats V3 - V3 specific pool statistics
 */
export interface PoolStatsV3 extends BasePoolStats {
  protocolVersion: 'V3'
  poolId?: never  // V3 doesn't have poolId
  feeTier: number | null  // V3 has feeTier
  hook?: never  // V3 doesn't have hook
}

/**
 * Pool Stats V4 - V4 specific pool statistics
 */
export interface PoolStatsV4 extends BasePoolStats {
  protocolVersion: 'V4'
  poolId: string  // V4 requires poolId
  feeTier: number | null  // V4 has feeTier
  hook: {
    id: string
    address: string
  } | null  // V4 has hook (can be null)
}

/**
 * Pool Stats - Union type for all pool versions
 *
 * This is the recommended type when you need to represent pools of any version.
 * For version-specific operations, use PoolStatsV2, PoolStatsV3, or PoolStatsV4 instead.
 *
 * Note: This is the output type after transformation, not the input wrapper type.
 * The input wrapper type (PoolDataInputRawObjectWrapper) is used for handling
 * GraphQL query results that may wrap pool data in parent objects.
 */
export type PoolStats = PoolStatsV2 | PoolStatsV3 | PoolStatsV4

/**
 * Explore Stats Response - Response format for explore stats API
 * Uses strict typing for different pool versions
 */
/** Wire JSON for uniswap.explore.v1.DailyProtocolTvl (same as ProtocolStatsService / client-explore) */
export type ExploreStatsEmbeddedTimestampedAmount = { timestamp: number; value: number }

export type ExploreStatsEmbeddedDailyProtocolTvl = {
  v2: ExploreStatsEmbeddedTimestampedAmount[]
  v3: ExploreStatsEmbeddedTimestampedAmount[]
  v4: ExploreStatsEmbeddedTimestampedAmount[]
}

/** ExplorerStats embeds Month volume split (matches getProtocolStats output) */
export type ExploreStatsEmbeddedHistoricalProtocolVolume = {
  Month: {
    v2: ExploreStatsEmbeddedTimestampedAmount[]
    v3: ExploreStatsEmbeddedTimestampedAmount[]
    v4: ExploreStatsEmbeddedTimestampedAmount[]
  }
}

/** uniswap.explore.v1.TopTokens — each bucket is TokenStats[] from the same LocalTokenData pipeline */
export interface ExploreStatsEmbeddedTopTokens {
  hourly: LocalTokenData[]
  daily: LocalTokenData[]
  weekly: LocalTokenData[]
  monthly: LocalTokenData[]
  yearly: LocalTokenData[]
}

/** Plain shape for uniswap.explore.v1.TransactionStats before protobuf construction */
export interface ExplorerStatsEmbeddedTransactionStat {
  hash: string
  chain: string
  timestamp: number
  account: string
  token0Quantity: string
  token1Quantity: string
  type: string
  protocolVersion: string
  usdValue?: { value: number; currency?: string }
  token0?: Record<string, unknown>
  token1?: Record<string, unknown>
}

export interface ExploreStatsResponse {
  stats: {
    poolStats: PoolStats[]  // Union type: all versions combined
    poolStatsV2: PoolStatsV2[]  // Strict V2 type
    poolStatsV3: PoolStatsV3[]  // Strict V3 type
    poolStatsV4: PoolStatsV4[]  // Strict V4 type
    tokenStats?: LocalTokenData[]
    tokenStatsV2?: LocalTokenData[]
    tokenStatsV3?: LocalTokenData[]
    tokenStatsV4?: LocalTokenData[]
    /** uniswap.explore.v1.ExplorerStats.daily_protocol_tvl */
    dailyProtocolTvl?: ExploreStatsEmbeddedDailyProtocolTvl
    /** uniswap.explore.v1.ExplorerStats.historical_protocol_volume */
    historicalProtocolVolume?: ExploreStatsEmbeddedHistoricalProtocolVolume
    /** uniswap.explore.v1.ExplorerStats.top_tokens */
    topTokens?: ExploreStatsEmbeddedTopTokens
    /** uniswap.explore.v1.ExplorerStats.transaction_stats */
    transactionStats?: ExplorerStatsEmbeddedTransactionStat[]
  }
}

/**
 * Amount object format (from localPools.json or GraphQL)
 *
 * This is an alias for Amount, kept for backward compatibility.
 * Prefer using Amount type directly.
 *
 * @deprecated Use Amount type instead
 */
export type AmountObject = Amount

/**
 * Amount value format - can be string, number, or object with value property
 *
 * This union type represents all possible formats for amount values:
 * - string: Direct string value (e.g., "1000.5")
 * - number: Direct number value (e.g., 1000.5)
 * - { value: string | number }: Object with value property
 * - AmountObject: Full Amount object with __typename, id, value, currency
 * - undefined | null: Missing or null values
 *
 * Used for flexible parsing of amount data from various sources.
 */
export type AmountValue = string | number | { value: string | number } | Amount | AmountObject | undefined | null

/**
 * Fee Data structure (from GraphQL schema)
 */
export interface FeeData {
  __typename?: string
  sellFeeBps?: string | null
  buyFeeBps?: string | null
  feeTakenOnTransfer?: boolean | null
  externalTransferFailed?: boolean | null
  sellReverted?: boolean | null
}

/**
 * Blockaid Fees structure (from GraphQL schema)
 */
export interface BlockaidFees {
  __typename?: string
  buy?: string | number | null
  sell?: string | number | null
  transfer?: string | number | null
}

/**
 * Protection Info structure (from GraphQL schema)
 */
export interface ProtectionInfo {
  __typename?: string
  result?: ProtectionResult | null
  attackTypes?: ProtectionAttackType[] | null
  blockaidFees?: BlockaidFees | null
}

/**
 * Token data structure from localPools.json or GraphQL
 * Used in project.tokens array, matches GraphQL Token type
 */
export interface PoolTokenData {
  __typename?: string
  id?: string
  address?: string
  chain?: Chain
  decimals?: number
  name?: string
  symbol?: string
  standard?: 'NATIVE' | 'ERC20' | 'ERC721' | 'ERC1155' | string
  project?: {
    logoUrl?: string | null
    logo?: {
      url?: string | null
    } | null
  } | null
  feeData?: FeeData | null
  protectionInfo?: ProtectionInfo | null
}

/**
 * GraphQL query result wrapper - pools/pairs may be wrapped in a parent object
 */
export type PoolQueryResult = V2Pair | V3Pool | V4Pool | { pair?: V2Pair } | { pool?: V3Pool | V4Pool }

/**
 * Local token data structure - Actual structure from localTokens.json
 *
 * This matches the exact structure in server/src/web/localTokens.json
 * Compatible with:
 * - GraphQL Token type (via transformation)
 * - ConnectRPC protobuf format (TokenRankingsStat) via transformation
 *
 * Key differences from GraphQL schema:
 * - Uses chainId (number) in addition to chain (Chain enum)
 * - Market data is nested in market object (from JSON structure)
 * - Supports both direct fields and nested market fields
 * - Includes additional computed fields for explore stats (volume1Day, volume1Hour, etc.)
 * - pricePercentChange1Day is the frontend-expected field name
 */
/**
 * PriceHistory format expected by frontend
 * Used for price charts in explore tokens view
 *
 * Frontend converts this to PricePoint[] using:
 * timestamp = start + index * step
 * value = values[index]
 */
export interface PriceHistory {
  /** Start timestamp in seconds (Unix timestamp) */
  start: number
  /** Time step in seconds between data points */
  step: number
  /** Array of price values */
  values: number[]
}

export interface LocalTokenData {
  id?: string
  address?: string
  chain?: Chain | string
  chainId?: number
  symbol?: string
  name?: string
  decimals?: number
  market?: {
    volume24H?: AmountValue
    volume?: AmountValue
    volumeUSD?: AmountValue
    volume1Hour?: AmountValue
    volume1Week?: AmountValue
    volume1Month?: AmountValue
    volume1Year?: AmountValue
    price?: AmountValue
    priceUSD?: AmountValue
    totalValueLocked?: AmountValue
    tvl?: AmountValue
    pricePercentChange24H?: AmountValue
    pricePercentChange?: AmountValue
    fullyDilutedValuation?: AmountValue
    pricePercentChange1Hour?: AmountValue
    pricePercentChange1Day?: AmountValue
    pricePercentChange1Week?: AmountValue
    pricePercentChange1Month?: AmountValue
    pricePercentChange1Year?: AmountValue
  }
  volumeUSD?: AmountValue
  price?: AmountValue
  priceUSD?: AmountValue
  totalValueLocked?: AmountValue
  totalValueLockedUSD?: AmountValue
  pricePercentChange24H?: AmountValue
  pricePercentChange?: AmountValue
  fullyDilutedValuation?: AmountValue
  /** 与 market.pricePercentChange1Hour 二选一；来自 localTokens 快捷字段 */
  priceChange1h?: number
  // Additional fields for explore stats response
  volume1Day?: AmountValue
  volume1Hour?: AmountValue
  volume1Week?: AmountValue
  volume1Month?: AmountValue
  volume1Year?: AmountValue
  pricePercentChange1Hour?: AmountValue
  pricePercentChange1Day?: AmountValue
  pricePercentChange1Week?: AmountValue
  pricePercentChange1Month?: AmountValue
  pricePercentChange1Year?: AmountValue
  logoUrl?: string | null
  /** Token standard from local data (e.g. NATIVE, ERC20). */
  standard?: string
  project?: ProjectData | null
  // Price history fields (frontend expects these for charts)
  priceHistoryHour?: PriceHistory | null
  priceHistoryDay?: PriceHistory | null
  priceHistoryWeek?: PriceHistory | null
  priceHistoryMonth?: PriceHistory | null
  priceHistoryYear?: PriceHistory | null
}

/**
 * Local Pool Data - Actual structure from localPools.json
 *
 * This matches the exact structure in server/src/web/localPools.json
 * Can be converted to V2Pair, V3Pool, or V4Pool based on protocolVersion
 *
 * Compatible with:
 * - GraphQL schema types (V2Pair, V3Pool, V4Pool) via transformation
 * - ConnectRPC protobuf format (PoolStatsV2, PoolStatsV3, PoolStatsV4) via transformation
 *
 * Key differences from GraphQL schema:
 * - Uses chainId (number) in addition to chain (Chain enum)
 * - feeTier can be string or number (from JSON)
 * - totalLiquidity is AmountValue (from JSON)
 * - volumeUSD and totalValueLockedUSD are AmountValue (from JSON)
 * - volume24h, volume30d, cumulativeVolume are AmountValue (from JSON)
 * - apr is AmountValue (from JSON)
 * - createdAt is number (from JSON)
 * - updatedAt is number (from JSON)
 * - Includes additional fields: apr, createdAt, updatedAt
 */
export interface LocalPoolData {
  id: string
  chain: Chain
  chainId: number
  protocolVersion: ProtocolVersion
  feeTier?: string | number | null
  poolId?: string // V4 specific
  token0: {
    __typename?: string
    id: string
    address: string
    chain?: Chain
    decimals: number
    name: string
    symbol: string
    standard?: 'NATIVE' | 'ERC20' | 'ERC721' | 'ERC1155'
    project?: {
      logoUrl?: string | null
      logo?: {
        url?: string | null
      } | null
    } | null
  }
  token1: {
    __typename?: string
    id: string
    address: string
    chain?: Chain
    decimals: number
    name: string
    symbol: string
    standard?: 'NATIVE' | 'ERC20' | 'ERC721' | 'ERC1155'
    project?: {
      logoUrl?: string | null
      logo?: {
        url?: string | null
      } | null
    } | null
  }
  token0Supply?: string | number
  token1Supply?: string | number
  totalLiquidity?: AmountValue  // Can be string | number or Amount object from JSON
  totalLiquidityPercentChange24h?: AmountValue
  token0Price?: number
  token1Price?: number
  txCount?: number
  volumeUSD?: AmountValue  // Amount object from JSON: { __typename, id, value, currency }
  totalValueLockedUSD?: AmountValue  // Amount object from JSON: { __typename, id, value, currency }
  reserveUSD?: string | number
  volume24h?: AmountValue  // Amount object from JSON: { __typename, id, value, currency }
  volume30d?: AmountValue  // Amount object from JSON: { __typename, id, value, currency }
  cumulativeVolume?: AmountValue  // Amount object from JSON: { __typename, id, value, currency }
  apr?: AmountValue  // Can be string | number from JSON
  createdAt?: number
  updatedAt?: number
  hook?: {
    id?: string
    address?: string
  } | null // V4 specific
  address?: string // Some pools may have explicit address field
}

/**
 * Pool data that can come from GraphQL resolvers or localPools.json
 * This represents the actual structure we receive
 *
 * This is a flexible type that can represent pool data from multiple sources:
 * - GraphQL resolver responses
 * - Local JSON files (localPools.json)
 * - Subgraph queries
 *
 * Use transformPoolToPoolStats() to convert this to PoolStats format.
 */
export interface PoolDataInput {
  id?: string
  address?: string
  poolId?: string
  protocolVersion?: ProtocolVersion
  chain?: Chain
  feeTier?: number | string | null
  totalLiquidity?: AmountValue
  totalLiquidityPercentChange24h?: AmountValue
  totalValueLockedUSD?: AmountValue
  reserveUSD?: string | number
  volumeUSD?: AmountValue
  volume24h?: AmountValue
  volume30d?: AmountValue
  cumulativeVolume?: AmountValue
  txCount?: number
  token0?: PoolTokenData
  token1?: PoolTokenData
  pool?: PoolDataInput
  pair?: PoolDataInput
}


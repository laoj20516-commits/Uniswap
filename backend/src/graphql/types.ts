/**
 * TypeScript types for GraphQL resolvers
 *
 * Chain, HistoryDuration, ProtocolVersion, and other GraphQL enums are re-exported
 * from types/graphql.ts (GraphQL schema as single source of truth).
 */

// Re-export PoolTransaction from transactionsService for consistency
export type { PoolTransaction } from './services/transactionsService.js'

// Re-export GraphQL enums from types/graphql.ts (single source of truth)
export {
  Chain,
  Currency,
  HighLow,
  HistoryDuration,
  PoolTransactionType,
  ProtectionAttackType,
  ProtectionResult,
  ProtocolVersion,
  SafetyLevel,
  TokenSortableField,
} from '../types/graphql.js'

import type { Chain } from '../types/chain.js'
import type {
  Currency,
  ProtectionAttackType,
  ProtectionResult,
  SafetyLevel,
} from '../types/graphql.js'

export interface TokenMetadata {
  logoUrl: string | null
  safetyLevel: SafetyLevel
  isSpam: 'true' | 'false'
}

/**
 * Amount type - implements IAmount interface from GraphQL schema
 * Matches: type Amount implements IAmount
 *
 * Note: In GraphQL schema, `id` is required, but in some contexts (like resolver returns),
 * it may be optional for convenience. Use `id?: string` when the ID is generated dynamically.
 */
export interface Amount {
  id?: string
  value: number
  currency?: Currency
}

/**
 * TimestampedAmount type - implements IAmount interface from GraphQL schema
 * Matches: type TimestampedAmount implements IAmount
 */
export interface TimestampedAmount {
  id?: string
  timestamp: number
  value: number
  currency?: Currency
}

/**
 * TimestampedOhlc type - OHLC (Open, High, Low, Close) price data over time
 * Matches: type TimestampedOhlc from GraphQL schema
 *
 * Note: Each Amount (open, high, low, close) already contains currency information.
 * The schema does not include a top-level currency field.
 */
export interface TimestampedOhlc {
  id: string
  timestamp: number
  open: Amount
  high: Amount
  low: Amount
  close: Amount
}

/**
 * TimestampedPoolPrice type - Pool price data over time
 * Matches: type TimestampedPoolPrice
 */
export interface TimestampedPoolPrice {
  id: string
  timestamp: number
  token0Price: number
  token1Price: number
}

export interface SubgraphPool {
  id: string
  createdAtTimestamp: number
  feeTier: number
  token0: TokenMetadata
  token1: TokenMetadata
  txCount: number
  totalValueLockedToken0: number
  totalValueLockedToken1: number
  totalValueLockedUSD: number
  volumeUSD: number
}

export interface SubgraphToken {
  id: string
  symbol: string
  name: string
  decimals: number
  totalSupply: number
  priceUSD: number
  derivedETH: number
}

export interface ProtectionInfo {
  result: ProtectionResult | null
  attackTypes: ProtectionAttackType[]
  blockaidFees: BlockaidFees | null
}

// BlockaidFees matches the GraphQL schema format (transfer, buy, sell)
// This is the format expected by the frontend schema.graphql
export interface BlockaidFees {
  transfer: number | null
  buy: number | null
  sell: number | null
}

// Internal BlockaidFeesExtended type for potential future expansion
// Currently unused, but kept for potential future use with extended fee detection
export interface BlockaidFeesExtended {
  transferFee: number | null
  purchaseFee: number | null
  saleFee: number | null
  mintFee: number | null
  burnFee: number | null
  swapFee: number | null
  addFee: number | null
  removeFee: number | null
}

export interface TokenMetadataForDetectionStrategies {
  symbol: string
  name: string
  totalValueLockedUSD: number
  volumeUSD: number
}

export interface FeeData {
  sellFeeBps: number
  buyFeeBps: number
  feeTakenOnTransfer: boolean
  externalTransferFailed: boolean
  sellReverted: boolean
}

// ============================================================================
// GraphQL Query Result Types
// ============================================================================
// These types correspond to the actual GraphQL queries defined in queries/

/**
 * Token Day Data - Historical data for a token over time
 * Used by GET_TOKEN_DAY_DATA_QUERY
 */
export interface TokenDayData {
  id: string
  date: number
  volumeUSD: number
  priceUSD: number
  totalValueLockedUSD: number
}

/**
 * Token Day Data Query Result
 * Query: GET_TOKEN_DAY_DATA_QUERY
 */
export interface GetTokenDayDataQuery {
  tokenDayDatas: TokenDayData[]
}

/**
 * Token TVL Query Result
 * Query: GET_TOKEN_TVL_QUERY
 */
export interface GetTokenTVLQuery {
  token: {
    id: string
    totalValueLockedUSD: number
    priceUSD: number
  }
}

/**
 * Token TVL with derivedETH for bundle-price conversion.
 * Query: GET_TOKEN_TVL_WITH_DERIVED_QUERY
 */
export interface GetTokenTVLWithDerivedQuery {
  token: {
    id: string
    totalValueLockedUSD?: string | number | null
    totalValueLocked?: string | number | null
    derivedETH?: string | number | null
  } | null
}

/**
 * Mainnet API: chains and DID ↔ non-EVM address mappings.
 * Query: GET_CHAINS_AND_DID_MAPPINGS_QUERY
 */
export interface GetChainsAndDidMappingsQuery {
  chains: Array<{
    id: string
    chainName?: string | null
    didToNonEvmAddress?: { id: string } | null
    nonEvmAddressToDid?: { id: string } | null
  }>
  didToNonEvmAddresses: Array<{
    id: string
    did?: string | null
    nonEvmAddress?: string | null
    chain?: { id: string } | null
  }>
}

/**
 * Get Latest Token Price Query Result
 * Query: GET_LATEST_TOKEN_PRICE_QUERY
 */
export interface GetLatestTokenPriceQuery {
  tokenDayDatas: Array<{
    id: string
    date: number
    priceUSD: number
  }>
}

/**
 * Full Token Query Result
 * Query: GET_TOKEN_QUERY
 */
export interface GetTokenQuery {
  token: {
    id: string
    symbol: string
    name: string
    decimals: number
    totalSupply: number
    priceUSD: number
    derivedETH: number
    totalValueLockedUSD: number
    volumeUSD: number
    feesUSD: number
  }
}

/**
 * Simple Token Query Result
 * Query: GET_TOKEN_SIMPLE_QUERY
 */
export interface GetTokenSimpleQuery {
  token: {
    id: string
    symbol: string
    name: string
    decimals: number
    priceUSD: number
    totalValueLockedUSD: number
  }
}

/**
 * Swappable Tokens Query Result
 * Query: GET_SWAPPABLE_TOKENS_QUERY
 */
export interface GetSwappableTokensQuery {
  tokens: Array<{
    id: string
    symbol: string
    name: string
    decimals: number
    totalValueLockedUSD: number
    volumeUSD: number
  }>
}

/**
 * Token Fee Data Query Result
 * Query: GET_TOKEN_FEEDATA_QUERY
 */
export interface GetTokenFeeDataQuery {
  feeData: {
    id: string
    sellFeeBps: number
    buyFeeBps: number
    feeTakenOnTransfer: boolean
    externalTransferFailed: boolean
    sellReverted: boolean
  }
}

// ============================================================================
// Transaction Types (for V3 swaps, mints, burns)
// ============================================================================

/**
 * Subgraph Transaction Reference
 */
export interface SubgraphTransaction {
  id: string
  timestamp: number
}

/**
 * Subgraph Pool Reference (for transactions)
 */
export interface SubgraphPoolReference {
  id: string
  token0: SubgraphToken
  token1: SubgraphToken
}

/**
 * Types for raw subgraph query results
 * These represent the raw data structures returned from GraphQL subgraph queries
 * before transformation to PoolTransaction types
 */
export type SubgraphSwapResult = Record<string, unknown> & {
  pair?: Record<string, unknown>
}

export type SubgraphMintResult = Record<string, unknown> & {
  pair?: Record<string, unknown>
}

export type SubgraphBurnResult = Record<string, unknown> & {
  pair?: Record<string, unknown>
}

/**
 * V3 Swap Query Result
 * Used by GET_TOKEN_V3_SWAPS_TOKEN0_QUERY and GET_TOKEN_V3_SWAPS_TOKEN1_QUERY
 */
export interface V3Swap {
  id: string
  transaction: SubgraphTransaction
  timestamp: number
  pool: SubgraphPoolReference
  amount0: string
  amount1: string
  amountUSD: string
  sender: string
  origin: string
}

/**
 * V3 Mint Query Result
 * Used by GET_TOKEN_V3_MINTS_TOKEN0_QUERY and GET_TOKEN_V3_MINTS_TOKEN1_QUERY
 */
export interface V3Mint {
  id: string
  transaction: SubgraphTransaction
  timestamp: number
  pool: SubgraphPoolReference
  amount0: string
  amount1: string
  amountUSD: string
  owner: string
  origin: string
}

/**
 * V3 Burn Query Result
 * Used by GET_TOKEN_V3_BURNS_TOKEN0_QUERY and GET_TOKEN_V3_BURNS_TOKEN1_QUERY
 */
export interface V3Burn {
  id: string
  transaction: SubgraphTransaction
  timestamp: number
  pool: SubgraphPoolReference
  amount0: string
  amount1: string
  amountUSD: string
  owner: string
  origin: string
}

/**
 * V3 Swaps Query Result
 */
export interface GetTokenV3SwapsToken0Query {
  swaps: V3Swap[]
}

export interface GetTokenV3SwapsToken1Query {
  swaps: V3Swap[]
}

/**
 * V3 Mints Query Result
 */
export interface GetTokenV3MintsToken0Query {
  mints: V3Mint[]
}

export interface GetTokenV3MintsToken1Query {
  mints: V3Mint[]
}

/**
 * V3 Burns Query Result
 */
export interface GetTokenV3BurnsToken0Query {
  burns: V3Burn[]
}

export interface GetTokenV3BurnsToken1Query {
  burns: V3Burn[]
}

// ============================================================================
// V2 Pair Types
// ============================================================================

/**
 * V2 Pair Query Result
 * Used by GET_TOKEN_V2_PAIRS_TOKEN0_QUERY and GET_TOKEN_V2_PAIRS_TOKEN1_QUERY
 */
export interface V2Pair {
  id: string
  reserveUSD: number
  volumeUSD: number
  txCount: number
  token0: TokenMetadata
  token1: TokenMetadata
}

export interface GetTokenV2PairsToken0Query {
  pairs: V2Pair[]
}

export interface GetTokenV2PairsToken1Query {
  pairs: V2Pair[]
}

// ============================================================================
// Protocol Volume Types
// ============================================================================
//
// These types are for subgraph queries (not frontend GraphQL API queries)
// They represent the structure of data returned from subgraph queries
// Used by protocolVolumeService.ts for direct subgraph queries
//
// NOTE: These types are kept here in graphql/types.ts as they are GraphQL query result types
// They are NOT part of the frontend GraphQL API types (which are in types/graphql.ts)
//
/**
 * V2 Protocol Day Data
 * Used by GET_V2_PROTOCOL_VOLUME_QUERY
 */
export interface V2ProtocolDayData {
  date: number
  dailyVolumeUSD: number
}

export interface GetV2ProtocolVolumeQuery {
  uniswapDayDatas: V2ProtocolDayData[]
}

/**
 * V3 Protocol Day Data
 * Used by GET_V3_PROTOCOL_VOLUME_QUERY
 */
export interface V3ProtocolDayData {
  date: number
  volumeUSD: number
}

export interface GetV3ProtocolVolumeQuery {
  uniswapDayDatas: V3ProtocolDayData[]
}

/**
 * V4 Protocol Day Data
 * Used by GET_V4_PROTOCOL_VOLUME_QUERY
 * Note: Currently uses the same schema as V3, but kept separate for future flexibility
 */
export interface V4ProtocolDayData {
  date: number
  volumeUSD: number
}

export interface GetV4ProtocolVolumeQuery {
  uniswapDayDatas: V4ProtocolDayData[]
}

/**
 * @deprecated Use V3ProtocolDayData or V4ProtocolDayData instead
 * Kept for backward compatibility
 */
export interface V3V4ProtocolDayData {
  date: number
  volumeUSD: number
}

/**
 * @deprecated Use GetV3ProtocolVolumeQuery or GetV4ProtocolVolumeQuery instead
 * Kept for backward compatibility
 */
export interface GetV3V4ProtocolVolumeQuery {
  uniswapDayDatas: V3V4ProtocolDayData[]
}

// ============================================================================
// Historical TVL Data Types (for local data storage)
// ============================================================================

/**
 * Historical TVL Point - Single data point for historical TVL
 * Used for storing historical TVL data in JSON files
 */
export interface HistoricalTVLPoint {
  timestamp: number
  value: number
  currency: Currency
}

/**
 * Historical TVL Data Structure
 * Format: { [chainId]: { [tokenAddress]: HistoricalTVLPoint[] } }
 * Used for storing historical TVL data in historicalTVL.json
 */
export interface HistoricalTVLData {
  /** JSON keys are stringified chainIds (e.g. "1"); keep string index for wire parity. */
  [chainId: string]: {
    [tokenAddress: string]: HistoricalTVLPoint[]
  }
}

/**
 * Local Token Data Structure (from localTokens.json)
 * Used for reading token information from local data source
 */
export interface LocalToken {
  id: string
  chainId: number
  chain: Chain
  address: string
  symbol: string
  name: string
  decimals: number
  totalSupply: number
  priceUSD: number
  derivedETH: number
  totalValueLockedUSD: number
  volumeUSD: number
  feesUSD: number
  market: {
    totalValueLocked: Amount
    totalValueLockedUSD: Amount
    volumeUSD: Amount
    priceUSD: Amount
    pricePercentChange24h: Amount
    pricePercentChange1h: Amount
    pricePercentChange1d: Amount
    pricePercentChange1w: Amount
    pricePercentChange1m: Amount
    pricePercentChange1y: Amount
  }
}

/**
 * Chain Statistics for reporting
 */
export interface ChainStatistics {
  tokens: number
  dataPoints: number
  volumeUSD: Amount
  volume24h: Amount
  volume30d: Amount
  volume1h: Amount
  volume1d: Amount
  volume1w: Amount
  volume1m: Amount
  volume1y: Amount
}

/**
 * Script Statistics for reporting
 */
export interface ScriptStatistics {
  processed: number
  updated: number
  skipped: number
  errors: number
  notFound: number // Tokens not found in subgraph
  subgraphErrors: number // Subgraph query errors
  totalTokens: number
  totalDataPoints: number
  averageDataPoints: number
  chainStats: Record<number, ChainStatistics>
}

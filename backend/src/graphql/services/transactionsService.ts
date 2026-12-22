/**
 * Transactions Service
 *
 * Unified service for fetching transactions with local-first data flow.
 * 1) Local: unifiedDataSource.transactions + localTransactions.json
 * 2) Subgraph fallback: only when local returns empty and useSubgraph is enabled
 */

import type { ApolloClient, NormalizedCacheObject } from '@apollo/client/core'
import { loadTransactionsConfig } from '../../services/config/transactionsConfig.js'
import { getLogger } from '../../utils/logger.js'
import { createChainApolloClient } from '../client.js'
import {
  GET_TOKEN_V2_PAIRS_TOKEN0_QUERY,
  GET_TOKEN_V2_PAIRS_TOKEN1_QUERY,
  GET_V2_PAIRS_SWAPS_BATCH_QUERY,
  GET_V2_PAIRS_MINTS_BATCH_QUERY,
  GET_V2_PAIRS_BURNS_BATCH_QUERY,
  GET_TOKEN_V3_SWAPS_TOKEN0_QUERY,
  GET_TOKEN_V3_SWAPS_TOKEN1_QUERY,
  GET_TOKEN_V3_MINTS_TOKEN0_QUERY,
  GET_TOKEN_V3_MINTS_TOKEN1_QUERY,
  GET_TOKEN_V3_BURNS_TOKEN0_QUERY,
  GET_TOKEN_V3_BURNS_TOKEN1_QUERY,
  GET_TOKEN_V4_SWAPS_TOKEN0_QUERY,
  GET_TOKEN_V4_SWAPS_TOKEN1_QUERY,
  GET_TOKEN_V4_MODIFY_LIQUIDITY_TOKEN0_QUERY,
  GET_TOKEN_V4_MODIFY_LIQUIDITY_TOKEN1_QUERY,
} from '../queries/tokenQueries.js'
// ✅ 完全基于 GraphQL Schema 的类型定义
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
// Import types and enums from frontend generated types for consistency
import type { Chain } from '../../types/chain.js'
import type { ProtocolVersion, PoolTransactionType, Currency } from '../../types/graphql.js'
// Import enums from re-export file to ensure runtime availability
import {
  ProtocolVersion as ProtocolVersionEnum,
  PoolTransactionType as PoolTransactionTypeEnum,
  Currency as CurrencyEnum,
  GraphQLTypename,
} from '../../types/graphql.js'
// Import data source types
import type { LocalTransactionDataSource } from '../../types/dataSource.types.js'
import { filterSortAndTake } from '../utils/poolTransactionCursor.js'
// Disabled import due to missing module
// import type { V2PairSwapFromSubgraph } from '../../subgraph-types/generated/v2PairSwaps.graphql.ts'
// import type { V2PairFromSubgraph } from '../../subgraph-types/generated/v2Pairs.graphql.ts'

export interface TransactionOptions {
  first: number
  timestampCursor?: number
  orderBy?: string
  asc?: boolean
  after?: string
}

/**
 * ✅ Subgraph 数据类型定义 - 基于实际的 subgraph 查询结构
 */

// Token 数据结构（从 subgraph 返回）
export interface SubgraphToken {
  id?: string
  symbol?: string | null
  name?: string | null
  decimals?: number | string | null
}

// Pair/Pool 数据结构（从 subgraph 返回）
export interface SubgraphPairOrPool {
  id?: string
  token0?: SubgraphToken
  token1?: SubgraphToken
}

// Transaction 基础结构（从 subgraph 返回）
export interface SubgraphTransaction {
  id?: string
}

// V2 Swap 数据结构（从 subgraph 返回）
export interface SubgraphV2Swap {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  amount0In?: number | string | null
  amount0Out?: number | string | null
  amount1In?: number | string | null
  amount1Out?: number | string | null
  amountUSD?: number | string | null
  from?: string | null
  sender?: string | null
  pair?: SubgraphPairOrPool | null
}

// V2 Mint 数据结构（从 subgraph 返回）
export interface SubgraphV2Mint {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  to?: string | null
  sender?: string | null
  pair?: SubgraphPairOrPool | null
}

// V2 Burn 数据结构（从 subgraph 返回）
export interface SubgraphV2Burn {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  to?: string | null
  sender?: string | null
  pair?: SubgraphPairOrPool | null
}

// V3/V4 Swap 数据结构（从 subgraph 返回）
export interface SubgraphV3V4Swap {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  origin?: string | null
  sender?: string | null
  pool?: SubgraphPairOrPool | null
}

// V3 Mint 数据结构（从 subgraph 返回）
export interface SubgraphV3Mint {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  owner?: string | null
  origin?: string | null
  pool?: SubgraphPairOrPool | null
}

// V3 Burn 数据结构（从 subgraph 返回）
export interface SubgraphV3Burn {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  owner?: string | null
  origin?: string | null
  pool?: SubgraphPairOrPool | null
}

// V4 ModifyLiquidity 数据结构（从 subgraph 返回）
export interface SubgraphV4ModifyLiquidity {
  id: string
  transaction?: SubgraphTransaction | null
  timestamp?: number | string | null
  amount?: number | string | bigint | null
  amount0?: number | string | null
  amount1?: number | string | null
  amountUSD?: number | string | null
  origin?: string | null
  sender?: string | null
  pool?: SubgraphPairOrPool | null
}

// 本地数据源交易数据结构
export interface LocalTransaction {
  id?: string
  hash?: string
  transactionHash?: string
  logIndex?: number
  timestamp?: number
  blockTimestamp?: number
  type?: PoolTransactionType | string
  amountUSD?: number | string
  usdValue?: number | string
  account?: string
  from?: string
  sender?: string
  token0?: SubgraphToken & { address?: string }
  token1?: SubgraphToken & { address?: string }
  token0Address?: string
  token0Symbol?: string
  token0Name?: string
  token0Decimals?: number | string
  token1Address?: string
  token1Symbol?: string
  token1Name?: string
  token1Decimals?: number | string
  token0Quantity?: string
  token1Quantity?: string
  amount0?: number | string
  amount1?: number | string
}

// Apollo Client 查询结果数据结构（简化版本，只包含我们需要的字段）
export interface ApolloQueryResult<T = unknown> {
  data?: T
  loading?: boolean
  networkStatus?: number
}

// 带数据的查询结果（用于 extractFulfilledResults）
// 兼容 Apollo Query Result 结构
export interface QueryResultWithData {
  data: Record<string, unknown>
  loading?: boolean
  networkStatus?: number
}

/**
 * ✅ PoolTransaction 类型 - 完全基于 GraphQL schema: type PoolTransaction
 *
 * 使用 GraphQL schema 生成的类型，确保与 schema 完全匹配
 */
export type PoolTransaction = ResolversParentTypes['PoolTransaction']

/**
 * ✅ 创建 Amount 对象 - 完全基于 GraphQL schema: type Amount
 */
function createAmount(value: number, currency: Currency = CurrencyEnum.Usd): ResolversParentTypes['Amount'] {
  return {
    id: `amount-${value}-${currency}`,
    value,
    currency,
    __typename: GraphQLTypename.Amount,
  }
}

/**
 * ✅ 创建 Token 对象 - 完全基于 GraphQL schema: type Token
 */
function createToken(
  id: string,
  chain: Chain,
  address: string,
  symbol?: string | null,
  name?: string | null,
  decimals?: number | null
): ResolversParentTypes['Token'] {
  return {
    id,
    chain,
    address: address || undefined,
    symbol: symbol ?? undefined,
    name: name ?? undefined,
    decimals: decimals ?? undefined,
    __typename: GraphQLTypename.Token,
  }
}

/**
 * ✅ 从 LocalTransactionDataSource 获取 token0Quantity
 * 根据交易类型和协议版本，从不同字段计算或获取
 */
function getToken0Quantity(tx: LocalTransactionDataSource): string {
  // 优先使用 token0Quantity 字段（如果存在）
  if (tx.token0Quantity !== undefined && tx.token0Quantity !== null) {
    return String(tx.token0Quantity)
  }

  // 根据协议版本和交易类型计算
  const protocolVersion = tx.protocolVersion || tx.version || tx.protocol

  if (protocolVersion === 'V2') {
    // V2 Swap: 使用 amount0In - amount0Out
    if (tx.type === 'SWAP' || tx.type === 'Swap') {
      const amount0In = parseFloat(String(tx.amount0In || '0'))
      const amount0Out = parseFloat(String(tx.amount0Out || '0'))
      const netAmount0 = (amount0In - amount0Out).toString()
      return netAmount0 !== '0' ? netAmount0 : '0'
    }
    // V2 Mint/Burn: 使用 amount0
    if (tx.amount0 !== undefined && tx.amount0 !== null) {
      return String(tx.amount0)
    }
  } else {
    // V3/V4: 使用 amount0 或 token0Quantity
    if (tx.amount0 !== undefined && tx.amount0 !== null) {
      return String(tx.amount0)
    }
  }

  return '0'
}

/**
 * ✅ 从 LocalTransactionDataSource 获取 token1Quantity
 * 根据交易类型和协议版本，从不同字段计算或获取
 */
function getToken1Quantity(tx: LocalTransactionDataSource): string {
  // 优先使用 token1Quantity 字段（如果存在）
  if (tx.token1Quantity !== undefined && tx.token1Quantity !== null) {
    return String(tx.token1Quantity)
  }

  // 根据协议版本和交易类型计算
  const protocolVersion = tx.protocolVersion || tx.version || tx.protocol

  if (protocolVersion === 'V2') {
    // V2 Swap: 使用 amount1In - amount1Out
    if (tx.type === 'SWAP' || tx.type === 'Swap') {
      const amount1In = parseFloat(String(tx.amount1In || '0'))
      const amount1Out = parseFloat(String(tx.amount1Out || '0'))
      const netAmount1 = (amount1In - amount1Out).toString()
      return netAmount1 !== '0' ? netAmount1 : '0'
    }
    // V2 Mint/Burn: 使用 amount1
    if (tx.amount1 !== undefined && tx.amount1 !== null) {
      return String(tx.amount1)
    }
  } else {
    // V3/V4: 使用 amount1 或 token1Quantity
    if (tx.amount1 !== undefined && tx.amount1 !== null) {
      return String(tx.amount1)
    }
  }

  return '0'
}

/**
 * Transform V2 swap data to PoolTransaction
 */
export function transformV2Swap(swap: SubgraphV2Swap, chain: Chain, pairData?: SubgraphPairOrPool): PoolTransaction {
  // V2 swaps have amount0In/amount0Out and amount1In/amount1Out
  // Net amount = In - Out (positive means token went in, negative means token went out)
  const amount0In = parseFloat(swap.amount0In?.toString() || '0')
  const amount0Out = parseFloat(swap.amount0Out?.toString() || '0')
  const amount1In = parseFloat(swap.amount1In?.toString() || '0')
  const amount1Out = parseFloat(swap.amount1Out?.toString() || '0')

  const amount0 = (amount0In - amount0Out).toString()
  const amount1 = (amount1In - amount1Out).toString()

  const pair = swap.pair || pairData
  const token0 = pair?.token0 || {}
  const token1 = pair?.token1 || {}

  // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
  const token0Id = token0.id?.toLowerCase() || ''
  const token1Id = token1.id?.toLowerCase() || ''

  return {
    id: swap.id,
    chain,
    protocolVersion: ProtocolVersionEnum.V2,
    type: PoolTransactionTypeEnum.Swap,
    hash: swap.transaction?.id || '',
    timestamp: parseInt(swap.timestamp?.toString() || '0'),
    usdValue: createAmount(parseFloat(swap.amountUSD?.toString() || '0'), CurrencyEnum.Usd),
    account: swap.from || swap.sender || '',
    token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ? parseInt(token0.decimals.toString()) : null),
    token0Quantity: amount0 || '0',
    token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ? parseInt(token1.decimals.toString()) : null),
    token1Quantity: amount1 || '0',
    __typename: GraphQLTypename.PoolTransaction,
  }
}

/**
 * Transform V2 mint data to PoolTransaction
 */
export function transformV2Mint(mint: SubgraphV2Mint, chain: Chain, pairData?: SubgraphPairOrPool): PoolTransaction {
  const pair = mint.pair || pairData
  const token0 = pair?.token0 || {}
  const token1 = pair?.token1 || {}

  // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
  const token0Id = token0.id?.toLowerCase() || ''
  const token1Id = token1.id?.toLowerCase() || ''

  return {
    id: mint.id,
    chain,
    protocolVersion: ProtocolVersionEnum.V2,
    type: PoolTransactionTypeEnum.Add,
    hash: mint.transaction?.id || '',
    timestamp: parseInt(mint.timestamp?.toString() || '0'),
    usdValue: createAmount(parseFloat(mint.amountUSD?.toString() || '0'), CurrencyEnum.Usd),
    account: mint.to || mint.sender || '',
    token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ? parseInt(token0.decimals.toString()) : null),
    token0Quantity: mint.amount0?.toString() || '0',
    token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ? parseInt(token1.decimals.toString()) : null),
    token1Quantity: mint.amount1?.toString() || '0',
    __typename: GraphQLTypename.PoolTransaction,
  }
}

/**
 * Transform V2 burn data to PoolTransaction
 */
export function transformV2Burn(burn: SubgraphV2Burn, chain: Chain, pairData?: SubgraphPairOrPool): PoolTransaction {
  const pair = burn.pair || pairData
  const token0 = pair?.token0 || {}
  const token1 = pair?.token1 || {}

  // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
  const token0Id = token0.id?.toLowerCase() || ''
  const token1Id = token1.id?.toLowerCase() || ''

  return {
    id: burn.id,
    chain,
    protocolVersion: ProtocolVersionEnum.V2,
    type: PoolTransactionTypeEnum.Remove,
    hash: burn.transaction?.id || '',
    timestamp: parseInt(burn.timestamp?.toString() || '0'),
    usdValue: createAmount(parseFloat(burn.amountUSD?.toString() || '0'), CurrencyEnum.Usd),
    account: burn.to || burn.sender || '',
    token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ? parseInt(token0.decimals.toString()) : null),
    token0Quantity: burn.amount0?.toString() || '0',
    token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ? parseInt(token1.decimals.toString()) : null),
    token1Quantity: burn.amount1?.toString() || '0',
    __typename: GraphQLTypename.PoolTransaction,
  }
}

/**
 * Transform V3/V4 swap data to PoolTransaction
 */
export function transformV3V4Swap(
  swap: SubgraphV3V4Swap,
  chain: Chain,
  protocolVersion: ProtocolVersion
): PoolTransaction {
  const pool = swap.pool || {}
  const token0 = pool.token0 || {}
  const token1 = pool.token1 || {}

  // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
  const token0Id = token0.id?.toLowerCase() || ''
  const token1Id = token1.id?.toLowerCase() || ''

  return {
    id: swap.id,
    chain,
    protocolVersion,
    type: PoolTransactionTypeEnum.Swap,
    hash: swap.transaction?.id || '',
    timestamp: parseInt(swap.timestamp?.toString() || '0'),
    usdValue: createAmount(parseFloat(swap.amountUSD?.toString() || '0'), CurrencyEnum.Usd),
    account: swap.origin || swap.sender || '',
    token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ? parseInt(token0.decimals.toString()) : null),
    token0Quantity: swap.amount0?.toString() || '0',
    token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ? parseInt(token1.decimals.toString()) : null),
    token1Quantity: swap.amount1?.toString() || '0',
    __typename: GraphQLTypename.PoolTransaction,
  }
}

/**
 * Transform V3 mint data to PoolTransaction
 */
export function transformV3Mint(mint: SubgraphV3Mint, chain: Chain): PoolTransaction {
  const pool = mint.pool || {}
  const token0 = pool.token0 || {}
  const token1 = pool.token1 || {}

  // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
  const token0Id = token0.id?.toLowerCase() || ''
  const token1Id = token1.id?.toLowerCase() || ''

  return {
    id: mint.id,
    chain,
    protocolVersion: ProtocolVersionEnum.V3,
    type: PoolTransactionTypeEnum.Add,
    hash: mint.transaction?.id || '',
    timestamp: parseInt(mint.timestamp?.toString() || '0'),
    usdValue: createAmount(parseFloat(mint.amountUSD?.toString() || '0'), CurrencyEnum.Usd),
    account: mint.owner || mint.origin || '',
    token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ? parseInt(token0.decimals.toString()) : null),
    token0Quantity: mint.amount0?.toString() || '0',
    token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ? parseInt(token1.decimals.toString()) : null),
    token1Quantity: mint.amount1?.toString() || '0',
    __typename: GraphQLTypename.PoolTransaction,
  }
}

/**
 * Transform V3 burn data to PoolTransaction
 */
export function transformV3Burn(burn: SubgraphV3Burn, chain: Chain): PoolTransaction {
  const pool = burn.pool || {}
  const token0 = pool.token0 || {}
  const token1 = pool.token1 || {}

  // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
  const token0Id = token0.id?.toLowerCase() || ''
  const token1Id = token1.id?.toLowerCase() || ''

  return {
    id: burn.id,
    chain,
    protocolVersion: ProtocolVersionEnum.V3,
    type: PoolTransactionTypeEnum.Remove,
    hash: burn.transaction?.id || '',
    timestamp: parseInt(burn.timestamp?.toString() || '0'),
    usdValue: createAmount(parseFloat(burn.amountUSD?.toString() || '0'), CurrencyEnum.Usd),
    account: burn.owner || burn.origin || '',
    token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ? parseInt(token0.decimals.toString()) : null),
    token0Quantity: burn.amount0?.toString() || '0',
    token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ? parseInt(token1.decimals.toString()) : null),
    token1Quantity: burn.amount1?.toString() || '0',
    __typename: GraphQLTypename.PoolTransaction,
  }
}

/**
 * Transform V4 modifyLiquidity data to PoolTransaction
 * V4 uses modifyLiquidity events for both ADD and REMOVE
 */
export function transformV4ModifyLiquidity(modifyLiquidity: SubgraphV4ModifyLiquidity, chain: Chain): PoolTransaction {
  const pool = modifyLiquidity.pool || {}
  const token0 = pool.token0 || {}
  const token1 = pool.token1 || {}

  // Determine type based on amount sign (positive = ADD, negative = REMOVE)
  // V4 modifyLiquidity uses 'amount' field to determine if it's ADD or REMOVE
  const amount = modifyLiquidity.amount ? BigInt(modifyLiquidity.amount.toString()) : 0n
  const type: PoolTransactionType = amount > 0n ? PoolTransactionTypeEnum.Add : PoolTransactionTypeEnum.Remove

  // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
  const token0Id = token0.id?.toLowerCase() || ''
  const token1Id = token1.id?.toLowerCase() || ''

  return {
    id: modifyLiquidity.id,
    chain,
    protocolVersion: ProtocolVersionEnum.V4,
    type,
    hash: modifyLiquidity.transaction?.id || '',
    timestamp: parseInt(modifyLiquidity.timestamp?.toString() || '0'),
    usdValue: createAmount(parseFloat(modifyLiquidity.amountUSD?.toString() || '0'), CurrencyEnum.Usd),
    account: modifyLiquidity.origin || modifyLiquidity.sender || '',
    token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ? parseInt(token0.decimals.toString()) : null),
    token0Quantity: modifyLiquidity.amount0?.toString() || '0',
    token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ? parseInt(token1.decimals.toString()) : null),
    token1Quantity: modifyLiquidity.amount1?.toString() || '0',
    __typename: GraphQLTypename.PoolTransaction,
  }
}

/**
 * Helper function to check if an error is a network/subgraph error
 * These errors are expected in fallback scenarios and should not be logged
 */
function isNetworkError(error: unknown): boolean {
  const errorMessage = error instanceof Error ? error.message : String(error)
  return (
    errorMessage.includes('fetch failed') ||
    errorMessage.includes('ECONNREFUSED') ||
    errorMessage.includes('timeout') ||
    errorMessage.includes('NetworkError') ||
    errorMessage.includes('Failed to fetch')
  )
}

/**
 * Helper function to extract error message from a rejected promise result
 */
function getErrorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason)
}

/**
 * Helper function to extract fulfilled results from Promise.allSettled
 * Returns an array of results, using defaultData for rejected promises
 */
function extractFulfilledResults<T extends { data?: unknown; loading?: boolean; networkStatus?: number }>(
  results: PromiseSettledResult<T>[],
  defaultData: T
): T[] {
  return results.map((result) =>
    result.status === 'fulfilled' ? result.value : defaultData
  )
}

/**
 * Fetch V2 token transactions
 */
async function fetchV2TokenTransactions(
  chainClient: ApolloClient<NormalizedCacheObject>,
  tokenAddress: string,
  chain: Chain,
  options: TransactionOptions
): Promise<PoolTransaction[]> {
  const { first, timestampCursor } = options
  const timestampFilter = timestampCursor || 9999999999
  const fetchLimit = first * 3 // Fetch more to account for filtering and merging

  // Step 1: Get pairs where this token is token0 or token1
  // Limit to top pairs by TVL (reserveUSD) to prioritize valuable pairs
  const maxPairsToFetch = 30 // Only query top 30 pairs by TVL
  const pairsResults = await Promise.allSettled([
    chainClient.query({
      query: GET_TOKEN_V2_PAIRS_TOKEN0_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: maxPairsToFetch,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V2_PAIRS_TOKEN1_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: maxPairsToFetch,
      },
      fetchPolicy: 'network-only',
    }),
  ])

  // Handle errors gracefully - log but continue with successful results
  let hasNonNetworkErrors = false
  pairsResults.forEach((result, index) => {
    if (result.status === 'rejected') {
      // Only log if it's not a network/subgraph issue (which is expected in some cases)
      if (!isNetworkError(result.reason)) {
        hasNonNetworkErrors = true
        getLogger().debug('TransactionsService.fetchV2TokenTransactions: Failed to fetch pairs', {
          tokenAddress,
          chain,
          queryType: index === 0 ? 'token0' : 'token1',
          error: getErrorMessage(result.reason),
        })
      }
    }
  })

  const pairsToken0Result = pairsResults[0].status === 'fulfilled' ? pairsResults[0].value : { data: { pairs: [] } }
  const pairsToken1Result = pairsResults[1].status === 'fulfilled' ? pairsResults[1].value : { data: { pairs: [] } }

  const pairs = [
    ...(pairsToken0Result.data?.pairs || []),
    ...(pairsToken1Result.data?.pairs || []),
  ]

  if (pairs.length === 0) {
    // Only log if we had non-network errors (network errors are expected fallback scenarios)
    if (hasNonNetworkErrors) {
      getLogger().debug('TransactionsService.fetchV2TokenTransactions: No pairs found (subgraph query failed)', {
        tokenAddress,
        chain,
      })
    }
    // Don't log if it's just network errors or no data - these are expected scenarios
    return []
  }

  // ✅ Remove duplicate pairs and create a map for quick lookup
  // pairs 来自 subgraph 查询，类型为 SubgraphPairOrPool[]
  const uniquePairsMap = new Map<string, SubgraphPairOrPool>()
  pairs.forEach((pair: SubgraphPairOrPool) => {
    if (pair.id && !uniquePairsMap.has(pair.id)) {
      uniquePairsMap.set(pair.id, pair)
    }
  })
  const uniquePairs = Array.from(uniquePairsMap.values())

  // Step 2: Batch query transactions for all pairs using _in operator
  const timestampFilterInt = parseInt(timestampFilter.toString())
  const pairIds = uniquePairs.map((pair: SubgraphPairOrPool) => pair.id).filter((id): id is string => !!id)

  // ✅ Create a map of pair ID to pair data for quick lookup during transformation
  const pairDataMap = new Map<string, SubgraphPairOrPool>()
  uniquePairs.forEach((pair: SubgraphPairOrPool) => {
    if (pair.id) {
      pairDataMap.set(pair.id, pair)
    }
  })

  // Batch query all swaps, mints, and burns in parallel
  // Use allSettled to handle partial failures gracefully
  const transactionsResults = await Promise.allSettled([
    chainClient.query({
      query: GET_V2_PAIRS_SWAPS_BATCH_QUERY,
      variables: {
        pairIds,
        first: fetchLimit,
        timestampCursor: timestampFilterInt,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_V2_PAIRS_MINTS_BATCH_QUERY,
      variables: {
        pairIds,
        first: fetchLimit,
        timestampCursor: timestampFilterInt,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_V2_PAIRS_BURNS_BATCH_QUERY,
      variables: {
        pairIds,
        first: fetchLimit,
        timestampCursor: timestampFilterInt,
      },
      fetchPolicy: 'network-only',
    }),
  ])

  // Handle errors gracefully - log but continue with successful results
  transactionsResults.forEach((result, index) => {
    if (result.status === 'rejected') {
      // Only log non-network errors, as network errors are expected fallback scenarios
      if (!isNetworkError(result.reason)) {
        getLogger().debug('TransactionsService.fetchV2TokenTransactions: Failed to fetch transactions', {
          tokenAddress,
          chain,
          transactionType: index === 0 ? 'swaps' : index === 1 ? 'mints' : 'burns',
          error: getErrorMessage(result.reason),
        })
      }
    }
  })

  const swapsResult = transactionsResults[0].status === 'fulfilled' ? transactionsResults[0].value : { data: {} }
  const mintsResult = transactionsResults[1].status === 'fulfilled' ? transactionsResults[1].value : { data: {} }
  const burnsResult = transactionsResults[2].status === 'fulfilled' ? transactionsResults[2].value : { data: {} }

  // Extract transactions and enrich with pair data
  const swaps = ((swapsResult.data?.swaps as SubgraphV2Swap[]) || []).map((swap: SubgraphV2Swap) => {
    const pairId = swap.pair?.id || ''
    const pairFromMap = pairId ? pairDataMap.get(pairId) : undefined
    const pair = pairFromMap || swap.pair || undefined
    return transformV2Swap(swap, chain, pair)
  })

  const mints = ((mintsResult.data?.mints as SubgraphV2Mint[]) || []).map((mint: SubgraphV2Mint) => {
    const pairId = mint.pair?.id || ''
    const pairFromMap = pairId ? pairDataMap.get(pairId) : undefined
    const pair = pairFromMap || mint.pair || undefined
    return transformV2Mint(mint, chain, pair)
  })

  const burns = ((burnsResult.data?.burns as SubgraphV2Burn[]) || []).map((burn: SubgraphV2Burn) => {
    const pairId = burn.pair?.id || ''
    const pairFromMap = pairId ? pairDataMap.get(pairId) : undefined
    const pair = pairFromMap || burn.pair || undefined
    return transformV2Burn(burn, chain, pair)
  })

  return [...swaps, ...mints, ...burns]
}

/**
 * Fetch V3 token transactions
 */
async function fetchV3TokenTransactions(
  chainClient: ApolloClient<NormalizedCacheObject>,
  tokenAddress: string,
  chain: Chain,
  options: TransactionOptions
): Promise<PoolTransaction[]> {
  const { first, timestampCursor } = options
  const timestampFilter = timestampCursor || 9999999999
  const fetchLimit = first * 2 // Fetch more to account for filtering and merging

  // Fetch all transaction types in parallel (for both token0 and token1 positions)
  // Use allSettled to handle partial failures gracefully
  const v3Results = await Promise.allSettled([
    chainClient.query({
      query: GET_TOKEN_V3_SWAPS_TOKEN0_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V3_SWAPS_TOKEN1_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V3_MINTS_TOKEN0_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V3_MINTS_TOKEN1_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V3_BURNS_TOKEN0_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V3_BURNS_TOKEN1_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
  ])

  // Handle errors gracefully - log but continue with successful results
  v3Results.forEach((result, index) => {
    if (result.status === 'rejected') {
      const queryTypes = ['swapsToken0', 'swapsToken1', 'mintsToken0', 'mintsToken1', 'burnsToken0', 'burnsToken1']
      // Only log non-network errors, as network errors are expected fallback scenarios
      if (!isNetworkError(result.reason)) {
        getLogger().debug('TransactionsService.fetchV3TokenTransactions: Failed to fetch transactions', {
          tokenAddress,
          chain,
          queryType: queryTypes[index],
          error: getErrorMessage(result.reason),
        })
      }
    }
  })

  const defaultResult = {
    data: { swaps: [] as SubgraphV3V4Swap[], mints: [] as SubgraphV3Mint[], burns: [] as SubgraphV3Burn[] },
    loading: false,
    networkStatus: 7,
  } as const
  const [swapsToken0Result, swapsToken1Result, mintsToken0Result, mintsToken1Result, burnsToken0Result, burnsToken1Result] =
    extractFulfilledResults(v3Results, defaultResult)

  const swaps = [
    ...((swapsToken0Result.data?.swaps as SubgraphV3V4Swap[]) || []),
    ...((swapsToken1Result.data?.swaps as SubgraphV3V4Swap[]) || []),
  ].map((swap: SubgraphV3V4Swap) => transformV3V4Swap(swap, chain, ProtocolVersionEnum.V3))

  const mints = [
    ...((mintsToken0Result.data?.mints as SubgraphV3Mint[]) || []),
    ...((mintsToken1Result.data?.mints as SubgraphV3Mint[]) || []),
  ].map((mint: SubgraphV3Mint) => transformV3Mint(mint, chain))

  const burns = [
    ...((burnsToken0Result.data?.burns as SubgraphV3Burn[]) || []),
    ...((burnsToken1Result.data?.burns as SubgraphV3Burn[]) || []),
  ].map((burn: SubgraphV3Burn) => transformV3Burn(burn, chain))

  return [...swaps, ...mints, ...burns]
}

/**
 * Fetch V4 token transactions
 */
async function fetchV4TokenTransactions(
  chainClient: ApolloClient<NormalizedCacheObject>,
  tokenAddress: string,
  chain: Chain,
  options: TransactionOptions
): Promise<PoolTransaction[]> {
  const { first, timestampCursor } = options
  const timestampFilter = timestampCursor || 9999999999
  const fetchLimit = first * 2 // Fetch more to account for filtering and merging

  // Fetch all transaction types in parallel (for both token0 and token1 positions)
  // Use allSettled to handle partial failures gracefully
  const v4Results = await Promise.allSettled([
    chainClient.query({
      query: GET_TOKEN_V4_SWAPS_TOKEN0_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V4_SWAPS_TOKEN1_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V4_MODIFY_LIQUIDITY_TOKEN0_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_TOKEN_V4_MODIFY_LIQUIDITY_TOKEN1_QUERY,
      variables: {
        tokenId: tokenAddress.toLowerCase(),
        first: fetchLimit,
        timestampCursor: timestampFilter,
      },
      fetchPolicy: 'network-only',
    }),
  ])

  // Handle errors gracefully - log but continue with successful results
  v4Results.forEach((result, index) => {
    if (result.status === 'rejected') {
      const queryTypes = ['swapsToken0', 'swapsToken1', 'modifyLiquidityToken0', 'modifyLiquidityToken1']
      // Only log non-network errors, as network errors are expected fallback scenarios
      if (!isNetworkError(result.reason)) {
        getLogger().debug('TransactionsService.fetchV4TokenTransactions: Failed to fetch transactions', {
          tokenAddress,
          chain,
          queryType: queryTypes[index],
          error: getErrorMessage(result.reason),
        })
      }
    }
  })

  const defaultResult = {
    data: { swaps: [] as SubgraphV3V4Swap[], modifyLiquiditys: [] as SubgraphV4ModifyLiquidity[] },
    loading: false,
    networkStatus: 7,
  } as const
  const [swapsToken0Result, swapsToken1Result, modifyLiquidityToken0Result, modifyLiquidityToken1Result] =
    extractFulfilledResults(v4Results, defaultResult)

  const swaps = [
    ...((swapsToken0Result.data?.swaps as SubgraphV3V4Swap[]) || []),
    ...((swapsToken1Result.data?.swaps as SubgraphV3V4Swap[]) || []),
  ].map((swap: SubgraphV3V4Swap) => transformV3V4Swap(swap, chain, ProtocolVersionEnum.V4))

  const modifyLiquiditys = [
    ...((modifyLiquidityToken0Result.data?.modifyLiquiditys as SubgraphV4ModifyLiquidity[]) || []),
    ...((modifyLiquidityToken1Result.data?.modifyLiquiditys as SubgraphV4ModifyLiquidity[]) || []),
  ].map((modifyLiquidity: SubgraphV4ModifyLiquidity) => transformV4ModifyLiquidity(modifyLiquidity, chain))

  return [...swaps, ...modifyLiquiditys]
}

/**
 * Deduplicate, sort, and limit transactions
 */
function processTransactions(
  transactions: PoolTransaction[],
  options: TransactionOptions
): PoolTransaction[] {
  const { first, timestampCursor, orderBy, asc, after } = options

  // Remove duplicates (same transaction ID)
  const uniqueTransactions = Array.from(
    new Map(transactions.map((tx) => [tx.id, tx])).values()
  )

  let filtered = uniqueTransactions
  if (timestampCursor !== undefined) {
    filtered = filtered.filter((tx) => tx.timestamp < timestampCursor)
  }

  if (orderBy) {
    return filterSortAndTake(filtered, orderBy, asc ?? false, after ?? undefined, first)
  }

  // Legacy: sort by timestamp desc and limit
  return filtered
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, first)
}

/**
 * Get transactions for a token by protocol version
 */
/**
 * Fetch transactions from local data source (primary)
 * Uses unifiedDataSource.transactions + localTransactions.json via getLocalTransactionsByChainAndVersion
 */
async function fetchTransactionsFromLocalData(
  chain: Chain,
  tokenAddress: string,
  protocolVersion: ProtocolVersion,
  options: TransactionOptions
): Promise<PoolTransaction[]> {
  try {
    const { getLocalDataSourceApi, getLocalTransactionsByChainAndVersion } = await import('./localDataService.js')
    const txType = protocolVersion === 'V2' ? 'v2Transactions' : protocolVersion === 'V3' ? 'v3Transactions' : 'v4Transactions'
    const raw = getLocalDataSourceApi().getDataSource(txType, chain)
    const localTransactions: LocalTransactionDataSource[] = Array.isArray(raw) ? (raw as LocalTransactionDataSource[]) : getLocalTransactionsByChainAndVersion(chain, protocolVersion)

    if (localTransactions.length === 0) {
      return []
    }

    const lowerAddress = tokenAddress.toLowerCase()

    // ✅ Filter transactions for this token (match by token0/token1 address or id like "chainId:address")
    const tokenTransactions = localTransactions.filter((tx: LocalTransactionDataSource) => {
      const addr0 = tx.token0?.address?.toLowerCase() || (tx.token0?.id && tx.token0.id.includes(':') ? tx.token0.id.split(':')[1]?.toLowerCase() : tx.token0?.id?.toLowerCase()) || ''
      const addr1 = tx.token1?.address?.toLowerCase() || (tx.token1?.id && tx.token1.id.includes(':') ? tx.token1.id.split(':')[1]?.toLowerCase() : tx.token1?.id?.toLowerCase()) || ''
      return addr0 === lowerAddress || addr1 === lowerAddress
    })

    // Apply timestamp filter if provided (older transactions: timestamp < cursor)
    let filteredTransactions = tokenTransactions
    if (options.timestampCursor !== undefined && options.timestampCursor !== null) {
      filteredTransactions = tokenTransactions.filter((tx: LocalTransactionDataSource) => {
        const txTimestamp = tx.timestamp || 0
        return txTimestamp < options.timestampCursor!
      })
    }

    // Limit results (fetch more when after cursor for sort-based pagination)
    const limit = options.first
    const limitedTransactions = filteredTransactions.slice(0, limit)

    // ✅ 转换为 GraphQL schema 类型（完全基于 GraphQL schema）
    // 处理 LocalTransactionDataSource 的 usdValue 可能是 Amount 类型的情况
    const transformedTransactions: PoolTransaction[] = limitedTransactions.map((tx: LocalTransactionDataSource) => {
      const token0 = tx.token0 || {}
      const token1 = tx.token1 || {}

      const token0Id = token0.address || token0.id || ''
      const token1Id = token1.address || token1.id || ''

      // 处理 usdValue 可能是 Amount 类型的情况
      const usdValueStr = typeof tx.usdValue === 'object' && tx.usdValue !== null && 'value' in tx.usdValue
        ? String(tx.usdValue.value)
        : tx.amountUSD?.toString() || '0'

      // ✅ 计算 token0Quantity 和 token1Quantity
      // 根据交易类型和协议版本，从不同字段获取或计算数量
      const token0Quantity = getToken0Quantity(tx)
      const token1Quantity = getToken1Quantity(tx)

      return {
        id: tx.id || `${tx.hash || tx.transactionHash || ''}-0`,
        chain,
        protocolVersion,
        type: (tx.type || PoolTransactionTypeEnum.Swap) as PoolTransactionType,
        hash: tx.hash || tx.transactionHash || '',
        timestamp: tx.timestamp || 0,
        usdValue: createAmount(parseFloat(usdValueStr), CurrencyEnum.Usd),
        account: tx.account || tx.from || tx.sender || '',
        token0: createToken(token0Id, chain, token0Id, token0.symbol, token0.name, token0.decimals ?? null),
        token0Quantity,
        token1: createToken(token1Id, chain, token1Id, token1.symbol, token1.name, token1.decimals ?? null),
        token1Quantity,
        __typename: GraphQLTypename.PoolTransaction,
      }
    })

    getLogger().debug('TransactionsService: Fetched transactions from local data source', {
      chain,
      tokenAddress: lowerAddress,
      protocolVersion,
      total: tokenTransactions.length,
      returned: transformedTransactions.length,
    })

    return transformedTransactions
  } catch (error) {
    getLogger().debug('TransactionsService: Error fetching transactions from local data source', {
      error: error instanceof Error ? error.message : String(error),
      chain,
      tokenAddress,
      protocolVersion,
    })
    return []
  }
}

export async function getTokenTransactions(
  chain: Chain,
  tokenAddress: string,
  protocolVersion: ProtocolVersion,
  options: TransactionOptions,
  clientOptions?: import('../chainApolloClientOptionsFromContext.js').ChainApolloClientOptions
): Promise<PoolTransaction[]> {
  const lowerAddress = tokenAddress.toLowerCase()
  const config = loadTransactionsConfig()

  const { getTimestampCursorFromAfter } = await import('../utils/poolTransactionCursor.js')
  const effectiveOptions: TransactionOptions = {
    ...options,
    timestampCursor:
      options.after ? getTimestampCursorFromAfter(options.after) : options.timestampCursor,
  }

  try {
    // 1) Local-first: always try local data first (unifiedDataSource.transactions + localTransactions.json)
    const fetchOptions: TransactionOptions = {
      ...effectiveOptions,
      first: options.after ? Math.min(options.first * 5, 500) : options.first,
    }
    let transactions = await fetchTransactionsFromLocalData(chain, tokenAddress, protocolVersion, fetchOptions)

    if (transactions.length > 0) {
      return processTransactions(transactions, effectiveOptions)
    }

    // 2) When local returns empty and useSubgraph is enabled, fallback to subgraph
    if (config.useSubgraph) {
      try {
        const chainClient = createChainApolloClient(chain, protocolVersion, clientOptions)
        switch (protocolVersion) {
          case ProtocolVersionEnum.V2:
            transactions = await fetchV2TokenTransactions(chainClient, lowerAddress, chain, effectiveOptions)
            break
          case ProtocolVersionEnum.V3:
            transactions = await fetchV3TokenTransactions(chainClient, lowerAddress, chain, effectiveOptions)
            break
          case ProtocolVersionEnum.V4:
            transactions = await fetchV4TokenTransactions(chainClient, lowerAddress, chain, effectiveOptions)
            break
          default:
            getLogger().warn('TransactionsService.getTokenTransactions: Unsupported protocol version', {
              protocolVersion,
            })
            return []
        }

        if (transactions.length > 0) {
          getLogger().debug('TransactionsService.getTokenTransactions: Fetched from subgraph (fallback)', {
            chain,
            tokenAddress: lowerAddress,
            protocolVersion,
            count: transactions.length,
          })
          return processTransactions(transactions, options)
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error)
        const isNetworkError =
          errorMessage.includes('fetch failed') ||
          errorMessage.includes('ECONNREFUSED') ||
          errorMessage.includes('timeout') ||
          errorMessage.includes('AbortSignal') ||
          errorMessage.includes('NetworkError') ||
          errorMessage.includes('Failed to fetch')
        const isGraphQlError = errorMessage.includes('GraphQL error') || errorMessage.includes('GraphQLError')

        if (isNetworkError) {
          getLogger().debug('TransactionsService.getTokenTransactions: Subgraph network error', {
            chain,
            tokenAddress: lowerAddress,
            protocolVersion,
            error: errorMessage,
          })
        } else if (isGraphQlError) {
          getLogger().debug('TransactionsService.getTokenTransactions: Subgraph schema/query error', {
            chain,
            tokenAddress: lowerAddress,
            protocolVersion,
            error: errorMessage,
          })
        } else {
          getLogger().warn('TransactionsService.getTokenTransactions: Subgraph error (returning empty)', {
            chain,
            tokenAddress: lowerAddress,
            protocolVersion,
            error: errorMessage,
          })
        }
        // Graceful degradation: do not rethrow, return [] so frontend can show empty state
      }
    }

    return []
  } catch (error) {
    getLogger().error('TransactionsService.getTokenTransactions: Error fetching transactions', {
      chain,
      tokenAddress,
      protocolVersion,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })

    // Final fallback: try local again on error
    const localTransactions = await fetchTransactionsFromLocalData(chain, tokenAddress, protocolVersion, options)
    if (localTransactions.length > 0) {
      return processTransactions(localTransactions, options)
    }

    return []
  }
}


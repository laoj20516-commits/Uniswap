/**
 * Batch Query Utility
 *
 * Provides utilities for optimizing batch GraphQL queries,
 * including grouping by chain, batching subgraph queries, and concurrency control.
 */

import type { DocumentNode } from '@apollo/client/core'
import type { Maybe } from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import type { GraphQLTypename, IContract } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId } from '../client.js'
import { CACHE_TTL } from './graphQLcache.js'
import { resolveGraphqlChainFromTokenFields } from './validation.js'
// ✅ 直接使用本地数据服务，确保使用 localDataService.ts 和 dataSource.types.ts
// ✅ 统一导入数据源接口
import type { LocalTokenDataSource, TokenReference } from '../../types/dataSource.types.js'
// ✅ 导入类型安全的缓存接口
import type { ContractInput } from '../../types/graphql.inputs.js'

/**
 * Token basic data format - matches GraphQL schema Token type
 *
 * ✅ 使用 LocalTokenDataSource 作为基础类型，不再使用 Subgraph
 * ✅ 只包含 Token schema 定义的基础字段
 *
 * This type represents the minimal Token structure that matches the GraphQL schema:
 * ```graphql
 * type Token {
 *   id: ID!
 *   chain: Chain!
 *   address: String
 *   standard: TokenStandard
 *   decimals: Int
 *   name: String
 *   symbol: String
 *   ...
 * }
 * ```
 *
 * Note: Market data fields (price, totalValueLocked, volume, etc.) are NOT part of Token schema.
 * They belong to TokenMarket type and should be accessed via Token.market resolver.
 *
 * ✅ 基于 LocalTokenDataSource，但只使用基础字段
 * Based on LocalTokenDataSource, but only using basic fields
 */
export type TokenBasicData = Pick<
  LocalTokenDataSource,
  'id' | 'chain' | 'address' | 'symbol' | 'name' | 'decimals' | 'standard'
> & {
  /** Token ID (required, matches GraphQL schema: id: ID!) */
  id: string
  /** Chain (required, matches GraphQL schema: chain: Chain!) */
  chain: Chain
}

export interface BatchQueryOptions {
  batchSize?: number // Maximum number of queries per batch
  concurrency?: number // Maximum concurrent batches
  cacheTTL?: number // Cache TTL in milliseconds
  enableCache?: boolean // Enable caching
  useFullQuery?: boolean // Use GET_TOKEN_QUERY instead of GET_TOKEN_SIMPLE_QUERY for more fields
  mergeSimilar?: boolean // Merge similar queries
}

/** batchQueryTokensByChainsAndAddressesMultiChain 失败原因（供 TokenProject.tokens 等构造 GraphQLError） */
export type BatchMultiChainTokenFailureKind = 'UNKNOWN_CHAIN' | 'BATCH_QUERY'

export type BatchMultiChainTokenQueryResult =
  | {
      success: true
      data: Array<{ chain: Chain; contracts: IContract[] }>
    }
  | {
      success: false
      failureKind: BatchMultiChainTokenFailureKind
      message: string
      chains: Chain[]
    }

/**
 * Token request type for batch queries
 * Used by batchQueryTokensMultiChain function
 * Specifically for TokenProject.tokens queries
 */
export type TokenProjectTokensRequest = Omit<
  TokenReference,
  '__typename' | 'id' | 'chain' | 'address'
> & {
  __typename: GraphQLTypename.Token
}

const DEFAULT_OPTIONS: Required<BatchQueryOptions> = {
  batchSize: 50, // Process up to 50 items per batch
  concurrency: 5, // Maximum 5 concurrent batches
  cacheTTL: CACHE_TTL.TOKEN,
  enableCache: true,
  useFullQuery: true,
  mergeSimilar: true,
}

/**
 * Group items by chain for efficient batch processing
 */
export function groupByChain<T extends { chain: Chain }>(items: T[]): Map<Chain, T[]> {
  const grouped = new Map<Chain, T[]>()

  for (const item of items) {
    const chain = item.chain
    if (!grouped.has(chain)) {
      grouped.set(chain, [])
    }
    grouped.get(chain)!.push(item)
  }

  return grouped
}

/**
 * Process items in batches with concurrency control
 */
export async function processTokenProjectTokensBatch(
  items: Array<TokenProjectTokensRequest>,
  processor: (
    batch: Array<TokenProjectTokensRequest>,
  ) => Promise<
    Array<{
      id: string
      chain: Chain
      address: string
      symbol: string | undefined
      name: string | undefined
      decimals: number | undefined
      token: TokenBasicData
    }>
  >,
  options: BatchQueryOptions = {},
): Promise<
  Array<{
    id: string
    chain: Chain
    address: string
    symbol: string | undefined
    name: string | undefined
    decimals: number | undefined
    token: TokenBasicData
  }>
> {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const batchArray: Array<Array<TokenProjectTokensRequest>> = []

  // Split items into batches
  for (let i = 0; i < items.length; i += opts.batchSize) {
    batchArray.push(items.slice(i, i + opts.batchSize))
  }

  getLogger().debug(
    `Processing ${items.length} TokenProject.tokens items across ${batchArray.length} chains in ${batchArray.length} batches (batchSize: ${opts.batchSize}, concurrency: ${opts.concurrency})`,
  )

  // Process batches with concurrency limit
  const resultArray: Array<{
    id: string
    chain: Chain
    address: string
    symbol: string | undefined
    name: string | undefined
    decimals: number | undefined
    token: TokenBasicData
  }> = []
  for (let i = 0; i < batchArray.length; i += opts.concurrency) {
    const concurrentBatches = batchArray.slice(i, i + opts.concurrency)
    const batchPromises = concurrentBatches.map((batch: Array<TokenProjectTokensRequest>) =>
      processor(batch),
    )

    try {
      const batchResults = await Promise.all(batchPromises)
      // Filter out null/undefined values and flatten
      const validResults = batchResults
        .flat()
        .filter(
          (
            item,
          ): item is {
            id: string
            chain: Chain
            address: string
            symbol: string | undefined
            name: string | undefined
            decimals: number | undefined
            token: TokenBasicData
          } =>
            item != null &&
            typeof item === 'object' &&
            'id' in item &&
            'chain' in item &&
            'address' in item &&
            'symbol' in item &&
            'name' in item &&
            'decimals' in item &&
            'token' in item,
        ) as Array<{
        id: string
        chain: Chain
        address: string
        symbol: string | undefined
        name: string | undefined
        decimals: number | undefined
        token: TokenBasicData
      }>
      resultArray.push(...validResults)
    } catch (error) {
      // Because TokenProjectTokensRequest does not have an 'id', avoid accessing it directly
      const errorMessage = error instanceof Error ? error.message : String(error)
      const errorStack = error instanceof Error ? error.stack : undefined
      const errorName = error instanceof Error ? error.name : typeof error
      const errorCause = error instanceof Error && 'cause' in error ? error.cause : undefined
      const batchIndices = concurrentBatches.map((_, idx) => i + idx)

      getLogger().error(
        `processTokenProjectTokensBatch: Error processing TokenProject.tokens batch indices ${batchIndices.join(
          ', ',
        )}:`,
        {
          batchIndices,
          batchCount: concurrentBatches.length,
          itemsCount: concurrentBatches.reduce((sum, batch) => sum + batch.length, 0),
          error: errorMessage,
          errorName,
          errorStack,
          errorCause: errorCause
            ? errorCause instanceof Error
              ? errorCause.message
              : String(errorCause)
            : undefined,
          options: {
            batchSize: opts.batchSize,
            concurrency: opts.concurrency,
          },
          note: 'Continuing with other TokenProject.tokens batches even if one fails',
        },
      )
      // Continue with other TokenProject.tokens batches even if one fails
    }
  }

  return resultArray
}

/**
 * Query tokens from subgraph (supports both single and multiple tokens)
 *
 * The function name contains "batch" because it uses parallel querying and batching strategies,
 * but it can efficiently handle any number of tokens including a single token.
 *
 * For single token: Uses optimized query with caching
 * For multiple tokens: Uses parallel queries with batching and concurrency control
 *
 * @param chain - ContractInput
 * @param tokenAddresses - Array of token addresses (can be empty, single, or multiple)
 * @param options - Batch query options including query type, caching, and concurrency
 * @returns Array of token data (same length as input, with nulls filtered out)
 */
/**
 * Batch query tokens for a single chain
 *
 * ✅ 使用 tokenBatchService.batchQueryTokens 实现，确保使用服务层
 *
 * @param chain - Chain to query
 * @param tokenAddresses - Array of token addresses
 * @param options - Batch query options
 * @returns Array of token data with chain information
 */
export async function batchTokenProjectTokens(
  chain: Chain,
  tokenAddresses: string[],
  options: BatchQueryOptions = {},
): Promise<
  Array<{
    id: string
    chain: Chain
    address: string
    symbol: string | undefined
    name: string | undefined
    decimals: number | undefined
    token: TokenBasicData
  }>
> {
  // ✅ 使用 tokenBatchService.batchQueryTokens 实现
  const { batchQueryTokens } = await import('../services/tokenBatchService.js')

  // ✅ 转换输入格式：string[] -> TokenQueryInput[]
  const queries = tokenAddresses.map((address) => ({
    chain,
    address: address || undefined,
    context: {},
  }))

  if (queries.length === 0) {
    return []
  }

  try {
    // ✅ 调用 tokenBatchService
    const results = await batchQueryTokens(queries, {
      enableCache: options.enableCache ?? true,
      cacheTTL: options.cacheTTL ?? CACHE_TTL.TOKEN,
      batchSize: options.batchSize,
      concurrency: options.concurrency,
      useFullQuery: options.useFullQuery ?? true,
      context: {},
    })

    // ✅ 转换返回格式：TokenBatchResult[] -> 期望的格式
    return results.map((result) => {
      const token = result.token
      if (!token) {
        // 如果 token 为 null，返回一个空的结构
        return {
          id: `${getChainId(chain)}:${result.input.address || ''}`,
          chain,
          address: result.input.address || '',
          symbol: undefined,
          name: undefined,
          decimals: undefined,
          token: {
            id: `${getChainId(chain)}:${result.input.address || ''}`,
            chain,
            address: result.input.address || '',
            symbol: undefined,
            name: undefined,
            decimals: undefined,
            standard: undefined,
          } as TokenBasicData,
        }
      }

      // ✅ 转换 Token -> TokenBasicData 格式
      return {
        id: token.id,
        chain: token.chain,
        address: token.address || '',
        symbol: token.symbol ?? undefined,
        name: token.name ?? undefined,
        decimals: token.decimals ?? undefined,
        token: {
          id: token.id,
          chain: token.chain,
          address: token.address || '',
          symbol: token.symbol ?? undefined,
          name: token.name ?? undefined,
          decimals: token.decimals ?? undefined,
          standard: token.standard ?? undefined,
        } as TokenBasicData,
      }
    })
  } catch (error) {
    getLogger().error(`batchTokenProjectTokens: Error in batch query for chain ${chain}:`, {
      chain,
      chainId: getChainId(chain),
      tokenAddressesCount: tokenAddresses.length,
      error: error instanceof Error ? error.message : String(error),
    })
    return []
  }
}

// ✅ 旧的实现已删除，现在使用 tokenBatchService.batchQueryTokens

/**
 * Query tokens across multiple chains (supports any number of tokens including single)

/**
 * Query tokens across multiple chains (supports any number of tokens including single)
 *
 * ✅ 使用 tokensService.queryTokens 实现，确保使用服务层
 *
 * The function name contains "batch" because it uses batching strategies (grouping by chain,
 * parallel processing), but it efficiently handles any number of tokens including a single token.
 *
 * @param chains - Array of chains, single chain, or ContractInput to query
 * @param tokenAddresses - Record of chainId (number or string) to token addresses (can be empty, single, or multiple)
 * @param options - Batch query options
 * @returns 成功时 `success: true` + data；失败时 `success: false` + failureKind/message（由调用方决定是否抛 GraphQLError）
 */
export async function batchQueryTokensByChainsAndAddressesMultiChain(
  chains: Chain[] | Chain | ContractInput,
  tokenAddresses: Record<number | string, IContract[] | undefined>,
  options: BatchQueryOptions = {},
): Promise<BatchMultiChainTokenQueryResult> {
  const results: Array<{ chain: Chain; contracts: IContract[] }> = []

  const chainsArray: Chain[] = (
    Array.isArray(chains)
      ? chains
      : typeof chains === 'string' || typeof chains === 'number'
      ? [chains as Chain]
      : Object.values(chains as Record<string, Chain>).filter(Boolean)
  )
    .map((chain) => resolveGraphqlChainFromTokenFields(chain))
    .filter((chain): chain is Chain => chain != null)

  /** Declared outside try so catch can log how far we got before failure */
  let allContracts: Array<{ chain: Chain; address: string }> = []

  try {
    // ✅ 使用 tokensService.queryTokens 实现（import / getChainId / query 同一 try，避免未知链等在 try 外抛错冒泡到 TokenProject.tokens）
    const { queryTokens } = await import('../services/tokensService.js')

    // ✅ 收集所有 contracts 转换为 ContractInput[]（getChainId 非法 Chain 会在此抛错，由下方 catch 统一记录并返回 []）
    allContracts = []
    for (const chain of chainsArray) {
      const chainId = getChainId(chain)
      const contracts = tokenAddresses[chainId] ?? tokenAddresses[String(chainId)] ?? []

      for (const contract of contracts) {
        // ✅ 支持原生 token：address 可为 ''，与 fragments 约定一致
        allContracts.push({ chain, address: contract.address ?? '' })
      }
    }

    if (allContracts.length === 0) {
      return { success: true, data: results }
    }

    // ✅ 使用 tokensService.queryTokens 查询所有 tokens
    const tokens = await queryTokens(allContracts as ContractInput[], {
      enableCache: options.enableCache ?? true,
      cacheTTL: options.cacheTTL ?? CACHE_TTL.TOKEN,
      batchSize: options.batchSize,
      concurrency: options.concurrency,
      useFullQuery: options.useFullQuery ?? true,
      context: {},
    })

    // ✅ 按链分组 tokens，构建返回格式
    const tokensByChain = new Map<Chain, Array<{ chain: Chain; address: string }>>()
    for (let i = 0; i < allContracts.length; i++) {
      const contract = allContracts[i]
      const token = tokens[i]

      if (token) {
        const chain = contract.chain
        if (!tokensByChain.has(chain)) {
          tokensByChain.set(chain, [])
        }
        tokensByChain.get(chain)!.push({ chain, address: contract.address })
      }
    }

    // ✅ 构建返回结果
    for (const [chain, contracts] of tokensByChain.entries()) {
      results.push({ chain, contracts })
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    const errorStack = error instanceof Error ? error.stack : undefined
    const unknownChain = error instanceof Error && /^Unknown chain:/i.test(errorMessage.trim())
    const failureKind: BatchMultiChainTokenFailureKind = unknownChain
      ? 'UNKNOWN_CHAIN'
      : 'BATCH_QUERY'
    getLogger().error(`batchQueryTokensByChainsAndAddressesMultiChain: Failed to query tokens`, {
      chains: chainsArray,
      contractsCount: allContracts.length,
      error: errorMessage,
      errorStack,
      failureKind,
      note: 'Batch failed; returning success: false for caller (e.g. GraphQL field error).',
    })
    return {
      success: false,
      failureKind,
      message: errorMessage,
      chains: chainsArray,
    }
  }

  return { success: true, data: results }
}

/**
 * Query a single token with optimized batch query strategies
 *
 * ✅ 使用 tokenBatchService.batchQueryTokensSimple 实现，确保使用服务层
 *
 * This function provides a unified interface for single token queries that leverages
 * all the optimizations from batch queries including:
 * - Request deduplication (via batchQueryOptimizer)
 * - Caching (Layer1/Layer2/Layer3)
 * - Local data source priority
 * - Native token handling
 * - Solana chain support
 *
 * @param  chain - Chain enum (对应 GraphQL schema: `chain: Chain!`)
 * @param address - Token address (can be null/undefined for native tokens)
 * @param options - Batch query options
 * @returns Single token data or null if not found
 */
export async function querySingleToken(
  chain: Chain,
  address: Maybe<string>,
  options: BatchQueryOptions = {},
): Promise<{
  id: string
  chain: Chain
  address: string
  symbol: string | undefined
  name: string | undefined
  decimals: number | undefined
  token: TokenBasicData
} | null> {
  // ✅ 使用 tokenBatchService.batchQueryTokensSimple 实现
  const { batchQueryTokensSimple } = await import('../services/tokenBatchService.js')

  try {
    // ✅ 调用 tokenBatchService
    const tokens = await batchQueryTokensSimple(
      [{ chain, address: address || undefined, context: {} }],
      {
        enableCache: options.enableCache ?? true,
        cacheTTL: options.cacheTTL ?? CACHE_TTL.TOKEN,
        useFullQuery: options.useFullQuery ?? true,
        context: {},
      },
    )

    const token = tokens[0]
    if (!token) {
      return null
    }

    // ✅ 转换返回格式：Token -> 期望的格式
    return {
      id: token.id,
      chain: token.chain,
      address: token.address || '',
      symbol: token.symbol ?? undefined,
      name: token.name ?? undefined,
      decimals: token.decimals ?? undefined,
      token: {
        id: token.id,
        chain: token.chain,
        address: token.address || '',
        symbol: token.symbol ?? undefined,
        name: token.name ?? undefined,
        decimals: token.decimals ?? undefined,
        standard: token.standard ?? undefined,
      } as TokenBasicData,
    }
  } catch (error) {
    getLogger().error(`querySingleToken: Error querying token for chain ${chain}:`, {
      chain,
      address,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

// ✅ 旧的实现已删除，现在使用 tokenBatchService.batchQueryTokensSimple

export function mergeSimilarQueriesByQueryType<T>(
  queryKey: string | DocumentNode,
  requests: T[],
): T[] {
  if (!requests || requests.length === 0) {
    return []
  }
  // Extract query name from DocumentNode - DocumentNode has internal structure that we need to access
  // This is a known pattern for accessing GraphQL query names from DocumentNode
  type DocumentNodeWithDefinitions = DocumentNode & {
    definitions?: Array<{ name?: { value?: string } }>
  }
  type RequestWithQuery = T & { query?: DocumentNodeWithDefinitions }

  const queryKeyName =
    typeof queryKey === 'string'
      ? queryKey
      : (queryKey as DocumentNodeWithDefinitions).definitions?.[0]?.name?.value || 'unknown'

  const mergedRequests: T[] = []
  for (const request of requests) {
    const requestQuery = (request as RequestWithQuery).query
    const requestQueryName = requestQuery?.definitions?.[0]?.name?.value
    if (queryKeyName === requestQueryName) {
      mergedRequests.push(request)
    }
  }
  return mergedRequests
}

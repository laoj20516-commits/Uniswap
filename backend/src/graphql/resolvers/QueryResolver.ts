/**
 * Query Resolvers
 *
 * Main GraphQL query resolvers for the Uniswap Data API.
 * Provides resolvers for pools (V2/V3/V4), tokens, transactions, portfolios, NFTs, and more.
 *
 * ## Architecture Overview
 *
 * ### Data Source Priority
 * 1. **Memory Cache (Layer2)**: Fastest, checked first for frequently accessed data
 * 2. **Local Data Source**: Pre-loaded JSON files (localTokens.json, localPools.json, etc.)
 * 3. **Redis Cache (Layer3)**: Distributed cache for cross-server data sharing
 * 4. **Subgraph Queries**: On-chain data via GraphQL subgraph endpoints
 * 5. **On-chain Fallback**: Direct blockchain queries for missing data
 *
 * ### Caching Strategy
 * - **Pool Data**: 1 hour TTL (context.cacheDataSource.CACHE_TTL.POOL_DATA)
 * - **Token Data**: 1 hour TTL (context.cacheDataSource.CACHE_TTL.TOKEN)
 * - **Transaction Data**: Tiered caching with transactionData tier
 * - **Token Projects**: Redis-only caching (Layer3) for cross-server sharing
 * - **Negative Caching**: Short TTL (15 minutes) for non-existent resources
 *
 * ### Performance Optimizations
 * - **Batch Querying**: Uses `batchQuery.ts` utilities for optimized token queries
 * - **Request Deduplication**: Prevents duplicate queries within 100ms window
 * - **Prefetching**: Background prefetching of related data (token projects, markets)
 * - **Rate Limiting**: Prevents subgraph overload for transaction queries
 * - **Concurrent Request Control**: Limits concurrent subgraph queries
 *
 * ### Error Handling
 * - **Validation Errors**: Return null/empty array, log at debug level
 * - **Network Errors**: Graceful degradation with fallback to local data
 * - **Subgraph Errors**: Retry with exponential backoff, fallback to local data
 * - **All Errors**: Structured logging with full context and requestId tracking
 *
 * ### Solana Support
 * - Solana chains don't use Uniswap pools (returns null/empty arrays)
 * - Token queries use Jupiter API via `solanaService.ts`
 * - Native token handling uses wrapped SOL address
 *
 * @module QueryResolver
 * @see {@link ../utils/batchQuery.ts} For batch query optimizations
 * @see {@link ../utils/graphQLcache.ts} For caching utilities
 * @see {@link ../services/localDataService.ts} For local data source access
 */

import { getLogger } from '../../utils/logger.js'
import { getChainApolloClientOptionsFromContext } from '../chainApolloClientOptionsFromContext.js'
import { createChainApolloClient } from '../client.js'
import { getCurrentBlockNumber } from '../services/blockService.js'
import {
  getChainId,
  isSolanaChain,
  isSupportedChainForLocalData,
  validateChainWithWarning,
} from '../services/chainService.js'
import { normalizeFromContractInput } from '../services/contractService.js'
import { getNftRouteCalldataFromReservoir } from '../services/nftRouteService.js'
// Cache utilities are now accessed via context.cacheDataSource
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type {
  HistoryDuration,
  PoolTransaction,
  V2Pair,
  V3Pool,
  V4Pool,
} from '../../types/graphql.js'
import {
  Currency,
  Currency as CurrencyEnum,
  GraphQLTypename,
  HistoryDuration as HistoryDurationEnum,
  NftMarketplace,
  NftStandard,
  ProtocolVersion,
  ProtocolVersion as ProtocolVersionEnum,
  TokenSortableField as TokenSortableFieldEnum,
  TokenStandard,
} from '../../types/graphql.js'
import {
  GET_POOL_QUERY,
  GET_POOLS_FOR_TOKEN_PAIR_QUERY,
  GET_SUBGRAPH_META_QUERY,
  GET_V2_ALL_BURNS_QUERY,
  GET_V2_ALL_MINTS_QUERY,
  GET_V2_ALL_SWAPS_QUERY,
  GET_V3_ALL_BURNS_QUERY,
  GET_V3_ALL_MINTS_QUERY,
  GET_V3_ALL_SWAPS_QUERY,
  GET_V4_ALL_MODIFY_LIQUIDITYS_QUERY,
  GET_V4_ALL_SWAPS_QUERY,
  GET_V4_POOL_QUERY,
  GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
} from '../queries/poolQueries.js'
import {
  ensureNativeTokensForSearchQuery,
  finalizeGraphQLTokenParent,
  getGraphQLNativeTokenDisplay,
  resolveGraphQLNativeTokenInput,
} from '../services/graphqlNativeTokenDisplay.js'
import {
  getLocalFeeData,
  getLocalPoolsByChainId,
  getLocalTokenForLookup,
} from '../services/localDataService.js'
import type { NftCollectionWithVolume } from '../services/nftService.js'
import {
  isSubgraphV3Burn,
  isSubgraphV3Mint,
  isSubgraphV3V4Swap,
  isSubgraphV4ModifyLiquidity,
  transformV2Burn,
  transformV2Mint,
  transformV2Swap,
  transformV3Burn,
  transformV3Mint,
  transformV3V4Swap,
  transformV4ModifyLiquidity,
  type SubgraphV3Burn,
  type SubgraphV3Mint,
  type SubgraphV3V4Swap,
} from '../services/transactionsService.js'
import {
  cleanArray,
  cleanPoolData,
  cleanTransactionData,
  convertLocalPoolToV4Pool,
  normalizeReserveUSD,
  sortPoolTransactionsByField,
  validateTransactionCache,
  type PoolDataInput,
  type TransactionDataInput,
} from '../utils/cleanup.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import {
  createStructuredError,
  handleErrorWithFallback,
  retryWithBackoff,
  withGracefulDegradation,
} from '../utils/errorHandler.js'
import {
  attachLocalDataToGraphQLToken,
  localTokenToGraphQLParent,
  toGraphQLMaybeString,
  toGraphQLTokenParentAddress,
} from '../utils/graphqlTokenParent.js'
import { filterSortAndTake, getTimestampCursorFromAfter } from '../utils/poolTransactionCursor.js'
import { getPoolTvlUsd } from '../utils/poolTvl.js'
import { prefetchTokensFromPools } from '../utils/prefetch.js'
import { checkRateLimit } from '../utils/rateLimit.js'
import { getCachedWithTier, prefetchRelated, setCachedWithTier } from '../utils/tieredCache.js'
import { AddressValidator } from '../utils/validation.js'
// ✅ 使用 AddressValidator 统一接口，不再单独导入这些函数
// import { isSolanaChain, isNativePlaceholder, isUnknownTokenSymbol } from '../utils/validation.js'
import type { GraphQLResolveInfo } from 'graphql'
import { getNamedType } from 'graphql'
import {
  elapsedMonotonicMs,
  generateTimestamp,
  getCurrentTimestamp,
  getCurrentUnixTimestamp,
  getMonotonicMs,
} from '../../services/time-helpers/index.js'
import type {
  LocalPoolDataSource,
  LocalPortfolioDataSource,
  LocalTokenDataSource,
  NFTAssetDataSourceStructure,
  PoolDataArray,
  PoolDataWithId,
  PoolDataWrapper,
  PoolToken,
  PortfolioTokenBalance,
  SubgraphBurnResult,
  SubgraphMintResult,
  SubgraphSwapResult,
  TokenProject,
} from '../../types/dataSource.types.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import type { TokenSortableField } from '../../types/graphql.js'
import type {
  QueryConvertArgs,
  QueryDailyProtocolTvlArgs,
  QueryHistoricalProtocolVolumeArgs,
  QueryIsV3SubgraphStaleArgs,
  QueryNftActivityArgs,
  QueryNftAssetsArgs,
  QueryNftBalancesArgs,
  QueryNftCollectionBalancesArgs,
  QueryNftCollectionsArgs,
  QueryNftRouteArgs,
  QueryPortfoliosArgs,
  QuerySearchTokensArgs,
  QueryTokenArgs,
  QueryTokensArgs,
  QueryTopCollectionsArgs,
  QueryTopTokensArgs,
  QueryTopV2PairsArgs,
  QueryTopV3PoolsArgs,
  QueryTopV4PoolsArgs,
  QueryTransactionNotificationArgs,
  QueryV2PairArgs,
  QueryV2TransactionsArgs,
  QueryV3PoolArgs,
  QueryV3PoolsForTokenPairArgs,
  QueryV3TransactionsArgs,
  QueryV4PoolArgs,
  QueryV4PoolsForTokenPairArgs,
  QueryV4TransactionsArgs,
} from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'
import {
  extractFieldArguments,
  extractFieldsFromInfo,
  hasRequestedField,
  shouldShortCircuitQueryField,
  shouldWriteTokenToCache,
} from '../utils/extractFieldsFromInfo.js'
import {
  aggregateChainResults,
  queryMultipleChainsConcurrently,
  type MultiChainQueryOptions,
} from '../utils/multiChainQuery.js'
import {
  applyNftActivityFilter,
  applyNftAssetsFilter,
  applyNftBalancesFilter,
  validateNftFilter,
  type NftActivityFilter,
  type NftAssetsFilter,
  type NftBalancesFilter,
} from '../utils/nftFilters.js'
import {
  createNftIndex,
  getNftsByCollection,
  getNftsByOwner,
  type NftIndex,
} from '../utils/nftIndex.js'
import {
  calculatePagination,
  createConnection,
  createEmptyConnection,
  limitQueryResultSize,
  validatePaginationArgs,
  type Connection,
  type PaginationArgs,
} from '../utils/pagination.js'
import { getCachedForResolvedField } from '../utils/resolveFieldCache.js'
import {
  extractPoolFromWrapper,
  extractV2PairsFromArray,
  extractV3PoolsFromArray,
  extractV4PoolsFromArray,
  handleSolanaChain,
  normalizePageInfoCursors,
} from '../utils/resolverHelpers.js'
import {
  isSlowResolverOperation,
  resolverSlowWarnThresholdMs,
} from '../utils/resolverPerformanceThresholds.js'
import { tokenProjects } from './TokenProjectsQueryResolver.js'

/**
 * Helper function to create error context for logging
 *
 * Creates a standardized context object for error logging and performance tracking.
 * Includes operation name, parameters, timestamp, and optional requestId.
 *
 * @param operation - The operation name (e.g., 'v3Pool', 'token')
 * @param params - Additional parameters to include in context
 * @param requestId - Optional request ID for request tracking
 * @returns Context object with operation, params, timestamp, and requestId
 *
 * @example
 * ```typescript
 * const context = createErrorContext('v3Pool', { chain, address }, requestId)
 * getLogger().debug('Operation started', context)
 * ```q
 */
function createErrorContext(
  operation: string,
  params: Record<string, unknown>,
  requestId?: string,
): Record<string, unknown> {
  return {
    operation,
    ...params,
    timestamp: generateTimestamp('unix') as number,
    requestId,
  }
}

/**
 * 从 info 中提取 Query 解析器对应的 schema 类型与查询参数（与 Token resolver 的 getResolverFieldContext 对齐）
 * 用于：从父对象（Query 根）和 GraphQLContext 统一获取查找参数对应的实际类型和定义。
 */
function getQueryResolverFieldContext(
  info: GraphQLResolveInfo | undefined,
  fieldName: string,
): {
  fieldName: string
  returnTypeName: string | undefined
  requestedChildFields: string[]
  fieldArgsFromQuery: Record<string, unknown> | null
} {
  if (!info) {
    return {
      fieldName,
      returnTypeName: undefined,
      requestedChildFields: [],
      fieldArgsFromQuery: null,
    }
  }
  const returnType = info.returnType ? getNamedType(info.returnType) : null
  const returnTypeName =
    returnType && 'name' in returnType ? (returnType as { name: string }).name : undefined
  const fields = extractFieldsFromInfo(info)
  const requestedChildFields = [
    ...new Set(fields.map((f) => f.path[0]).filter(Boolean)),
  ] as string[]
  const fieldArgsFromQuery = extractFieldArguments(info, fieldName)
  return { fieldName, returnTypeName, requestedChildFields, fieldArgsFromQuery }
}

/**
 * Helper function to log error with full context
 *
 * Logs errors with structured context including:
 * - Operation name
 * - Error message and stack trace
 * - Error type (ValidationError vs other)
 * - Request ID for tracking
 * - All context parameters
 *
 * @param operation - The operation name where error occurred
 * @param error - The error object (Error instance or unknown)
 * @param context - Additional context for error logging
 *
 * @example
 * ```typescript
 * try {
 *   // ... operation code ...
 * } catch (error) {
 *   logErrorWithContext('v3Pool', error, requestContext)
 *   return null
 * }
 * ```
 */
function isAddressValidationError(error: unknown): boolean {
  if (error instanceof AddressValidator.ValidationError) {
    return true
  }
  // Dual-module / transpile edge: prefer error.name over brittle instanceof across copies.
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'ValidationError'
  )
}

function logErrorWithContext(
  operation: string,
  error: unknown,
  context: Record<string, unknown>,
): void {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorStack = error instanceof Error ? error.stack : undefined
  const isValidationError = isAddressValidationError(error)

  const payload = {
    ...context,
    requestId: context.requestId || '',
    error: errorMessage,
    errorType: error instanceof Error ? error.constructor.name : typeof error,
    validationError: isValidationError,
    stack: errorStack,
  }
  // Put error text in the message so IS_DEVELOPMENT console printf (CID/RID only) still surfaces the cause.
  const chainHint =
    typeof context.chain === 'string' || typeof context.chain === 'number'
      ? ` chain=${context.chain}`
      : ''
  const addressHint =
    context.address !== undefined && context.address !== null
      ? ` address=${String(context.address)}`
      : ''
  // 输入校验失败不应与运行时异常同级，避免池详情等场景误报「failed」
  if (isValidationError) {
    getLogger().debug(
      `QueryResolver: ${operation} validation failed${chainHint}${addressHint}: ${errorMessage}`,
      payload,
    )
  } else {
    getLogger().error(
      `QueryResolver: ${operation} failed${chainHint}${addressHint}: ${errorMessage}`,
      payload,
    )
  }
}

/**
 * Request-level handler for GraphQL resolvers
 *
 * 🎯 请求级别的处理器 - 提供统一的请求生命周期管理
 * Request-level handler providing unified request lifecycle management
 *
 * Features:
 * - Request context creation with requestId tracking
 * - Performance measurement and logging
 * - Error handling with structured logging
 * - Request lifecycle tracking (start, success, error)
 * - Graceful error handling with optional default return value
 *
 * @param operation - The operation name (e.g., 'token', 'v3Pool')
 * @param args - Query arguments
 * @param context - Apollo Server context with requestId
 * @param handler - The async handler function to execute
 * @param options - Optional configuration
 * @param options.defaultValue - Default value to return on error (e.g., null, [])
 * @param options.handleValidationError - Custom handler for ValidationError (optional)
 * @returns The result of the handler function, or defaultValue on error
 *
 * @example
 * ```typescript
 * // With default value (returns null on error)
 * return handleRequest('token', args, context, async (requestContext) => {
 *   // ... operation code ...
 *   return result
 * }, { defaultValue: null })
 *
 * // Without default value (throws error)
 * return handleRequest('v3Pool', args, context, async (requestContext) => {
 *   // ... operation code ...
 *   return result
 * })
 * ```
 */
async function handleRequest<T>(
  operation: string,
  args: Record<string, unknown>,
  context: GraphQLContext,
  handler: (requestContext: Record<string, unknown>) => Promise<T>,
  options?: {
    defaultValue?: T
    handleValidationError?: (error: Error, requestContext: Record<string, unknown>) => T
  },
): Promise<T> {
  // ✅ 创建请求级别的上下文
  const requestId =
    context.requestId ||
    `req_${getCurrentTimestamp()}_${Math.random().toString(36).substring(2, 9)}`
  const requestContext = createErrorContext(operation, args, requestId)

  // ✅ 记录请求开始
  getLogger().debug(`QueryResolver: ${operation} request started`, {
    ...requestContext,
    requestId,
  })

  // ✅ 使用 measurePerformance 包装处理器，提供性能监控和错误处理
  return measurePerformance(
    operation,
    async () => {
      try {
        const result = await handler(requestContext)

        // ✅ 记录请求成功
        getLogger().debug(`QueryResolver: ${operation} request completed`, {
          ...requestContext,
          requestId,
          success: true,
        })

        return result
      } catch (error) {
        // ✅ 处理 ValidationError（如果提供了自定义处理器）
        if (isAddressValidationError(error) && options?.handleValidationError) {
          const validationMessage = error instanceof Error ? error.message : String(error)
          getLogger().debug(`QueryResolver: ${operation} validation error`, {
            ...requestContext,
            requestId,
            error: validationMessage,
          })
          return options.handleValidationError(
            error instanceof AddressValidator.ValidationError
              ? error
              : new AddressValidator.ValidationError(operation, requestContext, validationMessage),
            requestContext,
          )
        }

        // ✅ 记录请求错误
        logErrorWithContext(operation, error, {
          ...requestContext,
          requestId,
          success: false,
        })

        // ✅ 如果提供了默认值，返回默认值而不是抛出错误
        if (options?.defaultValue !== undefined) {
          getLogger().debug(`QueryResolver: ${operation} returning default value on error`, {
            ...requestContext,
            requestId,
            defaultValue: options.defaultValue,
          })
          return options.defaultValue
        }

        // ✅ 否则重新抛出错误，让上层处理
        throw error
      }
    },
    requestContext,
  )
}

/** Attach fresh local row for nested TokenMarket / feeData resolvers without overwriting query cache. */
function attachLocalDataToTokenForResponse(
  token: ResolversParentTypes['Token'],
  chain: Chain,
  lookupAddress: string,
): ResolversParentTypes['Token'] {
  if (!lookupAddress || lookupAddress === TokenStandard.Native) {
    try {
      const fresh = getLocalTokenForLookup(chain, '')
      return attachLocalDataToGraphQLToken(token, fresh)
    } catch {
      return token
    }
  }
  try {
    const fresh = getLocalTokenForLookup(chain, lookupAddress)
    return attachLocalDataToGraphQLToken(token, fresh)
  } catch {
    return token
  }
}

async function measurePerformance<T>(
  operation: string,
  fn: () => Promise<T>,
  context: Record<string, unknown> = {},
): Promise<T> {
  // Monotonic clock: wall getCurrentTimestamp() can jump (NTP/TIME_OFFSET) and fake 100s+ "slow" logs.
  const startMark = getMonotonicMs()
  try {
    const result = await fn()
    const duration = Math.round(elapsedMonotonicMs(startMark))

    if (isSlowResolverOperation(duration)) {
      getLogger().warn(`Slow operation detected: ${operation}`, {
        ...context,
        duration,
        durationMs: duration,
        thresholdMs: resolverSlowWarnThresholdMs(),
      })
    } else {
      getLogger().debug(`Operation completed: ${operation}`, {
        ...context,
        duration,
        durationMs: duration,
      })
    }

    return result
  } catch (error) {
    const duration = Math.round(elapsedMonotonicMs(startMark))
    logErrorWithContext(operation, error, {
      ...context,
      duration,
      durationMs: duration,
      requestId: context.requestId || '',
    })
    throw error
  }
}

// All queries are now imported from '../queries/poolQueries.js' and '../queries/tokenQueries.js'

/**
 * Helper function to fetch V2 transactions from multiple sources
 *
 * Fetches V2 transactions (swaps, mints, burns) with the following priority:
 * 1. Local data source (fastest, most reliable)
 * 2. Subgraph queries (swaps, mints, burns in parallel)
 *
 * Merges all transaction types and removes duplicates by transaction ID.
 * Filters by timestamp cursor if provided and limits results.
 *
 * @param chain - The blockchain to query (e.g., 'ETHEREUM', 'POLYGON')
 * @param first - Maximum number of transactions to return
 * @param timestampCursor - Optional timestamp cursor for pagination (returns transactions before this timestamp)
 * @returns Array of PoolTransaction objects, sorted by timestamp descending
 *
 * @throws {Error} If subgraph queries fail and local data is unavailable
 *
 * @example
 * ```typescript
 * const transactions = await fetchV2Transactions('ETHEREUM', 100, 1234567890)
 * ```
 */
async function fetchV2Transactions(
  chain: Chain,
  first: number,
  timestampCursor?: number,
  timestampMin?: number,
  clientOptions?: import('../chainApolloClientOptionsFromContext.js').ChainApolloClientOptions,
): Promise<PoolTransaction[]> {
  // Priority: Try local data source first
  try {
    const { getLocalTransactionsByChainAndVersion } = await import(
      '../services/localDataService.js'
    )
    const localTransactions = getLocalTransactionsByChainAndVersion(chain, 'V2')

    if (localTransactions.length > 0) {
      getLogger().debug('fetchV2Transactions: Found local data, processing', {
        chain,
        localCount: localTransactions.length,
        requestedCount: first,
        hasTimestampCursor: timestampCursor !== undefined,
      })

      // Filter and sort local transactions
      let filteredTransactions = localTransactions

      // Filter by timestamp cursor if provided
      if (timestampCursor !== undefined) {
        filteredTransactions = filteredTransactions.filter((tx) => {
          const txTimestamp = tx.timestamp || 0
          return txTimestamp < timestampCursor
        })
      }

      // Sort by timestamp descending (most recent first)
      filteredTransactions.sort((a, b) => {
        const timestampA = a.timestamp || 0
        const timestampB = b.timestamp || 0
        return timestampB - timestampA
      })

      // Limit to requested count
      const limitedTransactions = filteredTransactions.slice(0, first)

      if (
        limitedTransactions.length >= first ||
        limitedTransactions.length === filteredTransactions.length
      ) {
        // If we have enough transactions or all available transactions, use local data
        getLogger().debug('fetchV2Transactions: Using local data', {
          chain,
          requestedCount: first,
          resultCount: limitedTransactions.length,
          source: 'local',
        })

        // Clean and transform transaction data
        // ✅ 类型转换：LocalTransactionDataSource -> TransactionDataInput -> PoolTransaction
        const cleanedTransactions = cleanArray(limitedTransactions, (tx) =>
          cleanTransactionData(tx, chain),
        )

        return cleanedTransactions as ResolversParentTypes['PoolTransaction'][]
      } else {
        // Local data is insufficient, will fallback to subgraph
        getLogger().debug(
          'fetchV2Transactions: Local data insufficient, falling back to subgraph',
          {
            chain,
            requestedCount: first,
            localCount: limitedTransactions.length,
            availableCount: filteredTransactions.length,
          },
        )
      }
    } else {
      getLogger().debug('fetchV2Transactions: No local data available, fetching from subgraph', {
        chain,
        requestedCount: first,
      })
    }
  } catch (localError) {
    // If local data fetch fails, continue to subgraph fallback
    getLogger().debug('fetchV2Transactions: Error loading local data, falling back to subgraph', {
      chain,
      error: localError instanceof Error ? localError.message : String(localError),
    })
  }

  // Fallback: Fetch from subgraph
  const chainClient = createChainApolloClient(chain, ProtocolVersionEnum.V2, clientOptions)
  const fetchLimit = timestampCursor ? first * 3 : first
  const timestampFilter = timestampCursor || 9999999999
  const timestampMinFilter = timestampMin || 0
  // Query all transaction types in parallel using allSettled to handle partial failures
  const results = await Promise.allSettled([
    chainClient.query({
      query: GET_V2_ALL_SWAPS_QUERY,
      variables: {
        first: fetchLimit,
        timestampCursor: parseInt(timestampFilter.toString()),
        timestampMin: parseInt(timestampMinFilter.toString()),
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_V2_ALL_MINTS_QUERY,
      variables: {
        first: fetchLimit,
        timestampCursor: parseInt(timestampFilter.toString()),
        timestampMin: parseInt(timestampMinFilter.toString()),
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_V2_ALL_BURNS_QUERY,
      variables: {
        first: fetchLimit,
        timestampCursor: parseInt(timestampFilter.toString()),
        timestampMin: parseInt(timestampMinFilter.toString()),
      },
      fetchPolicy: 'network-only',
    }),
  ])

  // Extract results, using empty data for failed queries
  const swapsResult = results[0].status === 'fulfilled' ? results[0].value : { data: { swaps: [] } }
  const mintsResult = results[1].status === 'fulfilled' ? results[1].value : { data: { mints: [] } }
  const burnsResult = results[2].status === 'fulfilled' ? results[2].value : { data: { burns: [] } }

  // Log errors for failed queries with detailed information
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      const errorMessage =
        result.reason instanceof Error ? result.reason.message : String(result.reason)
      const errorStack = result.reason instanceof Error ? result.reason.stack : undefined
      const isNetworkError =
        errorMessage.includes('fetch failed') ||
        errorMessage.includes('ECONNREFUSED') ||
        errorMessage.includes('timeout') ||
        errorMessage.includes('NetworkError') ||
        errorMessage.includes('Failed to fetch') ||
        errorMessage.includes('aborted') ||
        errorMessage.includes('AbortError')

      const queryType = index === 0 ? 'swaps' : index === 1 ? 'mints' : 'burns'

      if (isNetworkError) {
        // Log network errors at debug level with context
        getLogger().debug(`fetchV2Transactions: Network error fetching ${queryType}`, {
          chain,
          queryType,
          error: errorMessage,
          possibleCauses: [
            'Subgraph service unavailable',
            'Network connectivity issue',
            'Query timeout (30s)',
            'Subgraph URL misconfigured',
          ],
        })
      } else {
        // Log non-network errors (e.g., GraphQL errors, validation errors)
        getLogger().debug(`fetchV2Transactions: Failed to fetch ${queryType}`, {
          chain,
          queryType,
          error: errorMessage,
          stack: errorStack,
        })
      }
    }
  })

  // Transform transactions
  // Note: Subgraph query results are typed as unknown because the exact structure varies
  // The transform functions handle the type conversion to PoolTransaction
  const swaps = (swapsResult.data?.swaps || []).map((swap: SubgraphSwapResult) => {
    const pair = swap.pair || {}
    return transformV2Swap(swap as never, chain, pair as never)
  })

  const mints = (mintsResult.data?.mints || []).map((mint: SubgraphMintResult) => {
    const pair = mint.pair || {}
    return transformV2Mint(mint as never, chain, pair as never)
  })

  const burns = (burnsResult.data?.burns || []).map((burn: SubgraphBurnResult) => {
    const pair = burn.pair || {}
    return transformV2Burn(burn as never, chain, pair as never)
  })

  // Merge all transactions
  const allTransactions = [...swaps, ...mints, ...burns]

  // Remove duplicates by transaction ID
  const uniqueTransactions = Array.from(new Map(allTransactions.map((tx) => [tx.id, tx])).values())

  // Filter by timestamp cursor if provided and limit results
  let filteredTransactions = uniqueTransactions
  if (timestampCursor) {
    filteredTransactions = uniqueTransactions
      .filter((tx) => tx.timestamp < timestampCursor!)
      .slice(0, first)
  } else {
    filteredTransactions = uniqueTransactions.slice(0, first)
  }

  // Sort by timestamp descending
  const sortedTransactions = filteredTransactions.sort((a, b) => b.timestamp - a.timestamp)

  // Clean and validate transaction data
  return cleanArray(sortedTransactions, (tx) =>
    cleanTransactionData(tx as TransactionDataInput, chain),
  )
}

/**
 * Helper function to fetch V3 transactions from subgraph
 *
 * Fetches all V3 transaction types in parallel:
 * - Swaps (SWAP): Token swaps within V3 pools
 * - Mints (ADD): Adding liquidity to V3 pools
 * - Burns (REMOVE): Removing liquidity from V3 pools
 *
 * This ensures we get all types matching frontend PoolTransactionType enum requirements.
 * Uses Promise.allSettled for graceful error handling - if one type fails, others still return.
 *
 * @param chain - The blockchain to query (e.g., 'ETHEREUM', 'POLYGON')
 * @param first - Maximum number of transactions to return per type
 * @param timestampCursor - Optional timestamp cursor for pagination
 * @returns Array of PoolTransaction objects, sorted by timestamp descending
 *
 * @example
 * ```typescript
 * const transactions = await fetchV3Transactions('ETHEREUM', 50, 1234567890)
 * ```
 */
async function fetchV3Transactions(
  chain: Chain,
  first: number,
  timestampCursor?: number,
  clientOptions?: import('../chainApolloClientOptionsFromContext.js').ChainApolloClientOptions,
): Promise<PoolTransaction[]> {
  const chainClient = createChainApolloClient(chain, ProtocolVersionEnum.V3, clientOptions)
  const fetchLimit = timestampCursor ? first * 3 : first
  const timestampFilter = timestampCursor || 9999999999

  // Fetch all transaction types in parallel: swaps (SWAP), mints (ADD), burns (REMOVE)
  // This ensures we get all types matching frontend PoolTransactionType enum
  // Note: These are raw subgraph query results, not transformed PoolTransaction types
  let swaps: SubgraphV3V4Swap[] = []
  let mints: SubgraphV3Mint[] = []
  let burns: SubgraphV3Burn[] = []
  let fetchedCount = 0

  try {
    // Fetch all three types in parallel using Promise.allSettled for graceful error handling
    const [swapsResult, mintsResult, burnsResult] = await Promise.allSettled([
      chainClient.query({
        query: GET_V3_ALL_SWAPS_QUERY,
        variables: {
          first: fetchLimit,
          timestampCursor: parseInt(timestampFilter.toString()),
        },
        fetchPolicy: 'network-only',
        errorPolicy: 'all',
      }),
      chainClient.query({
        query: GET_V3_ALL_MINTS_QUERY,
        variables: {
          first: fetchLimit,
          timestampCursor: parseInt(timestampFilter.toString()),
        },
        fetchPolicy: 'network-only',
        errorPolicy: 'all',
      }),
      chainClient.query({
        query: GET_V3_ALL_BURNS_QUERY,
        variables: {
          first: fetchLimit,
          timestampCursor: parseInt(timestampFilter.toString()),
        },
        fetchPolicy: 'network-only',
        errorPolicy: 'all',
      }),
    ])

    // Process swaps result
    if (swapsResult.status === 'fulfilled') {
      const rawSwaps: unknown[] = Array.isArray(swapsResult.value.data?.swaps)
        ? swapsResult.value.data.swaps
        : []
      swaps = rawSwaps.filter(isSubgraphV3V4Swap)
      if (swapsResult.value.errors && swapsResult.value.errors.length > 0) {
        const errorMessages = swapsResult.value.errors.map((e) => e.message).join('; ')
        getLogger().debug('fetchV3Transactions: GraphQL errors fetching swaps', {
          chain,
          queryType: 'swaps',
          errors: swapsResult.value.errors.map((e) => ({
            message: e.message,
            path: e.path,
            extensions: e.extensions,
          })),
          errorSummary: errorMessages,
        })
      }
    } else {
      const errorMessage =
        swapsResult.reason instanceof Error
          ? swapsResult.reason.message
          : String(swapsResult.reason)
      getLogger().debug('fetchV3Transactions: Failed to fetch swaps', {
        chain,
        queryType: 'swaps',
        error: errorMessage,
      })
    }

    // Process mints result
    if (mintsResult.status === 'fulfilled') {
      const rawMints: unknown[] = Array.isArray(mintsResult.value.data?.mints)
        ? mintsResult.value.data.mints
        : []
      mints = rawMints.filter(isSubgraphV3Mint)
      if (mintsResult.value.errors && mintsResult.value.errors.length > 0) {
        const errorMessages = mintsResult.value.errors.map((e) => e.message).join('; ')
        getLogger().debug('fetchV3Transactions: GraphQL errors fetching mints', {
          chain,
          queryType: 'mints',
          errors: mintsResult.value.errors.map((e) => ({
            message: e.message,
            path: e.path,
            extensions: e.extensions,
          })),
          errorSummary: errorMessages,
        })
      }
    } else {
      const errorMessage =
        mintsResult.reason instanceof Error
          ? mintsResult.reason.message
          : String(mintsResult.reason)
      getLogger().debug('fetchV3Transactions: Failed to fetch mints', {
        chain,
        queryType: 'mints',
        error: errorMessage,
      })
    }

    // Process burns result
    if (burnsResult.status === 'fulfilled') {
      const rawBurns: unknown[] = Array.isArray(burnsResult.value.data?.burns)
        ? burnsResult.value.data.burns
        : []
      burns = rawBurns.filter(isSubgraphV3Burn)
      if (burnsResult.value.errors && burnsResult.value.errors.length > 0) {
        const errorMessages = burnsResult.value.errors.map((e) => e.message).join('; ')
        getLogger().debug('fetchV3Transactions: GraphQL errors fetching burns', {
          chain,
          queryType: 'burns',
          errors: burnsResult.value.errors.map((e) => ({
            message: e.message,
            path: e.path,
            extensions: e.extensions,
          })),
          errorSummary: errorMessages,
        })
      }
    } else {
      const errorMessage =
        burnsResult.reason instanceof Error
          ? burnsResult.reason.message
          : String(burnsResult.reason)
      getLogger().debug('fetchV3Transactions: Failed to fetch burns', {
        chain,
        queryType: 'burns',
        error: errorMessage,
      })
    }

    fetchedCount = swaps.length + mints.length + burns.length
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    const errorStack = error instanceof Error ? error.stack : undefined
    getLogger().debug('fetchV3Transactions: Unexpected error', {
      chain,
      error: errorMessage,
      stack: errorStack,
    })
    // Return empty array on error - caller will handle fallback
    return []
  }

  // ✅ Transform all transaction types (already narrowed at fetch)
  const transformedSwaps = swaps.map((swap) =>
    transformV3V4Swap(swap, chain, ProtocolVersionEnum.V3),
  )
  const transformedMints = mints.map((mint) => transformV3Mint(mint, chain))
  const transformedBurns = burns.map((burn) => transformV3Burn(burn, chain))

  // Combine all transaction types
  const allTransactions = [...transformedSwaps, ...transformedMints, ...transformedBurns]

  // Log fetch statistics
  getLogger().debug('fetchV3Transactions: Fetched transactions from subgraph', {
    chain,
    requestedLimit: fetchLimit,
    fetchedCount,
    swapsCount: swaps.length,
    mintsCount: mints.length,
    burnsCount: burns.length,
    transformedCount: allTransactions.length,
    timestampFilter: timestampFilter !== 9999999999 ? timestampFilter : 'none',
    timestampCursor: timestampCursor || 'none',
  })

  // Filter by timestamp cursor if provided and limit results
  let filteredTransactions = allTransactions
  if (timestampCursor) {
    // Additional client-side filtering for safety (in case subgraph filtering wasn't perfect)
    filteredTransactions = allTransactions
      .filter((tx) => tx.timestamp < timestampCursor!)
      .slice(0, first)
  } else {
    filteredTransactions = allTransactions.slice(0, first)
  }

  // Sort by timestamp descending (most recent first)
  const sortedTransactions = filteredTransactions.sort((a, b) => b.timestamp - a.timestamp)

  // Clean and validate transaction data
  return cleanArray(sortedTransactions, (tx) =>
    cleanTransactionData(tx as TransactionDataInput, chain),
  )
}

/**
 * Helper function to fetch V4 transactions from subgraph
 */
async function fetchV4Transactions(
  chain: Chain,
  first: number,
  timestampCursor?: number,
  clientOptions?: import('../chainApolloClientOptionsFromContext.js').ChainApolloClientOptions,
): Promise<PoolTransaction[]> {
  const chainClient = createChainApolloClient(chain, ProtocolVersionEnum.V4, clientOptions)
  const fetchLimit = timestampCursor ? first * 3 : first
  const timestampFilter = timestampCursor || 9999999999

  // Query all transaction types in parallel using allSettled to handle partial failures
  const results = await Promise.allSettled([
    chainClient.query({
      query: GET_V4_ALL_SWAPS_QUERY,
      variables: {
        first: fetchLimit,
        timestampCursor: parseInt(timestampFilter.toString()),
      },
      fetchPolicy: 'network-only',
    }),
    chainClient.query({
      query: GET_V4_ALL_MODIFY_LIQUIDITYS_QUERY,
      variables: {
        first: fetchLimit,
        timestampCursor: parseInt(timestampFilter.toString()),
      },
      fetchPolicy: 'network-only',
    }),
  ])

  // Extract results, using empty data for failed queries
  const swapsResult = results[0].status === 'fulfilled' ? results[0].value : { data: { swaps: [] } }
  const modifyLiquiditysResult =
    results[1].status === 'fulfilled' ? results[1].value : { data: { modifyLiquiditys: [] } }

  // Log errors for failed queries with detailed information
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      const errorMessage =
        result.reason instanceof Error ? result.reason.message : String(result.reason)
      const errorStack = result.reason instanceof Error ? result.reason.stack : undefined
      const isNetworkError =
        errorMessage.includes('fetch failed') ||
        errorMessage.includes('ECONNREFUSED') ||
        errorMessage.includes('timeout') ||
        errorMessage.includes('NetworkError') ||
        errorMessage.includes('Failed to fetch') ||
        errorMessage.includes('aborted') ||
        errorMessage.includes('AbortError')

      const queryType = index === 0 ? 'swaps' : 'modifyLiquiditys'

      if (isNetworkError) {
        // Log network errors at debug level with context
        getLogger().debug(`fetchV4Transactions: Network error fetching ${queryType}`, {
          chain,
          queryType,
          error: errorMessage,
          possibleCauses: [
            'Subgraph service unavailable',
            'Network connectivity issue',
            'Query timeout (30s)',
            'Subgraph URL misconfigured',
          ],
        })
      } else {
        // Log non-network errors (e.g., GraphQL errors, validation errors)
        getLogger().debug(`fetchV4Transactions: Failed to fetch ${queryType}`, {
          chain,
          queryType,
          error: errorMessage,
          stack: errorStack,
        })
      }
    }
  })

  // Transform transactions (narrow raw Apollo rows before transform)
  const rawSwaps: unknown[] = Array.isArray(swapsResult.data?.swaps) ? swapsResult.data.swaps : []
  const swaps = rawSwaps
    .filter(isSubgraphV3V4Swap)
    .map((swap) => transformV3V4Swap(swap, chain, ProtocolVersionEnum.V4))

  const rawModifyLiquiditys: unknown[] = Array.isArray(
    modifyLiquiditysResult.data?.modifyLiquiditys,
  )
    ? modifyLiquiditysResult.data.modifyLiquiditys
    : []
  const modifyLiquiditys = rawModifyLiquiditys
    .filter(isSubgraphV4ModifyLiquidity)
    .map((modifyLiquidity) => transformV4ModifyLiquidity(modifyLiquidity, chain))

  // Merge all transactions
  const allTransactions = [...swaps, ...modifyLiquiditys]

  // Remove duplicates by transaction ID
  const uniqueTransactions = Array.from(new Map(allTransactions.map((tx) => [tx.id, tx])).values())

  // Filter by timestamp cursor if provided and limit results
  let filteredTransactions = uniqueTransactions
  if (timestampCursor) {
    filteredTransactions = uniqueTransactions
      .filter((tx) => tx.timestamp < timestampCursor!)
      .slice(0, first)
  } else {
    filteredTransactions = uniqueTransactions.slice(0, first)
  }

  // Sort by timestamp descending
  const sortedTransactions = filteredTransactions.sort((a, b) => b.timestamp - a.timestamp)

  // Clean and validate transaction data
  return cleanArray(sortedTransactions, (tx) =>
    cleanTransactionData(tx as TransactionDataInput, chain),
  )
}

/**
 * Helper function to fetch V3 pool from local data source
 *
 * @param chain - Validated chain
 * @param poolId - Pool address (lowercase)
 * @param requestContext - Request context for logging
 * @returns V3Pool if found, null otherwise
 */
async function fetchV3PoolFromLocal(
  chain: Chain,
  poolId: string,
  requestContext: Record<string, unknown>,
): Promise<ResolversParentTypes['V3Pool'] | null> {
  try {
    const { getLocalDataSourceApi, getLocalPool } = await import('../services/localDataService.js')
    const chainId = getChainId(chain)
    const localPool =
      getLocalDataSourceApi().v3Pool(chainId, poolId.toLowerCase()) ??
      getLocalPool(chainId, poolId.toLowerCase())

    if (!localPool) {
      return null
    }

    // Check if it's a V3 pool
    const version = localPool.protocolVersion
    const isV3 = version === 'V3' || (typeof version === 'string' && version.toUpperCase() === 'V3')

    if (!isV3) {
      return null
    }

    getLogger().debug('v3Pool: Found in local data', { ...requestContext, poolId })

    // Clean and validate pool data from local source
    const cleanedPool = cleanPoolData(localPool, chain)
    if (!cleanedPool) {
      return null
    }

    // ✅ 返回完整的 V3Pool 对象，包含所有字段数据，这样 resolver 可以从父对象中获取数据
    // 将 localPool 的数据合并到返回对象中，包括 volume24h, totalLiquidityPercentChange24h, historicalVolume 等
    const poolResult = {
      ...cleanedPool,
      chain,
      address: poolId,
      id: poolId,
      protocolVersion: version as ProtocolVersion,
      // ✅ 包含 LocalPoolDataSource 中的字段，供 resolver 从父对象中获取
      volume24h: localPool.volume24h,
      volumeUSD: localPool.volumeUSD,
      totalLiquidityPercentChange24h: localPool.totalLiquidityPercentChange24h,
      historicalVolume: localPool.historicalVolume,
      priceHistory: localPool.priceHistory,
      totalLiquidity: localPool.totalLiquidity || localPool.totalLiquidityAmount,
      totalValueLockedUSD: localPool.totalValueLockedUSD,
    } as ResolversParentTypes['V3Pool']

    const { getLocalTokenForLookup } = await import('../services/localDataService.js')
    const { enrichPoolTokensWithLocalMarkets } = await import('../utils/poolTokenLocalMarket.js')
    enrichPoolTokensWithLocalMarkets(poolResult, chain, getLocalTokenForLookup)

    return poolResult
  } catch (error) {
    getLogger().debug('v3Pool: Error loading local data', {
      ...requestContext,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Helper function to fetch V3 pool from subgraph
 *
 * @param chain - Validated chain
 * @param poolId - Pool address
 * @param requestContext - Request context for logging
 * @param clientOptions - Optional request-level options (e.g. queryTimeout from variables.subgraphQueryTimeout)
 * @returns V3Pool if found, null otherwise
 */
async function fetchV3PoolFromSubgraph(
  chain: Chain,
  poolId: string,
  requestContext: Record<string, unknown>,
  clientOptions?: import('../chainApolloClientOptionsFromContext.js').ChainApolloClientOptions,
): Promise<ResolversParentTypes['V3Pool'] | null> {
  try {
    getLogger().debug('v3Pool: Fetching from subgraph', { ...requestContext, poolId })

    const chainClient = createChainApolloClient(chain, ProtocolVersionEnum.V3, clientOptions)
    const result = await chainClient.query({
      query: GET_POOL_QUERY,
      variables: { poolId },
      fetchPolicy: 'network-only',
    })

    if (!result.data?.pool) {
      getLogger().warn('v3Pool not found in subgraph', { ...requestContext, poolId })
      return null
    }

    // Clean and validate pool data
    const cleanedPool = cleanPoolData(result.data.pool, chain)
    if (!cleanedPool) {
      getLogger().warn('v3Pool data validation failed', { ...requestContext, poolId })
      return null
    }

    // ✅ 返回完整的 V3Pool 对象，包含所有字段数据
    return {
      ...cleanedPool,
      address: poolId,
      id: poolId,
      protocolVersion: 'V3' as ProtocolVersion,
      chain,
    } as ResolversParentTypes['V3Pool']
  } catch (error) {
    getLogger().debug('v3Pool: Subgraph query failed', {
      ...requestContext,
      error: error instanceof Error ? error.message : String(error),
    })
    throw error
  }
}

/**
 * Helper function to prefetch token data from pool
 *
 * @param pool - Pool data to prefetch tokens from
 * @param requestContext - Request context for logging
 */
function prefetchPoolTokens(
  pool: ResolversParentTypes['V3Pool'] | null,
  requestContext: Record<string, unknown>,
): void {
  if (!pool || typeof pool !== 'object' || !('pool' in pool)) {
    return
  }

  const poolDataSource = pool.pool as LocalPoolDataSource | undefined
  if (!poolDataSource) {
    return
  }

  prefetchTokensFromPools([poolDataSource], {
    prefetchProject: true,
    prefetchMarket: true,
    parallel: true,
  }).catch((error) => {
    getLogger().debug('v3Pool prefetch failed (non-critical)', { ...requestContext, error })
  })
}

/**
 * Build one PushNotification for transactionNotification.push (bridge or generic transaction).
 * Used so clients get contents/viewerHeader/signerHeader for toasts or in-app notifications.
 */
function buildTransactionNotificationPush(
  txHash: string,
  notifyAddress: string,
  kind: 'bridge' | 'transaction',
): ResolversParentTypes['PushNotification'] {
  const title = kind === 'bridge' ? 'Bridge confirmed' : 'Transaction confirmed'
  return {
    __typename: GraphQLTypename.PushNotification,
    id: `push:${txHash.toLowerCase()}`,
    contents: { title, body: txHash },
    notifyAddress: notifyAddress || '',
    viewerHeader: { title },
    signerHeader: { title },
  } as ResolversParentTypes['PushNotification']
}

export const QueryResolvers = {
  Query: {
    /**
     * Get a single V3 pool by address
     *
     * Fetches a V3 Uniswap pool by its address with multi-layer caching and prefetching.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localPools.json) - fastest fallback
     * 3. Subgraph query - on-chain data source
     * 4. Local data fallback - if subgraph fails
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.POOL_DATA)
     * - Cache key includes chain and pool address
     * - Negative caching: null results cached for 1 hour
     *
     * ## Prefetching
     * On cache hit, prefetches token project data in background for faster subsequent queries.
     *
     * ## Solana Support
     * For Solana chains, returns null immediately (Solana doesn't use Uniswap pools).
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments containing chain and pool address
     * @param args.chain - The blockchain to query (e.g., 'ETHEREUM', 'POLYGON')
     * @param args.address - The pool address (contract address)
     * @param context - Apollo Server context with chain and requestId
     * @param info - GraphQL resolve info (optional, for field selection)
     * @returns PoolDataWrapper with pool data and chain, or null if not found
     *
     * @throws {AddressValidator.ValidationError} If chain or address validation fails
     *
     * @example
     * ```graphql
     * query {
     *   v3Pool(chain: ETHEREUM, address: "0x...") {
     *     pool {
     *       id
     *       token0 { symbol }
     *       token1 { symbol }
     *     }
     *   }
     * }
     * ```
     */
    v3Pool: async (
      _: ResolversParentTypes['Query'],
      args: QueryV3PoolArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['V3Pool'] | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['V3Pool'] | null>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return null
      }
      const argsFromInfo = extractFieldArguments(info, 'v3Pool') ?? {}
      const params: QueryV3PoolArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        address: (argsFromInfo.address as string) ?? args.address,
      }
      const { chain, address } = params
      const requestContext = createErrorContext(
        'v3Pool',
        { chain, address },
        context.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance<ResolversParentTypes['V3Pool'] | null>(
        'v3Pool',
        async (): Promise<ResolversParentTypes['V3Pool'] | null> => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(chain, 'v3Pool')

            // Solana doesn't use Uniswap pools
            const solanaResult = handleSolanaChain<null>(
              validatedChain,
              'v3Pool',
              'null',
              context.cacheDataSource.CacheKeys.query({
                field: 'v3Pool',
                chain: validatedChain,
                address,
              }),
              context.cacheDataSource.CACHE_TTL.POOL_DATA,
            )
            if (solanaResult !== null) {
              return solanaResult as ResolversParentTypes['V3Pool'] | null
            }

            const validatedAddress = AddressValidator.validate(address, 'address')
            const poolId = validatedAddress
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'v3Pool',
              chain: validatedChain,
              address: poolId,
            })

            // Check cache first
            const cached = context.cacheDataSource.getCached<ResolversParentTypes['V3Pool'] | null>(
              cacheKey,
            )
            if (cached) {
              getLogger().debug('v3Pool cache HIT', { ...requestContext, cacheKey })
              prefetchPoolTokens(cached, requestContext)
              return cached
            }

            getLogger().debug('v3Pool cache MISS, trying local data first', {
              ...requestContext,
              cacheKey,
            })

            // Try local data first
            let poolData = await fetchV3PoolFromLocal(validatedChain, poolId, requestContext)
            if (poolData) {
              context.cacheDataSource.setCached(
                cacheKey,
                poolData,
                context.cacheDataSource.CACHE_TTL.POOL_DATA,
              )
              prefetchPoolTokens(poolData, requestContext)
              return poolData
            }

            // If local data not found, try subgraph
            try {
              poolData = await fetchV3PoolFromSubgraph(
                validatedChain,
                poolId,
                requestContext,
                getChainApolloClientOptionsFromContext(context),
              )
              if (poolData) {
                context.cacheDataSource.setCached(
                  cacheKey,
                  poolData,
                  context.cacheDataSource.CACHE_TTL.POOL_DATA,
                )
                prefetchPoolTokens(poolData, requestContext)
                return poolData
              }
            } catch (subgraphError) {
              // If subgraph fails, try local data as final fallback
              getLogger().debug('v3Pool: Subgraph failed, trying local data as final fallback', {
                ...requestContext,
                error:
                  subgraphError instanceof Error ? subgraphError.message : String(subgraphError),
              })

              poolData = await fetchV3PoolFromLocal(validatedChain, poolId, requestContext)
              if (poolData) {
                context.cacheDataSource.setCached(
                  cacheKey,
                  poolData,
                  context.cacheDataSource.CACHE_TTL.POOL_DATA,
                )
                prefetchPoolTokens(poolData, requestContext)
                return poolData
              }

              // 本地无 V3 数据时（可能是 V2/V4 池地址），静默返回 null，不抛出（避免误报 "v3Pool failed"）
              return null
            }

            return null
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('v3Pool', error, requestContext)
              return null
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('v3Pool', error, requestContext)
        return null
      })
    },

    /**
     * Get top V3 pools by TVL
     *
     * Fetches the top V3 pools sorted by Total Value Locked (TVL) with pagination support.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localPools.json) - filters and sorts V3 pools
     * 3. No subgraph fallback - uses local data only for performance
     *
     * ## Filtering & Sorting
     * - Filters pools by protocol version (V3 only)
     * - Sorts by TVL descending
     * - Supports token filter (filters pools containing the specified token)
     * - Supports TVL cursor for pagination
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.POOL_LIST)
     * - Cache key includes chain, first, tvlCursor, and tokenFilter
     * - Empty results are not cached (allows re-querying)
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.first - Maximum number of pools to return (max 1000)
     * @param args.tvlCursor - Optional TVL cursor for pagination (returns pools with TVL less than this)
     * @param args.tokenFilter - Optional token address to filter pools containing this token
     * @param context - Apollo Server context
     * @returns Array of PoolDataWrapper objects, sorted by TVL descending
     *
     * @example
     * ```graphql
     * query {
     *   topV3Pools(chain: ETHEREUM, first: 10, tvlCursor: 1000000) {
     *     pool {
     *       id
     *       totalValueLockedUSD
     *     }
     *   }
     * }
     * ```
     */
    topV3Pools: async (
      parent: ResolversParentTypes['Query'],
      args: QueryTopV3PoolsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['V3Pool']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['V3Pool']>>(
        info,
        context.cacheDataSource,
        parent,
      )
      if (cached != null) {
        return cached
      }
      const fieldCtx = getQueryResolverFieldContext(info, 'topV3Pools')
      if (fieldCtx.requestedChildFields.some((f) => f === 'pools')) {
        return []
      }
      // ✅ 显式用 extractFieldArguments(info) 取 args，与 resolveFieldCache 的 CacheKeys.query 一致
      const argsFromInfo = extractFieldArguments(info, 'topV3Pools') ?? {}
      const params: QueryTopV3PoolsArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        first: (argsFromInfo.first as number) ?? args.first,
        tvlCursor: (argsFromInfo.tvlCursor as number | undefined) ?? args.tvlCursor,
        tokenFilter: (argsFromInfo.tokenFilter as string | undefined) ?? args.tokenFilter,
      }
      const { chain, first, tvlCursor, tokenFilter } = params
      const requestContext = createErrorContext(
        'topV3Pools',
        { chain, first, tvlCursor, tokenFilter },
        context.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance<Array<ResolversParentTypes['V3Pool']>>(
        'topV3Pools',
        async (): Promise<Array<ResolversParentTypes['V3Pool']>> => {
          try {
            // Validate inputs（chain 走 chainService）
            const validatedChain = validateChainWithWarning(chain, 'topV3Pools')

            // Solana doesn't use Uniswap pools
            if (isSolanaChain(validatedChain)) {
              getLogger().debug('topV3Pools: Solana chain has no Uniswap pools', requestContext)
              const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
              const validatedTvlCursor = AddressValidator.validateNumeric(
                tvlCursor,
                'tvlCursor',
                0,
                undefined,
                true,
              )
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'topV3Pools',
                chain: validatedChain,
                first: validatedFirst,
                tvlCursor: validatedTvlCursor ?? undefined,
                tokenFilter: tokenFilter || undefined,
              })
              context.cacheDataSource.setCached(
                cacheKey,
                [],
                context.cacheDataSource.CACHE_TTL.POOL_LIST,
              )
              return []
            }

            const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
            const validatedTvlCursor = AddressValidator.validateNumeric(
              tvlCursor,
              'tvlCursor',
              0,
              undefined,
              true,
            )
            const validatedTokenFilter = tokenFilter
              ? AddressValidator.validate(tokenFilter, 'tokenFilter')
              : undefined

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'topV3Pools',
              chain: validatedChain,
              first: validatedFirst,
              tvlCursor: validatedTvlCursor ?? undefined,
              tokenFilter: validatedTokenFilter,
            })

            // Check cache first
            const cached = context.cacheDataSource.getCached<PoolDataArray | null>(cacheKey)
            if (cached) {
              // If cached data is empty array, clear cache and re-query to check if local data is now available
              if (Array.isArray(cached) && cached.length === 0) {
                getLogger().debug(
                  'topV3Pools cache HIT but empty, clearing cache and re-querying local data',
                  {
                    ...requestContext,
                    cacheKey,
                  },
                )
                const { clearCacheKey } = await import('../utils/graphQLcache.js')
                clearCacheKey(cacheKey)
                // Fall through to re-query local data
              } else {
                getLogger().debug('topV3Pools cache HIT', {
                  ...requestContext,
                  cacheKey,
                  count: cached.length,
                })
                prefetchTokensFromPools(
                  cached
                    .map((item) => (item.pool || item) as LocalPoolDataSource)
                    .filter((p): p is LocalPoolDataSource => p !== undefined),
                  {
                    prefetchProject: true,
                    prefetchMarket: true,
                    parallel: true,
                  },
                ).catch((error) => {
                  getLogger().debug('topV3Pools prefetch failed (non-critical)', {
                    ...requestContext,
                    error,
                  })
                })

                // ✅ Extract pool objects from cached array using extractV3PoolsFromArray
                // This ensures proper extraction from parent objects matching GraphQL schema
                return extractV3PoolsFromArray(cached, validatedChain)
              }
            }

            getLogger().debug('topV3Pools cache MISS, trying local data first', {
              ...requestContext,
              cacheKey,
              validatedFirst,
            })

            // Priority: Always try local data first (for all supported chains)
            let pools: Array<ResolversParentTypes['V3Pool']> = []
            try {
              // Skip local data only for UNKNOWN_CHAIN and SOLANA（chainService 统一提供）
              if (!isSupportedChainForLocalData(validatedChain)) {
                getLogger().debug(
                  'topV3Pools: Chain not supported for local data, returning empty array',
                  {
                    ...requestContext,
                    validatedChain,
                    note: 'Using local data source only, no subgraph fallback',
                  },
                )
              } else {
                const { getLocalPoolsByChainId } = await import('../services/localDataService.js')
                const localPools = getLocalPoolsByChainId(getChainId(validatedChain))

                // Always log local pools info for debugging (even if empty)
                const localPoolsInfo = {
                  ...requestContext,
                  localPoolCount: localPools.length,
                  samplePool: localPools[0]
                    ? {
                        chain: localPools[0].chain,
                        chainId: localPools[0].chainId,
                        protocolVersion: localPools[0].protocolVersion,
                        id: localPools[0].id,
                        address: localPools[0].address,
                      }
                    : null,
                  allProtocolVersions:
                    localPools.length > 0
                      ? [
                          ...new Set(
                            localPools.map((p: LocalPoolDataSource) =>
                              String(p.protocolVersion || 'undefined'),
                            ),
                          ),
                        ]
                      : [],
                }
                getLogger().debug('topV3Pools: Local pools retrieved', localPoolsInfo)

                // Filter V3 pools (check protocolVersion or version field)
                const v3Pools = localPools.filter((pool: LocalPoolDataSource) => {
                  const version = pool.protocolVersion
                  const versionStr = version === ProtocolVersionEnum.V3 ? 'V3' : String(version)
                  const isV3 =
                    version === ProtocolVersionEnum.V3 ||
                    versionStr === 'V3' ||
                    versionStr === 'v3' ||
                    (typeof versionStr === 'string' && versionStr.includes('V3'))

                  // Debug: Log first few pools that don't match V3
                  if (localPools.indexOf(pool) < 3 && !isV3) {
                    getLogger().debug(`[topV3Pools] Pool not matching V3 filter:`, {
                      chain: pool.chain,
                      chainId: pool.chainId,
                      protocolVersion: pool.protocolVersion,
                      extractedVersion: version,
                      isV3,
                    })
                  }

                  return isV3
                })

                // Always log V3 filtering results (even if no pools)
                const v3FilteringInfo = {
                  ...requestContext,
                  totalLocalPools: localPools.length,
                  v3PoolCount: v3Pools.length,
                  protocolVersions:
                    localPools.length > 0
                      ? [
                          ...new Set(
                            localPools
                              .slice(0, 10)
                              .map((p: LocalPoolDataSource) =>
                                String(p.protocolVersion || 'undefined'),
                              ),
                          ),
                        ]
                      : [],
                  sampleV3Pool: v3Pools[0]
                    ? {
                        chain: v3Pools[0].chain,
                        chainId: v3Pools[0].chainId,
                        protocolVersion: v3Pools[0].protocolVersion,
                        id: v3Pools[0].id,
                        address: v3Pools[0].address,
                      }
                    : null,
                  sampleLocalPool: localPools[0]
                    ? {
                        chain: localPools[0].chain,
                        chainId: localPools[0].chainId,
                        protocolVersion: localPools[0].protocolVersion,
                        id: localPools[0].id,
                        address: localPools[0].address,
                      }
                    : null,
                }
                getLogger().debug('topV3Pools: V3 pool filtering', v3FilteringInfo)

                if (v3Pools.length > 0) {
                  // Sort by TVL (descending) - extract TVL value from various formats
                  const getTVL = (pool: LocalPoolDataSource): number => {
                    const tvlValue = pool.totalValueLockedUSD
                    if (typeof tvlValue === 'object' && tvlValue !== null && 'value' in tvlValue) {
                      const value = (tvlValue as { value: string | number }).value
                      return typeof value === 'string' ? parseFloat(value) : value || 0
                    }
                    return typeof tvlValue === 'string'
                      ? parseFloat(tvlValue)
                      : typeof tvlValue === 'number'
                      ? tvlValue
                      : 0
                  }
                  v3Pools.sort(
                    (a: LocalPoolDataSource, b: LocalPoolDataSource) => getTVL(b) - getTVL(a),
                  )

                  // Rank + filter on raw local rows, then clean only a small top window.
                  // Cleaning tens of thousands of V3 pools before slice caused 7s+ GraphQL HTTP_SLOW in diary.
                  let rankedV3Pools = v3Pools
                  if (validatedTokenFilter) {
                    rankedV3Pools = rankedV3Pools.filter((pool) => {
                      const token0Id =
                        pool.token0?.address?.toLowerCase() || pool.token0?.id?.toLowerCase() || ''
                      const token1Id =
                        pool.token1?.address?.toLowerCase() || pool.token1?.id?.toLowerCase() || ''
                      return token0Id === validatedTokenFilter || token1Id === validatedTokenFilter
                    })
                  }
                  if (validatedTvlCursor !== null && validatedTvlCursor !== undefined) {
                    rankedV3Pools = rankedV3Pools.filter(
                      (pool) => getTVL(pool) < validatedTvlCursor!,
                    )
                  }
                  const cleanBudget = Math.min(
                    rankedV3Pools.length,
                    Math.max(validatedFirst * 3, validatedFirst + 16),
                  )
                  rankedV3Pools = rankedV3Pools.slice(0, cleanBudget)

                  // ✅ Clean and convert LocalPoolDataSource to V3Pool format
                  // This ensures complete matching with frontend GraphQL schema
                  const cleanedPools = cleanArray(rankedV3Pools, (pool) =>
                    cleanPoolData(pool as PoolDataInput, validatedChain),
                  ).filter(Boolean)
                  const poolsData = cleanedPools.map((pool) => ({
                    pool,
                    chain: validatedChain,
                  }))

                  // ✅ Extract V3Pool objects from parent wrappers before filtering
                  // This ensures we work with actual V3Pool objects matching GraphQL schema
                  let extractedPools = poolsData
                    .map((p) => {
                      if ('pool' in p && p.pool) {
                        const pool = p.pool
                        // If it's LocalPoolDataSource, clean it and merge volume/liquidity for resolvers
                        if ('protocolVersion' in pool && 'chainId' in pool) {
                          const localPool = pool as LocalPoolDataSource
                          const cleaned = cleanPoolData(localPool, validatedChain)
                          if (!cleaned) {
                            return null
                          }
                          return {
                            ...cleaned,
                            volume24h: localPool.volume24h,
                            volume30d: localPool.volume30d,
                            volumeUSD: localPool.volumeUSD,
                            totalLiquidity:
                              localPool.totalLiquidity || localPool.totalLiquidityAmount,
                            totalValueLockedUSD: localPool.totalValueLockedUSD,
                            totalLiquidityPercentChange24h:
                              localPool.totalLiquidityPercentChange24h,
                            historicalVolume: localPool.historicalVolume,
                          } as ResolversParentTypes['V3Pool']
                        }
                        // Otherwise, assume it's already a V3Pool
                        return pool as ResolversParentTypes['V3Pool']
                      }
                      return null
                    })
                    .filter((p): p is ResolversParentTypes['V3Pool'] => {
                      // Ensure pool is a valid V3Pool matching GraphQL schema
                      return (
                        p !== null &&
                        p !== undefined &&
                        typeof p === 'object' &&
                        'address' in p &&
                        typeof (p as ResolversParentTypes['V3Pool']).address === 'string'
                      )
                    })

                  // Apply token filter if specified
                  if (validatedTokenFilter) {
                    const filtered = extractedPools.filter((pool) => {
                      // Extract token IDs from V3Pool object (matching GraphQL schema)
                      const token0Id =
                        (
                          pool.token0 as { id?: string; address?: string } | undefined
                        )?.id?.toLowerCase() ||
                        (
                          pool.token0 as { id?: string; address?: string } | undefined
                        )?.address?.toLowerCase() ||
                        ''
                      const token1Id =
                        (
                          pool.token1 as { id?: string; address?: string } | undefined
                        )?.id?.toLowerCase() ||
                        (
                          pool.token1 as { id?: string; address?: string } | undefined
                        )?.address?.toLowerCase() ||
                        ''
                      return token0Id === validatedTokenFilter || token1Id === validatedTokenFilter
                    })
                    if (filtered.length > 0) {
                      extractedPools = filtered
                      getLogger().debug('topV3Pools: Using local data with token filter', {
                        ...requestContext,
                        localPoolCount: extractedPools.length,
                        tokenFilter: validatedTokenFilter,
                      })
                    } else {
                      extractedPools = []
                    }
                  }

                  // Apply TVL cursor if specified
                  if (
                    validatedTvlCursor !== null &&
                    validatedTvlCursor !== undefined &&
                    extractedPools.length > 0
                  ) {
                    extractedPools = extractedPools.filter((pool) => {
                      const tvlUSD = getPoolTvlUsd(pool) || 0
                      return tvlUSD < validatedTvlCursor!
                    })
                  }

                  // Limit to requested count
                  pools = extractedPools.slice(0, validatedFirst)

                  // Cache the result
                  if (pools.length > 0) {
                    const poolsDataToCache = pools.map((pool) => ({
                      pool,
                      chain: validatedChain,
                    }))
                    context.cacheDataSource.setCached(
                      cacheKey,
                      poolsDataToCache,
                      context.cacheDataSource.CACHE_TTL.POOL_LIST,
                    )

                    getLogger().debug('topV3Pools: Using local data', {
                      ...requestContext,
                      localPoolCount: pools.length,
                      requestedCount: validatedFirst,
                      hasTokenFilter: !!validatedTokenFilter,
                      hasTvlCursor: validatedTvlCursor !== null && validatedTvlCursor !== undefined,
                    })
                  } else {
                    getLogger().debug(
                      'topV3Pools: Local V3 pools filtered to empty, returning empty array',
                      {
                        ...requestContext,
                        originalV3PoolCount: v3Pools.length,
                        tokenFilter: validatedTokenFilter,
                        note: 'Using local data source only, no subgraph fallback',
                        tvlCursor: validatedTvlCursor,
                      },
                    )
                  }
                } else {
                  // Log when no V3 pools found - this is important for debugging
                  getLogger().debug('topV3Pools: No local V3 pools found, returning empty array', {
                    ...requestContext,
                    totalLocalPools: localPools.length,
                    validatedChain,
                    protocolVersions:
                      localPools.length > 0
                        ? [
                            ...new Set(
                              localPools
                                .slice(0, 20)
                                .map((p: LocalPoolDataSource) =>
                                  String(p.protocolVersion || 'undefined'),
                                ),
                            ),
                          ]
                        : [],
                    note: 'Using local data source only, no subgraph fallback',
                  })
                }
              }
            } catch (error) {
              getLogger().debug('topV3Pools: Error loading local data, returning empty array', {
                ...requestContext,
                error: error instanceof Error ? error.message : String(error),
                note: 'Using local data source only, no subgraph fallback',
              })
            }

            // Use local data only - no subgraph fallback
            // If local data is available (even if less than requested), return it
            // If no local data, return empty array
            if (pools.length === 0) {
              // Log when no data found - this is important for debugging
              getLogger().debug('topV3Pools: No local data available, returning empty array', {
                ...requestContext,
                cacheKey,
                validatedFirst,
                note: 'Using local data source only, no subgraph fallback',
              })
            } else {
              // Log when using local data (even if less than requested)
              getLogger().debug('topV3Pools: Using local data', {
                ...requestContext,
                localPoolCount: pools.length,
                requestedCount: validatedFirst,
                note:
                  pools.length < validatedFirst
                    ? 'Returning available local data (less than requested)'
                    : 'Returning full local data',
              })
            }

            // ✅ 列表只包含 cleanPoolData(pool, chain) !== null 的项，保证每条符合 schema V3Pool（含 address: String!）
            const cleanedPools = cleanArray(pools, (pool) =>
              cleanPoolData(pool as PoolDataInput, validatedChain),
            )

            // Log cleaning results for debugging
            if (pools.length > 0 && cleanedPools.length === 0) {
              getLogger().warn('topV3Pools: All pools filtered out by cleanPoolData', {
                ...requestContext,
                originalPoolCount: pools.length,
                cleanedPoolCount: cleanedPools.length,
                samplePool:
                  pools[0] &&
                  'pool' in pools[0] &&
                  pools[0].pool &&
                  typeof pools[0].pool === 'object'
                    ? {
                        id: (pools[0].pool as { id?: string }).id || '',
                        address: (pools[0].pool as { address?: string }).address || '',
                        protocolVersion: (pools[0].pool as { protocolVersion?: ProtocolVersion })
                          .protocolVersion,
                      }
                    : null,
              })
            }

            // Filter by token if specified
            let filteredPools = cleanedPools
            if (validatedTokenFilter) {
              filteredPools = cleanedPools.filter((pool) => {
                const token0Id =
                  pool?.token0?.address?.toLowerCase() || pool?.token0?.id?.toLowerCase() || ''
                const token1Id =
                  pool?.token1?.address?.toLowerCase() || pool?.token1?.id?.toLowerCase() || ''
                return token0Id === validatedTokenFilter || token1Id === validatedTokenFilter
              })
              getLogger().debug('topV3Pools filtered by token', {
                ...requestContext,
                beforeFilter: cleanedPools.length,
                afterFilter: filteredPools.length,
                tokenFilter: validatedTokenFilter,
              })
            }

            // Filter by TVL cursor if specified
            if (validatedTvlCursor !== null && validatedTvlCursor !== undefined) {
              filteredPools = filteredPools.filter((pool) => {
                const tvl = parseFloat(pool?.totalValueLockedUSD || '0')
                return tvl < validatedTvlCursor!
              })
            }

            // Limit to requested count
            filteredPools = filteredPools.slice(0, validatedFirst)

            // Use full pool data when available (from local data with volume24h, volume30d, totalLiquidity, etc.)
            // so resolvers can serve usePoolData / usePoolsFromTokenAddress without subgraph fallback
            const poolByKey = new Map(
              pools.map((p) => [(p.address || p.id || '').toLowerCase(), p]),
            )
            const poolData: Array<ResolversParentTypes['V3Pool']> = filteredPools.map((pool) => {
              const fullPool = poolByKey.get((pool.address || pool.id || '').toLowerCase())
              if (
                fullPool &&
                typeof fullPool === 'object' &&
                ('volume24h' in fullPool || 'totalLiquidity' in fullPool)
              ) {
                return fullPool as ResolversParentTypes['V3Pool']
              }
              return {
                chain: validatedChain,
                address: pool.address || pool.id || '',
                id: pool.id || pool.address || '',
                protocolVersion:
                  (pool.protocolVersion as ProtocolVersion) || ('V3' as ProtocolVersion),
              } as ResolversParentTypes['V3Pool']
            })

            // Only cache non-empty results; store as PoolDataArray for extractV3PoolsFromArray on cache hit
            if (poolData.length > 0) {
              const poolsDataToCache = poolData.map((pool) => ({ pool, chain: validatedChain }))
              context.cacheDataSource.setCached(
                cacheKey,
                poolsDataToCache,
                context.cacheDataSource.CACHE_TTL.POOL_LIST,
              )
            } else {
              getLogger().debug(
                'topV3Pools: Not caching empty result, will re-query on next request',
                {
                  ...requestContext,
                  cacheKey,
                },
              )
            }

            // Prefetch token project data in background
            prefetchTokensFromPools(filteredPools, {
              prefetchProject: true,
              prefetchMarket: true,
              parallel: true,
            }).catch((error) => {
              getLogger().debug('topV3Pools prefetch failed (non-critical)', {
                ...requestContext,
                error,
              })
            })

            getLogger().debug('topV3Pools query completed', {
              ...requestContext,
              resultCount: poolData.length,
              requestedCount: validatedFirst,
            })

            return poolData
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('topV3Pools', error, requestContext)
              return []
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('topV3Pools', error, requestContext)
        return []
      })
    },

    /**
     * Get V3 pools for a token pair
     *
     * Finds all V3 pools containing the specified token pair (token0 and token1).
     * Supports finding pools regardless of token order (token0/token1 or token1/token0).
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localPools.json) - filters pools by token pair
     * 3. Subgraph query - fallback if local data returns no pools
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.POOL_LIST)
     * - Cache key includes chain, token0, and token1 addresses
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.token0 - First token address
     * @param args.token1 - Second token address
     * @param context - Apollo Server context
     * @returns Array of PoolDataArray objects containing matching pools
     *
     * @example
     * ```graphql
     * query {
     *   v3PoolsForTokenPair(
     *     chain: ETHEREUM
     *     token0: "0x..."
     *     token1: "0x..."
     *   ) {
     *     pool { id }
     *   }
     * }
     * ```
     */
    v3PoolsForTokenPair: async (
      parent: ResolversParentTypes['Query'],
      args: QueryV3PoolsForTokenPairArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['V3Pool']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        PoolDataArray | Array<ResolversParentTypes['V3Pool']>
      >(info, context.cacheDataSource, parent)
      if (cached != null && Array.isArray(cached)) {
        if (
          cached.length > 0 &&
          typeof cached[0] === 'object' &&
          cached[0] !== null &&
          'pool' in cached[0]
        ) {
          return (cached as PoolDataArray)
            .map((p) => p.pool)
            .filter((p): p is ResolversParentTypes['V3Pool'] => p != null)
        }
        return cached as Array<ResolversParentTypes['V3Pool']>
      }
      const fieldCtx = getQueryResolverFieldContext(info, 'v3PoolsForTokenPair')
      if (fieldCtx.requestedChildFields.some((f) => f === 'pools')) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'v3PoolsForTokenPair') ?? {}
      const params: QueryV3PoolsForTokenPairArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        token0: (argsFromInfo.token0 as string) ?? args.token0,
        token1: (argsFromInfo.token1 as string) ?? args.token1,
      }
      const { chain, token0, token1 } = params
      const requestContext = createErrorContext(
        'v3PoolsForTokenPair',
        { chain, token0, token1 },
        context.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance<Array<ResolversParentTypes['V3Pool']>>(
        'v3PoolsForTokenPair',
        async (): Promise<Array<ResolversParentTypes['V3Pool']>> => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(
              chain,
              'v3PoolsForTokenPair',
            )

            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(validatedChain)) {
              getLogger().debug(
                'v3PoolsForTokenPair: Solana chain has no Uniswap pools',
                requestContext,
              )
              // ✅ 缓存 Solana 的空结果
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'v3PoolsForTokenPair',
                chain: validatedChain,
                token0: token0.toLowerCase(),
                token1: token1.toLowerCase(),
              })
              context.cacheDataSource.setCached(
                cacheKey,
                [],
                context.cacheDataSource.CACHE_TTL.POOL_LIST,
              )
              return []
            }

            const { token0: validatedToken0, token1: validatedToken1 } =
              AddressValidator.validateTokenPair(token0, token1)

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'v3PoolsForTokenPair',
              chain: validatedChain,
              token0: validatedToken0,
              token1: validatedToken1,
            })

            // Check cache first
            const cached = context.cacheDataSource.getCached<PoolDataArray | null>(cacheKey)
            if (cached) {
              getLogger().debug('v3PoolsForTokenPair cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.length,
              })
              prefetchTokensFromPools(
                cached
                  .map((p) => p.pool)
                  .filter((p): p is V3Pool | V4Pool | LocalPoolDataSource => p !== undefined),
                {
                  prefetchProject: true,
                  prefetchMarket: true,
                  parallel: true,
                },
              ).catch((error) => {
                getLogger().debug('v3PoolsForTokenPair prefetch failed (non-critical)', {
                  ...requestContext,
                  error,
                })
              })

              // Extract pool objects from cached array
              return extractV3PoolsFromArray(cached, validatedChain)
            }

            // 优先级 1: 从本地数据源获取（最快，最可靠）
            getLogger().debug(
              'v3PoolsForTokenPair cache MISS, trying local data source first (priority 1)',
              {
                ...requestContext,
                cacheKey,
              },
            )

            let poolData: Array<{ pool?: V3Pool | V4Pool | LocalPoolDataSource }> = []
            try {
              const { getLocalPoolsForTokenPair } = await import('../services/localDataService.js')
              const localPools = getLocalPoolsForTokenPair(
                getChainId(validatedChain),
                (validatedToken0 || '').toLowerCase() as string,
                (validatedToken1 || '').toLowerCase() as string,
              )

              if (localPools.length > 0) {
                // 过滤出 V3 池子
                const v3LocalPools = localPools.filter((pool: LocalPoolDataSource) => {
                  const version = pool.protocolVersion
                  const versionStr = version === ProtocolVersionEnum.V3 ? 'V3' : String(version)
                  return (
                    version === ProtocolVersionEnum.V3 ||
                    versionStr === 'V3' ||
                    versionStr.includes('V3')
                  )
                })

                if (v3LocalPools.length > 0) {
                  // Clean and validate pool data
                  const cleanedPools = cleanArray(v3LocalPools, (pool) =>
                    cleanPoolData(pool as PoolDataInput, validatedChain),
                  )

                  poolData = cleanedPools.map((pool) => ({
                    pool,
                    chain: validatedChain,
                  })) as Array<{ pool: LocalPoolDataSource; chain: Chain }>

                  getLogger().info(
                    'v3PoolsForTokenPair: Found pools in local data source (priority 1)',
                    {
                      ...requestContext,
                      cacheKey,
                      localPoolsCount: v3LocalPools.length,
                      cleanedPoolsCount: poolData.length,
                    },
                  )

                  // Cache the result
                  context.cacheDataSource.setCached(
                    cacheKey,
                    poolData,
                    context.cacheDataSource.CACHE_TTL.POOL_LIST,
                  )

                  // Prefetch token project data in background
                  prefetchTokensFromPools(
                    poolData
                      .map((p: { pool?: V3Pool | V4Pool | LocalPoolDataSource }) => p.pool)
                      .filter((p): p is V3Pool | V4Pool | LocalPoolDataSource => p !== undefined),
                    {
                      prefetchProject: true,
                      prefetchMarket: true,
                      parallel: true,
                    },
                  ).catch((error) => {
                    getLogger().debug('v3PoolsForTokenPair prefetch failed (non-critical)', {
                      ...requestContext,
                      error,
                    })
                  })

                  // Extract pool objects from poolData array
                  return extractV3PoolsFromArray(poolData as PoolDataArray, validatedChain)
                }
              }
            } catch (error) {
              getLogger().debug(
                'v3PoolsForTokenPair: Local data source failed or returned no pools, trying subgraph (priority 2)',
                {
                  ...requestContext,
                  cacheKey,
                  error: error instanceof Error ? error.message : String(error),
                },
              )
            }

            // 优先级 2: 如果本地数据源返回空结果，尝试从子图获取（回退）
            if (poolData.length === 0) {
              getLogger().debug(
                'v3PoolsForTokenPair: Local data source returned no pools, trying subgraph as fallback (priority 2)',
                {
                  ...requestContext,
                  cacheKey,
                },
              )

              try {
                // Use chain-specific client
                const chainClient = createChainApolloClient(
                  validatedChain,
                  ProtocolVersionEnum.V3,
                  getChainApolloClientOptionsFromContext(context),
                )

                const result = await chainClient.query({
                  query: GET_POOLS_FOR_TOKEN_PAIR_QUERY,
                  variables: {
                    token0: validatedToken0,
                    token1: validatedToken1,
                  },
                  fetchPolicy: 'network-only',
                })

                const pools = result.data?.pools || []

                // Clean pool data
                const cleanedPools = cleanArray(pools, (pool) =>
                  cleanPoolData(pool as PoolDataInput, validatedChain),
                )

                poolData = cleanedPools.map((pool) => ({
                  pool,
                  chain: validatedChain,
                })) as Array<{ pool: LocalPoolDataSource; chain: Chain }>

                // Cache the result
                context.cacheDataSource.setCached(
                  cacheKey,
                  poolData,
                  context.cacheDataSource.CACHE_TTL.POOL_LIST,
                )

                // Prefetch token project data in background
                prefetchTokensFromPools(
                  poolData
                    .map((p: { pool?: V3Pool | V4Pool | LocalPoolDataSource }) => p.pool)
                    .filter((p): p is V3Pool | V4Pool | LocalPoolDataSource => p !== undefined),
                  {
                    prefetchProject: true,
                    prefetchMarket: true,
                    parallel: true,
                  },
                ).catch((error) => {
                  getLogger().debug('v3PoolsForTokenPair prefetch failed (non-critical)', {
                    ...requestContext,
                    error,
                  })
                })
              } catch (subgraphError) {
                getLogger().error('v3PoolsForTokenPair: Failed to fetch pools from subgraph', {
                  ...requestContext,
                  cacheKey,
                  error:
                    subgraphError instanceof Error ? subgraphError.message : String(subgraphError),
                })
                // Return empty array if subgraph also fails
                return []
              }
            }

            getLogger().debug('v3PoolsForTokenPair query completed', {
              ...requestContext,
              resultCount: poolData.length,
              source: poolData.length > 0 ? 'local' : 'subgraph',
            })

            // Extract pool objects from poolData array
            return extractV3PoolsFromArray(poolData as PoolDataArray, validatedChain)
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('v3PoolsForTokenPair', error, requestContext)
              return []
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('v3PoolsForTokenPair', error, {
          ...requestContext,
          requestId: requestContext.requestId || (`req_${getCurrentTimestamp()}` as string),
        })
        return []
      })
    },

    /**
     * Get V3 transactions
     *
     * Fetches V3 pool transactions (swaps, mints, burns) with rate limiting and error handling.
     * Combines all transaction types to match frontend PoolTransactionType enum requirements.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source - fallback if subgraph fails
     * 3. Subgraph queries - fetches swaps, mints, burns in parallel
     *
     * ## Rate Limiting
     * - Rate limit key: `{chain}:v3Transactions`
     * - Prevents subgraph overload
     * - Returns empty array if rate limit exceeded (graceful degradation)
     *
     * ## Transaction Types
     * - Swaps (SWAP): Token swaps within V3 pools
     * - Mints (ADD): Adding liquidity to V3 pools
     * - Burns (REMOVE): Removing liquidity from V3 pools
     *
     * ## Caching
     * - Uses tiered caching with 'transactionData' tier
     * - Cache key includes chain, first, and timestampCursor
     *
     * ## Error Handling
     * - Network errors: Retry with exponential backoff (max 2 retries)
     * - Rate limit exceeded: Returns empty array with warning log
     * - Subgraph failures: Falls back to local data source
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.first - Maximum number of transactions to return (max 1000)
     * @param args.timestampCursor - Optional timestamp cursor for pagination
     * @param context - Apollo Server context with requestId
     * @returns Array of PoolTransaction objects, sorted by timestamp descending
     *
     * @example
     * ```graphql
     * query {
     *   v3Transactions(chain: ETHEREUM, first: 50, timestampCursor: 1234567890) {
     *     id
     *     type
     *     hash
     *     timestamp
     *   }
     * }
     * ```
     */
    v3Transactions: async (
      _: ResolversParentTypes['Query'],
      args: QueryV3TransactionsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['PoolTransaction']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['PoolTransaction']>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'v3Transactions') ?? {}
      const params = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        first: (argsFromInfo.first as number) ?? args.first,
        timestampCursor:
          (argsFromInfo.timestampCursor as number | undefined) ?? args.timestampCursor,
        orderBy:
          (argsFromInfo.orderBy as string | undefined) ?? (args as { orderBy?: string }).orderBy,
        asc: (argsFromInfo.asc as boolean | undefined) ?? (args as { asc?: boolean }).asc,
        after: (argsFromInfo.after as string | undefined) ?? (args as { after?: string }).after,
      }
      const { chain, first, timestampCursor, orderBy, asc, after } = params
      const requestContext = createErrorContext(
        'v3Transactions',
        { chain, first, timestampCursor },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )
      const requestId = context.requestId || `req_${getCurrentTimestamp().toString()}`

      return measurePerformance(
        'v3Transactions',
        async () => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(
              chain,
              'v3Transactions',
            )
            const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
            const validatedTimestampCursor =
              timestampCursor !== undefined
                ? AddressValidator.validateTimestamp(timestampCursor, 'timestampCursor')
                : after
                ? getTimestampCursorFromAfter(after)
                : undefined

            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(validatedChain)) {
              getLogger().debug('v3Transactions: Solana chain has no Uniswap pools', requestContext)
              // ✅ 缓存 Solana 的空结果（使用已验证的参数）
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'v3Transactions',
                chain: validatedChain,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy,
                asc,
                after,
              } as Parameters<typeof context.cacheDataSource.CacheKeys.query>[0])
              setCachedWithTier(cacheKey, [], 'transactionData')
              return []
            }

            // Rate limiting: Check rate limit before processing
            const rateLimitKey = `${validatedChain}:v3Transactions`
            const rateLimitResult = checkRateLimit(rateLimitKey, 'transactions')
            if (!rateLimitResult.allowed) {
              const structuredError = createStructuredError(
                new Error(
                  `Rate limit exceeded. Retry after ${rateLimitResult.retryAfter} seconds.`,
                ),
                {
                  ...requestContext,
                  requestId,
                  rateLimitRemaining: rateLimitResult.remaining,
                  operation: 'v3Transactions',
                },
              )
              getLogger().warn('v3Transactions rate limit exceeded', structuredError)
              // Return empty array with graceful degradation instead of throwing
              return []
            }

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'v3Transactions',
              chain: validatedChain,
              first: validatedFirst,
              timestampCursor: validatedTimestampCursor,
              orderBy,
              asc,
              after,
            } as Parameters<typeof context.cacheDataSource.CacheKeys.query>[0])

            // Try tiered cache first (skip when after cursor - each page is unique)
            const cachedResult = !after
              ? getCachedWithTier<PoolTransaction[]>(cacheKey, 'transactionData')
              : null
            if (cachedResult) {
              // Lightweight validation: only check critical fields (token0, token1) for performance
              // Full re-cleaning is expensive for large datasets, so we only validate essential fields
              const validatedCached = cachedResult.data.filter((tx) => validateTransactionCache(tx))

              if (validatedCached.length > 0) {
                // If some transactions were invalid, log but don't fail the entire cache
                if (validatedCached.length < cachedResult.data.length) {
                  getLogger().debug('v3Transactions cache: filtered invalid transactions', {
                    ...requestContext,
                    cacheKey,
                    originalCount: cachedResult.data.length,
                    validCount: validatedCached.length,
                    filteredCount: cachedResult.data.length - validatedCached.length,
                    tier: cachedResult.tier,
                  })
                }
                getLogger().debug('v3Transactions cache HIT', {
                  ...requestContext,
                  cacheKey,
                  count: validatedCached.length,
                  tier: cachedResult.tier,
                })
                // Prefetch fresh data in background if using stale cache
                if (cachedResult.tier === 'stale') {
                  prefetchRelated(
                    cacheKey,
                    async () => {
                      return await fetchV3Transactions(
                        validatedChain,
                        validatedFirst,
                        validatedTimestampCursor,
                        getChainApolloClientOptionsFromContext(context),
                      )
                    },
                    'transactionData',
                    { priority: 'low' },
                  ).catch(() => {
                    // Ignore prefetch errors
                  })
                }
                return validatedCached
              } else {
                // All cached data was invalid, clear cache and continue with fresh fetch
                getLogger().debug(
                  'v3Transactions cached data invalid, clearing cache and fetching fresh',
                  {
                    ...requestContext,
                    cacheKey,
                    originalCount: cachedResult.data.length,
                  },
                )
              }
            }

            getLogger().debug('v3Transactions cache MISS, trying local data source first', {
              ...requestContext,
              cacheKey,
              validatedFirst,
            })

            // Try to get transactions from local data source first
            const { getLocalTransactionsByChainAndVersion, isLocalDataAvailable } = await import(
              '../services/localDataService.js'
            )
            const localDataFileExists = isLocalDataAvailable()
            const localTransactions = getLocalTransactionsByChainAndVersion(validatedChain, 'V3')

            getLogger().debug('v3Transactions: Checking local data', {
              ...requestContext,
              localDataFileExists,
              localTransactionsCount: localTransactions.length,
              note:
                localTransactions.length === 0
                  ? 'Local data file may not exist, or no V3 transactions found for this chain. Check localTransactions.json file and transaction chain/version fields.'
                  : 'Local data found successfully',
            })

            if (localTransactions.length > 0) {
              getLogger().debug('v3Transactions found in local data source', {
                ...requestContext,
                localCount: localTransactions.length,
              })

              // Filter and sort local transactions
              let filteredTransactions = localTransactions

              // Filter by timestamp cursor if provided
              if (validatedTimestampCursor !== undefined) {
                filteredTransactions = filteredTransactions.filter((tx) => {
                  const txTimestamp =
                    tx.timestamp || (tx as { blockTimestamp?: number }).blockTimestamp || 0
                  return txTimestamp <= validatedTimestampCursor
                })
              }

              // Sort, filter by cursor, and take first N
              const orderByVal = orderBy ?? 'TIMESTAMP'
              const ascVal = asc ?? false
              const limitedTransactions = filterSortAndTake(
                filteredTransactions,
                orderByVal,
                ascVal,
                after,
                validatedFirst,
              )

              if (limitedTransactions.length > 0) {
                // Clean and transform transaction data
                const cleanedTransactions = cleanArray(limitedTransactions, (tx) =>
                  cleanTransactionData(tx as TransactionDataInput, validatedChain),
                )

                // Cache the result with tiered caching (only when no after cursor)
                if (!after) {
                  setCachedWithTier(cacheKey, cleanedTransactions, 'transactionData')
                }

                getLogger().debug('v3Transactions query completed from local data', {
                  ...requestContext,
                  requestedCount: validatedFirst,
                  resultCount: cleanedTransactions.length,
                })

                return cleanedTransactions
              }
            }

            getLogger().debug('v3Transactions not found in local data, fetching from subgraph', {
              ...requestContext,
              cacheKey,
              validatedFirst,
            })

            // Use graceful degradation: try primary source with fallback
            const transactions = await withGracefulDegradation(
              // Primary: Fetch from subgraph with retry
              async () => {
                return await retryWithBackoff(
                  async () => {
                    return await fetchV3Transactions(
                      validatedChain,
                      validatedFirst,
                      validatedTimestampCursor,
                      getChainApolloClientOptionsFromContext(context),
                    )
                  },
                  {
                    maxRetries: 2,
                    initialDelay: 1000,
                    context: {
                      ...requestContext,
                      requestId: requestId as string,
                      operation: 'v3Transactions',
                    },
                  },
                )
              },
              // Fallback: Try local data again (in case subgraph fails)
              async () => {
                getLogger().debug(
                  'v3Transactions: Subgraph failed, trying local data as final fallback',
                  {
                    ...requestContext,
                    note: 'Subgraph network error occurred, attempting to use local data source',
                  },
                )

                // Try local data again as final fallback
                const {
                  getLocalTransactionsByChainAndVersion: getLocalTransactionsFallback,
                  isLocalDataAvailable,
                } = await import('../services/localDataService.js')

                // Check if local data file exists
                const localDataAvailable = isLocalDataAvailable()
                if (!localDataAvailable) {
                  getLogger().debug(
                    'v3Transactions: Local transactions file (localTransactions.json) not found',
                    {
                      ...requestContext,
                      note: 'Consider running generateHistoricalTVLData script to populate local data',
                      filePath: 'backend/src/web/localTransactions.json',
                    },
                  )
                }

                const fallbackLocalTransactions = getLocalTransactionsFallback(validatedChain, 'V3')

                getLogger().debug('v3Transactions: Fallback local data check result', {
                  ...requestContext,
                  localDataAvailable,
                  fallbackLocalTransactionsCount: fallbackLocalTransactions.length,
                  note:
                    fallbackLocalTransactions.length === 0
                      ? 'No V3 transactions found in local data for this chain. Check that localTransactions.json contains transactions with chain matching the requested chain and protocolVersion="V3".'
                      : 'Found local transactions as fallback',
                })

                if (fallbackLocalTransactions.length > 0) {
                  // Filter and sort local transactions
                  let filteredTransactions = fallbackLocalTransactions

                  // Filter by timestamp cursor if provided
                  if (validatedTimestampCursor !== undefined) {
                    filteredTransactions = filteredTransactions.filter((tx) => {
                      const txTimestamp =
                        tx.timestamp || (tx as { blockTimestamp?: number }).blockTimestamp || 0
                      return txTimestamp <= validatedTimestampCursor
                    })
                  }

                  // Sort, filter by cursor, and take first N
                  const orderByVal = orderBy ?? 'TIMESTAMP'
                  const ascVal = asc ?? false
                  const limitedTransactions = filterSortAndTake(
                    filteredTransactions,
                    orderByVal,
                    ascVal,
                    after,
                    validatedFirst,
                  )

                  if (limitedTransactions.length > 0) {
                    // Clean and transform transaction data
                    const cleanedTransactions = cleanArray(limitedTransactions, (tx) =>
                      cleanTransactionData(tx as TransactionDataInput, validatedChain),
                    )

                    // Cache the result with tiered caching (only when no after cursor)
                    if (!after) {
                      setCachedWithTier(cacheKey, cleanedTransactions, 'transactionData')
                    }

                    getLogger().debug('v3Transactions query completed from local data (fallback)', {
                      ...requestContext,
                      requestedCount: validatedFirst,
                      resultCount: cleanedTransactions.length,
                      source: 'local (fallback after subgraph failure)',
                    })

                    return cleanedTransactions
                  }
                }

                // If local data also fails, return empty array
                getLogger().warn(
                  'v3Transactions: Both subgraph and local data failed, returning empty array',
                  {
                    ...requestContext,
                    note: 'No transactions available from either subgraph or local data source',
                  },
                )
                return []
              },
              { ...requestContext, requestId, operation: 'v3Transactions' },
            )

            // Sort, filter by cursor, and take first N
            const sortedTransactions = filterSortAndTake(
              transactions,
              orderBy ?? 'TIMESTAMP',
              asc ?? false,
              after,
              validatedFirst,
            )

            // Cache the result with tiered caching (only when no after cursor)
            if (!after) {
              setCachedWithTier(cacheKey, sortedTransactions, 'transactionData')
            }

            getLogger().debug('v3Transactions query completed', {
              ...requestContext,
              requestedCount: validatedFirst,
              resultCount: sortedTransactions.length,
              rateLimitRemaining: rateLimitResult.remaining,
            })

            return sortedTransactions
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('v3Transactions', error, requestContext)
              return []
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('v3Transactions', error, requestContext)
        return []
      })
    },

    /**
     * Get token by address
     *
     * Fetches a single token by its chain and address with optimized batch querying.
     *
     * ## Data Source Priority
     * 1. Optimized batch query (`querySingleToken`) - uses deduplication and caching
     * 2. Pool data search - fallback for tokens only in pools
     * 3. On-chain query - for tokens with "unknown" symbol/name
     *
     * ## Native Token Support
     * - Supports native token queries (address is null/undefined/NATIVE)
     * - Uses chain-specific native token addresses (e.g., Polygon uses 0x1010...)
     * - For Solana, uses wrapped SOL address
     *
     * ## Solana Support
     * For Solana chains, uses Jupiter API via `solanaService.ts` instead of subgraph.
     *
     * ## Caching
     * - Uses batch query caching (Layer2 memory cache)
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.TOKEN)
     * - Negative caching: null results cached for 15 minutes
     *
     * ## Prefetching
     * Prefetches token project and market data in background for faster subsequent queries.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.address - The token address (optional for native tokens)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns Token object matching GraphQL schema, or null if not found
     *
     * @example
     * ```graphql
     * query {
     *   token(chain: ETHEREUM, address: "0x...") {
     *     id
     *     symbol
     *     name
     *     decimals
     *   }
     * }
     * ```
     */
    token: async (
      _: ResolversParentTypes['Query'],
      args: QueryTokenArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['Token'] | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['Token'] | null>(
        info,
        context.cacheDataSource,
        _,
      )
      const argsFromInfo = extractFieldArguments(info, 'token') ?? {}
      const params: QueryTokenArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        address: (argsFromInfo.address as string | undefined) ?? args.address,
      }
      if (cached != null) {
        const validatedChain = validateChainWithWarning(params.chain, 'token')
        const { addressForLookup } = AddressValidator.resolveGraphQLTokenAddress(
          validatedChain,
          params.address ?? undefined,
        )
        const addressForContract = addressForLookup || undefined
        const missingChain = !cached.chain
        const missingId = !cached.id || (typeof cached.id === 'string' && !cached.id.includes(':'))
        const missingAddress =
          cached.address === undefined ||
          cached.address === null ||
          toGraphQLTokenParentAddress(cached.address) === undefined
        if (missingChain || missingId || missingAddress) {
          const normalizedToken: ResolversParentTypes['Token'] = {
            ...cached,
            __typename: GraphQLTypename.Token,
            chain: cached.chain ?? validatedChain,
            id:
              cached.id && typeof cached.id === 'string' && cached.id.includes(':')
                ? cached.id
                : `${validatedChain}:${addressForContract ?? ''}`,
            address: toGraphQLTokenParentAddress(cached.address) ?? addressForContract ?? undefined,
          }
          // ✅ 不覆盖缓存：Cache HIT 时仅返回规范化结果，避免覆盖已存在的完整数据（含 project/feeData/market 等）
          return finalizeGraphQLTokenParent(validatedChain, normalizedToken)
        }
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return null
      }
      const { chain, address } = params

      return handleRequest(
        'token',
        { chain, address },
        context,
        async (requestContext) => {
          try {
            // ✅ Validate inputs: chain 走 chainService，address 走 AddressValidator
            const validatedChain = validateChainWithWarning(chain, 'token')
            // ✅ GraphQL 专用：仅解析 chain + address，与前端 currencyIdToGraphQLAddress 一致（native → null/0x0，resolveGraphQLTokenAddress 会转为链原生地址用于查询）
            const resolved = AddressValidator.resolveGraphQLTokenAddress(
              validatedChain,
              address ?? undefined,
            )
            const isNativeToken = resolved.isNative
            const frontendAddress = resolved.addressForLookup

            // ✅ 0x0/空 已由 resolveGraphQLTokenAddress 解析为原生币，用 addressForLookup 继续查询；仅拒绝既非 NATIVE 又非 42 位 hex 的非法地址
            const addrTrim = (address ?? '').trim()
            if (
              addrTrim !== '' &&
              addrTrim !== '0x0' &&
              addrTrim !== '0x0000000000000000000000000000000000000000' &&
              addrTrim !== 'NATIVE' &&
              addrTrim !== 'native' &&
              !/^0x[a-fA-F0-9]{40}$/.test(addrTrim)
            ) {
              getLogger().debug(
                'token: Invalid address (not NATIVE and not 42-char hex), returning null',
                { ...requestContext, address: addrTrim },
              )
              return null
            }

            // ✅ 优先级 0: 从 GraphQLContext.unifiedDataSourceStructure 中获取数据
            // 使用 hasRequestedField 检查是否请求了 token 字段，如果请求了，则从 GraphQLContext.unifiedDataSourceStructure 中获取数据
            if (hasRequestedField(info, ['token']) && context.unifiedDataSourceStructure?.tokens) {
              const chainId = getChainId(validatedChain)

              // ✅ 直接按 (chain, address) 匹配，无变体、无优先级
              const addressToMatch = isSolanaChain(validatedChain)
                ? frontendAddress
                : frontendAddress.toLowerCase()
              const addressVariants = [addressToMatch]
              const sanitized = address ? AddressValidator.sanitize(address) : null
              if (sanitized && sanitized.toLowerCase() !== addressToMatch.toLowerCase()) {
                addressVariants.push(
                  isSolanaChain(validatedChain) ? sanitized : sanitized.toLowerCase(),
                )
              }

              // 在 context 的 tokens 数组中查找匹配的 token
              const matchedToken = context.unifiedDataSourceStructure.tokens.find((token) => {
                if (!token || !token.address) {
                  return false
                }
                // chain 可为 chain 或 chainId；原生代币必须有 address（如 DEFAULT_NATIVE_ADDRESS）
                const tokenChainId =
                  typeof token.chain === 'string'
                    ? getChainId((token.chain as string).toUpperCase() as Chain) ??
                      token.chainId ??
                      0
                    : token.chainId ?? 0
                if (tokenChainId !== chainId) {
                  return false
                }

                // 检查 address 匹配（支持多种格式）
                const tokenAddress = token.address.toLowerCase()
                const tokenId = token.id?.toLowerCase() || ''

                return addressVariants.some((variant) => {
                  const variantLower = variant.toLowerCase()
                  return (
                    tokenAddress === variantLower ||
                    tokenId === variantLower ||
                    tokenId.includes(variantLower)
                  )
                })
              })

              if (matchedToken) {
                // Local → GraphQL Token parent (Maybe address; natives via finalize)
                const fromLocal = localTokenToGraphQLParent(matchedToken, validatedChain, {
                  lookupAddress: frontendAddress,
                  attachLocalData: true,
                  defaultDecimals: 18,
                })

                if (fromLocal) {
                  const token = fromLocal

                  // 缓存键镜像请求参数
                  const tokenCacheKey = context.cacheDataSource.CacheKeys.query({
                    field: 'token',
                    chain: validatedChain,
                    address: address ?? undefined,
                  })
                  if (shouldWriteTokenToCache(context.cacheDataSource, tokenCacheKey)) {
                    context.cacheDataSource.setCached(
                      tokenCacheKey,
                      token,
                      context.cacheDataSource.TTL_PRESETS.MEDIUM,
                    )
                  }

                  getLogger().debug(
                    'token: Using data from GraphQLContext.unifiedDataSourceStructure',
                    {
                      ...requestContext,
                      tokenId: token.id,
                      cacheKey: tokenCacheKey,
                    },
                  )

                  return token
                }
              }
            }

            // ✅ 使用 tokenBatchService 进行批量查询（frontendAddress 由 resolveGraphQLTokenAddress 收拢）
            const { batchQueryTokensSimple } = await import('../services/tokenBatchService.js')
            const chainId = getChainId(validatedChain)

            // ✅ 缓存键镜像请求参数（真实内容），不转换为 DEFAULT_NATIVE_ADDRESS
            const addressForCacheKey = address ?? undefined
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'token',
              chain: validatedChain,
              address: addressForCacheKey,
            })

            if (context.cacheDataSource.hasCached(cacheKey)) {
              const cachedToken = context.cacheDataSource.getCached<
                ResolversParentTypes['Token'] | null
              >(cacheKey)
              if (cachedToken !== null && cachedToken !== undefined) {
                // ✅ 确保缓存的 Token 包含 chain、id、address，供 Token.project / Token.feeData / Token.protectionInfo 解析
                const missingChain = !cachedToken.chain
                const missingId =
                  !cachedToken.id ||
                  (typeof cachedToken.id === 'string' && !cachedToken.id.includes(':'))
                const missingAddress =
                  cachedToken.address === undefined ||
                  cachedToken.address === null ||
                  toGraphQLTokenParentAddress(cachedToken.address) === undefined
                const needsNormalize = missingChain || missingId || missingAddress
                // ✅ 原生代币统一返回 address = TokenStandard.Native，与前端 token.address === TokenStandard.Native 一致
                const cachedAddr =
                  toGraphQLTokenParentAddress(cachedToken.address) ?? frontendAddress
                const currencyCached = validatedChain
                  ? currencyFromChainAndAddress(validatedChain, cachedAddr ?? undefined)
                  : null
                const isCachedNative =
                  !cachedAddr ||
                  cachedAddr === TokenStandard.Native ||
                  (currencyCached !== null && isNativeCurrency(currencyCached))
                const addressForResponse = isCachedNative
                  ? TokenStandard.Native
                  : toGraphQLTokenParentAddress(cachedToken.address) ?? frontendAddress ?? undefined
                if (needsNormalize) {
                  const normalizedToken: ResolversParentTypes['Token'] = {
                    ...cachedToken,
                    chain: cachedToken.chain ?? validatedChain,
                    id:
                      cachedToken.id &&
                      typeof cachedToken.id === 'string' &&
                      cachedToken.id.includes(':')
                        ? cachedToken.id
                        : `${validatedChain}:${frontendAddress ?? ''}`,
                    address: addressForResponse,
                  }
                  // ✅ 不覆盖缓存：Cache HIT 时仅返回规范化结果，避免覆盖已存在的完整数据（含 project/feeData/market 等）
                  if (missingChain || missingId || missingAddress) {
                    getLogger().debug(
                      'token cache HIT (QueryResolver) - normalized missing fields (return only, no overwrite)',
                      {
                        ...requestContext,
                        cacheKey,
                        tokenId: normalizedToken.id,
                        addedChain: missingChain,
                        addedId: missingId,
                        addedAddress: missingAddress,
                      },
                    )
                  }
                  return attachLocalDataToTokenForResponse(
                    finalizeGraphQLTokenParent(validatedChain, normalizedToken),
                    validatedChain,
                    frontendAddress,
                  )
                }
                getLogger().debug('token cache HIT (QueryResolver)', {
                  ...requestContext,
                  cacheKey,
                  tokenId: cachedToken.id,
                })
                // ✅ 返回时原生代币 address 统一为 TokenStandard.Native
                if (isCachedNative) {
                  return attachLocalDataToTokenForResponse(
                    finalizeGraphQLTokenParent(validatedChain, {
                      ...cachedToken,
                      address: TokenStandard.Native,
                    }),
                    validatedChain,
                    frontendAddress,
                  )
                }
                return attachLocalDataToTokenForResponse(
                  cachedToken,
                  validatedChain,
                  frontendAddress,
                )
              } else if (cachedToken === null) {
                // Negative cache hit - token not found
                getLogger().debug('token cache HIT (negative cache)', {
                  ...requestContext,
                  cacheKey,
                })
                return null
              }
            }

            // ✅ token 只负责有 chain + address；无 address 的 chain-only 由 tokens(ContractInput) 处理
            const tokenResults = await batchQueryTokensSimple(
              [{ chain: validatedChain, address: address ?? undefined, context: requestContext }],
              {
                enableCache: true,
                cacheTTL: context.cacheDataSource.CACHE_TTL.TOKEN,
                useFullQuery: true,
                context: requestContext,
              },
            )

            // If batch query found the token, return it only when it has real data (not placeholder UNKNOWN/basic token)
            const batchResult = tokenResults[0]
            const isPlaceholderToken = (t: { symbol?: string | null; name?: string | null }) => {
              const sym = (t.symbol ?? '').trim()
              const nm = (t.name ?? '').trim()
              return sym === 'UNKNOWN' || sym === 'Unknown' || (sym === '' && nm === '')
            }
            if (batchResult && !isPlaceholderToken(batchResult)) {
              // ✅ tokenBatchService 已经处理了缓存、地址规范化
              // Nested Token.project / Token.market resolvers fetch only what the selection set needs.
              // Do not fire-and-forget prefetchTokenData here: it races nested resolvers, duplicates
              // project/market work, and can start costly image fetches on interactive Query.token.

              // ✅ 确保 batchResult 包含 chain 字段
              // Ensure batchResult includes chain field
              const tokenWithChain = batchResult.chain
                ? batchResult
                : ({
                    ...batchResult,
                    chain: validatedChain,
                  } as ResolversParentTypes['Token'])

              getLogger().debug('token fetched via tokenBatchService', {
                ...requestContext,
                tokenId: tokenWithChain.id,
                hasChain: !!tokenWithChain.chain,
              })
              return attachLocalDataToTokenForResponse(
                tokenWithChain,
                validatedChain,
                frontendAddress,
              )
            }

            // ✅ Fallback: If tokenBatchService returned null, try pool data search (last resort)
            // This handles tokens that only exist in pools but not in token lists
            getLogger().debug('token not found via tokenBatchService, trying pool data fallback', {
              ...requestContext,
              originalAddress: address,
              isNativeToken,
              frontendAddress,
            })

            // ✅ 仅按实际请求参数：原生用 ''，非原生用 normalizeToken；数据源按实际请求修正
            const normalizedAddress = isNativeToken
              ? ''
              : AddressValidator.normalizeToken(validatedChain, address) || frontendAddress

            // ✅ 直接按 (chain, normalizedAddress) 匹配，无变体、无优先级
            const addressVariants: string[] = [
              AddressValidator.isSolana(validatedChain)
                ? normalizedAddress
                : normalizedAddress.toLowerCase(),
            ]
            const sanitizedAddress = AddressValidator.sanitize(address)
            if (sanitizedAddress) {
              const sanitizedLower = AddressValidator.isSolana(validatedChain)
                ? sanitizedAddress
                : sanitizedAddress.toLowerCase()
              const normalizedLower = AddressValidator.isSolana(validatedChain)
                ? normalizedAddress
                : normalizedAddress.toLowerCase()
              if (sanitizedLower !== normalizedLower) {
                addressVariants.push(sanitizedLower)
              }
            }

            // Use the normalized address as the primary search key
            // ⚠️ 注意：Solana 地址保持原样，其他链使用小写
            const lowerAddress = AddressValidator.isSolana(validatedChain)
              ? normalizedAddress
              : normalizedAddress.toLowerCase()

            getLogger().debug('pool data fallback: address normalization', {
              ...requestContext,
              originalAddress: address,
              normalizedAddress,
              sanitizedAddress,
              addressVariants,
              lowerAddress,
            })

            let tokenFromPool: LocalTokenDataSource | null = null
            try {
              // ✅ 优化：使用 getLocalPoolsByChainId 直接获取特定链的 pools，避免遍历所有 pools
              // 这样可以提高性能，减少不必要的遍历
              const chainPools = getLocalPoolsByChainId(chainId)
              let poolsChecked = 0
              let matchingPoolsFound = 0

              // Helper function to check if pool token matches any address variant
              // ✅ Moved outside loop for better performance and reusability
              const matchesAddress = (
                poolToken: { address?: string; id?: string } | null,
              ): boolean => {
                if (!poolToken) {
                  return false
                }
                const poolTokenAddress = poolToken.address?.toLowerCase() || ''
                const poolTokenId = poolToken.id?.toLowerCase() || ''

                // Check exact address match
                if (
                  addressVariants.some(
                    (variant) => poolTokenAddress === variant || poolTokenId === variant,
                  )
                ) {
                  return true
                }

                // Check if pool token ID contains variant (for chainId:address format)
                return addressVariants.some((variant) => poolTokenId.includes(variant))
              }

              // Search for token in pool data (token0 or token1)
              // ✅ Check against all address variants for better matching
              // ✅ 优化：chainPools 已经按 chainId 过滤，无需再次检查 chain
              for (const pool of chainPools) {
                poolsChecked++

                // Check token0
                if (matchesAddress(pool.token0)) {
                  matchingPoolsFound++
                  // ✅ 优先级 1: 检查 pool.token0 是否已经是完整的 Token 对象（符合 schema）
                  // 如果 pool.token0 已经包含所有必需的 Token 字段（id, chain, address），直接使用
                  const token0 = pool.token0 as PoolToken & { project?: TokenProject }
                  if (
                    token0 &&
                    typeof token0 === 'object' &&
                    token0.id &&
                    token0.chain &&
                    (token0.address || token0.id.includes(':'))
                  ) {
                    // ✅ 优先使用父对象中已有的完整 token 数据
                    // 确保 token 对象符合 GraphQL schema: Token { id, chain, address, standard, decimals, name, symbol }
                    const token0WithProject = token0 as PoolToken & { project?: TokenProject }
                    tokenFromPool = {
                      id: token0.id,
                      chain: (token0.chain as Chain) || validatedChain,
                      chainId,
                      address:
                        token0.address ||
                        (token0.id.includes(':') ? token0.id.split(':')[1] : lowerAddress),
                      symbol: token0.symbol || null,
                      name: token0.name || null,
                      decimals:
                        typeof token0.decimals === 'number'
                          ? token0.decimals
                          : typeof token0.decimals === 'string'
                          ? parseInt(token0.decimals, 10)
                          : 18,
                      standard: token0.standard || 'ERC20',
                      logoURI:
                        token0WithProject.project?.logoURI ||
                        token0WithProject.project?.logo?.url ||
                        null,
                      project: token0WithProject.project || undefined,
                    } as LocalTokenDataSource
                  } else {
                    // ✅ 优先级 2: 从 pool.token0 构建 token 数据（fallback）
                    const token0WithProject = token0 as PoolToken & { project?: TokenProject }
                    tokenFromPool = {
                      id: token0.id || `${chainId}:${lowerAddress}`,
                      chain: validatedChain,
                      chainId,
                      address: token0.address || lowerAddress,
                      symbol: token0.symbol || null,
                      name: token0.name || null,
                      decimals:
                        typeof token0.decimals === 'number'
                          ? token0.decimals
                          : typeof token0.decimals === 'string'
                          ? parseInt(token0.decimals, 10)
                          : 18,
                      standard: token0.standard || 'ERC20',
                      logoURI:
                        token0WithProject.project?.logoURI ||
                        token0WithProject.project?.logo?.url ||
                        null,
                      project: token0WithProject.project || undefined,
                    } as LocalTokenDataSource
                  }
                  // ✅ Only log in verbose mode to reduce log noise (this is expected fallback behavior)
                  if (process.env.VERBOSE_LOGS === 'true') {
                    getLogger().debug('pool data fallback: token found in token0', {
                      ...requestContext,
                      poolId: pool.poolId || pool.address,
                      token0Address: pool.token0.address,
                      token0Id: pool.token0.id,
                      matchedAddress: lowerAddress,
                      usingParentData:
                        token0 && typeof token0 === 'object' && token0.id && token0.chain,
                    })
                  }
                  break
                }

                // Check token1
                if (matchesAddress(pool.token1)) {
                  matchingPoolsFound++
                  // ✅ 优先级 1: 检查 pool.token1 是否已经是完整的 Token 对象（符合 schema）
                  // 如果 pool.token1 已经包含所有必需的 Token 字段（id, chain, address），直接使用
                  const token1 = pool.token1 as PoolToken & { project?: TokenProject }
                  if (
                    token1 &&
                    typeof token1 === 'object' &&
                    token1.id &&
                    token1.chain &&
                    (token1.address || token1.id.includes(':'))
                  ) {
                    // ✅ 优先使用父对象中已有的完整 token 数据
                    // 确保 token 对象符合 GraphQL schema: Token { id, chain, address, standard, decimals, name, symbol }
                    const token1WithProject = token1 as PoolToken & { project?: TokenProject }
                    tokenFromPool = {
                      id: token1.id,
                      chain: (token1.chain as Chain) || validatedChain,
                      chainId,
                      address:
                        token1.address ||
                        (token1.id.includes(':') ? token1.id.split(':')[1] : lowerAddress),
                      symbol: token1.symbol || null,
                      name: token1.name || null,
                      decimals:
                        typeof token1.decimals === 'number'
                          ? token1.decimals
                          : typeof token1.decimals === 'string'
                          ? parseInt(token1.decimals, 10)
                          : 18,
                      standard: token1.standard || 'ERC20',
                      logoURI:
                        token1WithProject.project?.logoURI ||
                        token1WithProject.project?.logo?.url ||
                        null,
                      project: token1WithProject.project || undefined,
                    } as LocalTokenDataSource
                  } else {
                    // ✅ 优先级 2: 从 pool.token1 构建 token 数据（fallback）
                    const token1WithProject = token1 as PoolToken & { project?: TokenProject }
                    tokenFromPool = {
                      id: token1.id || `${chainId}:${lowerAddress}`,
                      chain: validatedChain,
                      chainId,
                      address: token1.address || lowerAddress,
                      symbol: token1.symbol || null,
                      name: token1.name || null,
                      decimals:
                        typeof token1.decimals === 'number'
                          ? token1.decimals
                          : typeof token1.decimals === 'string'
                          ? parseInt(token1.decimals, 10)
                          : 18,
                      standard: token1.standard || 'ERC20',
                      logoURI:
                        token1WithProject.project?.logoURI ||
                        token1WithProject.project?.logo?.url ||
                        null,
                      project: token1WithProject.project || undefined,
                    } as LocalTokenDataSource
                  }
                  // ✅ Only log in verbose mode to reduce log noise (this is expected fallback behavior)
                  if (process.env.VERBOSE_LOGS === 'true') {
                    getLogger().debug('pool data fallback: token found in token1', {
                      ...requestContext,
                      poolId: pool.poolId || pool.address,
                      token1Address: pool.token1.address,
                      token1Id: pool.token1.id,
                      matchedAddress: lowerAddress,
                      usingParentData:
                        token1 && typeof token1 === 'object' && token1.id && token1.chain,
                    })
                  }
                  break
                }
              }

              if (!tokenFromPool) {
                // ✅ Only log in verbose mode to reduce log noise (this is expected for tokens not in pools)
                if (process.env.VERBOSE_LOGS === 'true') {
                  getLogger().debug('pool data fallback: token not found in pools', {
                    ...requestContext,
                    poolsChecked,
                    matchingPoolsFound,
                    addressVariants,
                    lowerAddress,
                  })
                }
              }
            } catch (poolError) {
              getLogger().debug('token search in pool data failed', {
                ...requestContext,
                error: poolError instanceof Error ? poolError.message : String(poolError),
              })
            }

            if (tokenFromPool) {
              // ✅ Only log in verbose mode to reduce log noise (this is expected fallback behavior)
              if (process.env.VERBOSE_LOGS === 'true') {
                getLogger().debug('token found in pool data (fallback)', {
                  ...requestContext,
                  tokenSymbol: tokenFromPool.symbol,
                })
              }

              // If symbol/name is "unknown", try to get real info from chain
              let finalSymbol = tokenFromPool.symbol
              let finalName = tokenFromPool.name
              let finalDecimals = tokenFromPool.decimals || 18

              // Check if we need to fetch from chain (symbol/name is "unknown" or empty)
              // ✅ Use AddressValidator.isUnknownTokenSymbol for consistent UNKNOWN token symbol checking
              const needsChainFetch =
                !finalSymbol ||
                AddressValidator.isUnknownTokenSymbol(finalSymbol) ||
                finalSymbol.trim() === '' ||
                !finalName ||
                AddressValidator.isUnknownTokenSymbol(finalName) ||
                finalName.trim() === ''

              if (needsChainFetch && !isNativeToken) {
                try {
                  const { getTokenInfoOnChain } = await import(
                    '../../routes/tradingApi/services/swappableTokensService.js'
                  )
                  const tokenAddressForChain = tokenFromPool.address || lowerAddress
                  const chainInfo = await getTokenInfoOnChain(chainId, tokenAddressForChain)
                  if (chainInfo) {
                    // ✅ Use AddressValidator.isUnknownTokenSymbol for consistent UNKNOWN token symbol checking
                    if (
                      (!finalSymbol || AddressValidator.isUnknownTokenSymbol(finalSymbol)) &&
                      chainInfo.symbol
                    ) {
                      finalSymbol = chainInfo.symbol.trim()
                    }
                    if (
                      (!finalName || AddressValidator.isUnknownTokenSymbol(finalName)) &&
                      chainInfo.name
                    ) {
                      finalName = chainInfo.name.trim()
                    }
                    if (!finalDecimals && chainInfo.decimals) {
                      finalDecimals = chainInfo.decimals
                    }
                    getLogger().debug('token info updated from chain', {
                      ...requestContext,
                      symbol: finalSymbol,
                      name: finalName,
                    })
                  }
                } catch (chainError) {
                  getLogger().debug('failed to fetch token info from chain', {
                    ...requestContext,
                    error: chainError instanceof Error ? chainError.message : String(chainError),
                  })
                }
              }

              // Fallback: if still unknown, use address short format
              // ✅ Use AddressValidator.isUnknownTokenSymbol for consistent UNKNOWN token symbol checking
              if (
                !finalSymbol ||
                AddressValidator.isUnknownTokenSymbol(finalSymbol) ||
                finalSymbol.trim() === ''
              ) {
                finalSymbol = `${lowerAddress.slice(0, 6)}...${lowerAddress.slice(-4)}`
              }
              if (
                !finalName ||
                AddressValidator.isUnknownTokenSymbol(finalName) ||
                finalName.trim() === ''
              ) {
                finalName = `Token ${lowerAddress.slice(0, 6)}...${lowerAddress.slice(-4)}`
              }

              // ✅ 与 metaApi 一致：不返回占位 symbol（UNKNOWN、ETH2POS 等），避免前端注入错误 meta
              const symTrim = (finalSymbol ?? '').trim()
              if (symTrim !== 'UNKNOWN' && symTrim !== 'Unknown' && symTrim !== 'ETH2POS') {
                // ✅ Transform pool token data to match GraphQL schema exactly
                // Schema: type Token implements IContract {
                //   id: ID!
                //   chain: Chain!
                //   address: String
                //   standard: TokenStandard
                //   decimals: Int
                //   name: String
                //   symbol: String
                //   project: TokenProject
                //   market(currency: Currency): TokenMarket
                //   feeData: FeeData
                //   protectionInfo: ProtectionInfo
                //   v4Transactions(first: Int!, timestampCursor: Int): [PoolTransaction]
                //   v3Transactions(first: Int!, timestampCursor: Int): [PoolTransaction]
                //   v2Transactions(first: Int!, timestampCursor: Int): [PoolTransaction]
                // }
                // Note: standard, project, market, feeData, protectionInfo, and transaction fields are resolved by TokenResolver
                const tokenAddress = isNativeToken
                  ? TokenStandard.Native
                  : tokenFromPool.address || lowerAddress
                const token: ResolversParentTypes['Token'] = {
                  __typename: GraphQLTypename.Token as const,
                  // ✅ 必需字段：id, chain
                  id: tokenFromPool.id || `${chainId}:${tokenAddress}`,
                  chain: validatedChain,
                  // ✅ 可选字段：address 原生用 TokenStandard.Native，与前端 token.address === TokenStandard.Native 一致
                  address: tokenAddress || undefined,
                  symbol: finalSymbol || undefined,
                  name: finalName || undefined,
                  decimals: finalDecimals || 18,
                  // ✅ standard 字段由 TokenResolver.standard 解析，不在这里设置
                  // ✅ project, market, feeData, protectionInfo, transactions 字段由各自的 resolver 解析
                  _localData: tokenFromPool,
                } as ResolversParentTypes['Token'] & { _localData?: LocalTokenDataSource }

                // ✅ Cache the result using the same cache key format as querySingleToken
                // 确保使用统一的缓存键格式，与 CacheKeyBuilder.normalizeAddress 逻辑一致
                // ⚠️ 注意：使用 normalizedAddress 而不是 lowerAddress，让 context.cacheDataSource.CacheKeys.token() 处理大小写
                const poolFallbackTokenCacheKey = context.cacheDataSource.CacheKeys.query({
                  field: 'token',
                  chain: validatedChain,
                  address: normalizedAddress,
                })
                if (shouldWriteTokenToCache(context.cacheDataSource, poolFallbackTokenCacheKey)) {
                  context.cacheDataSource.setCached(
                    poolFallbackTokenCacheKey,
                    token,
                    context.cacheDataSource.TTL_PRESETS.MEDIUM,
                  )
                }

                getLogger().debug('token cached from pool data fallback', {
                  ...requestContext,
                  cacheKey: poolFallbackTokenCacheKey,
                  tokenSymbol: finalSymbol,
                })
                return token
              }
              getLogger().debug(
                'token: Pool fallback had placeholder symbol (UNKNOWN/ETH2POS), returning null',
                { ...requestContext, symbol: symTrim },
              )
            }

            // ✅ 如果 querySingleToken 和 pool data fallback 都失败，但 chain 和 address 有效
            // 根据 schema: token(chain: Chain!, address: String): Token
            // 只要 chain 和 address 有效，就应该返回一个基本的 Token 对象（符合 schema 定义）
            // 即使某些字段（symbol, name, decimals）可能缺失，也应该返回 Token 对象而不是 null
            // 这样可以确保查询不会因为数据不完整而失败

            // ✅ 构建基本的 Token 对象，确保符合 schema 定义
            // Schema: type Token implements IContract {
            //   id: ID! (必需)
            //   chain: Chain! (必需)
            //   address: String (可选)
            //   standard: TokenStandard (可选，由 TokenResolver.standard 处理)
            //   decimals: Int (可选)
            //   name: String (可选)
            //   symbol: String (可选)
            //   project: TokenProject (由 TokenResolver.project 处理)
            //   market(currency: Currency): TokenMarket (由 TokenResolver.market 处理)
            //   ...
            // }
            // 透传实际请求参数：缓存键与 id 用前端传的 address；token 只负责有 chain+address
            const addressForCacheKeyBasic = address ?? undefined
            const tokenId =
              addressForCacheKeyBasic != null && addressForCacheKeyBasic !== ''
                ? `${chainId}:${addressForCacheKeyBasic}`
                : `${chainId}:native`

            const localTokenForResolver = getLocalTokenForLookup(
              validatedChain,
              frontendAddress || undefined,
            )

            const basicToken: ResolversParentTypes['Token'] = {
              __typename: GraphQLTypename.Token as const,
              id: tokenId,
              chain: validatedChain,
              address: isNativeToken ? TokenStandard.Native : addressForCacheKeyBasic ?? undefined,
              // 如果本地数据源有数据，使用它来填充基本信息
              ...(localTokenForResolver
                ? {
                    symbol: localTokenForResolver.symbol || undefined,
                    name: localTokenForResolver.name || undefined,
                    decimals: localTokenForResolver.decimals || 18,
                  }
                : {}),
              // symbol, name, decimals 等字段为 undefined（符合 schema 的 Maybe 类型）
              // 这些字段由 TokenResolver 处理，如果数据源中没有，会返回 undefined
              // standard 字段由 TokenResolver.standard 处理
              // project, market 等字段由各自的 resolver 处理
              // ✅ Token 数据现在从 context.tokenIndex 读取，不需要 _localData
            } as ResolversParentTypes['Token']

            const basicTokenCacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'token',
              chain: validatedChain,
              address: addressForCacheKeyBasic,
            })
            if (shouldWriteTokenToCache(context.cacheDataSource, basicTokenCacheKey)) {
              context.cacheDataSource.setCached(
                basicTokenCacheKey,
                basicToken,
                context.cacheDataSource.TTL_PRESETS.SHORT,
              ) // 15 minutes
            }

            // ✅ 与 metaApi 一致：无真实数据时不返回 basic token，避免前端对无效/未知地址注入错误 meta（如 "Get UNKNOWN on Uniswap"）
            getLogger().debug(
              'token: No real token data (batch/pool fallback failed), returning null',
              {
                ...requestContext,
                tokenId: basicToken.id,
                cacheKey: basicTokenCacheKey,
                hasLocalData: !!localTokenForResolver,
              },
            )

            return null
          } catch (error) {
            // ✅ 请求级别的错误处理：handleRequest 会统一处理错误
            // 对于 ValidationError，返回 null（符合 GraphQL schema）
            if (error instanceof AddressValidator.ValidationError) {
              getLogger().debug('token: Validation error', {
                ...requestContext,
                error: error.message,
              })
              return null
            }
            // 其他错误由 handleRequest 统一处理（会返回 defaultValue: null）
            throw error
          }
        },
        {
          defaultValue: null, // ✅ 在错误时返回 null（符合 GraphQL schema）
          handleValidationError: (error, requestContext) => {
            // ✅ ValidationError 已经在 catch 块中处理，这里作为额外保障
            getLogger().debug('token: Validation error (from handleRequest)', {
              ...requestContext,
              error: error.message,
            })
            return null
          },
        },
      )
    },

    /**
     * Get multiple tokens by contracts
     *
     * Fetches multiple tokens in a single query using optimized batch querying.
     * Supports deduplication, caching, and concurrent request control.
     *
     * ## Optimizations
     * - **Batch Querying**: Uses `batchTokenProjectTokens` for optimized queries
     * - **Request Deduplication**: Prevents duplicate queries within 100ms window
     * - **Concurrent Control**: Limits concurrent subgraph queries (max 5 batches)
     * - **Local Data Priority**: Checks local data source first
     *
     * ## Data Source Priority
     * 1. Local data source (localTokens.json) - fastest, most reliable
     * 2. Subgraph queries - batch queries with optimizations
     *
     * ## Caching
     * - Uses batch query caching (Layer2 memory cache)
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.TOKEN)
     * - Individual token results are cached separately
     *
     * ## Prefetching
     * Prefetches token project and market data in background for all returned tokens.
     *
     * ## Solana Support
     * Solana tokens are handled via Jupiter API in individual token resolvers.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.contracts - Array of ContractInput objects (chain and address)
     * @param context - Apollo Server context
     * @returns Array of Token objects matching GraphQL schema
     *
     * @throws {ValidationError} If contract validation fails
     *
     * @example
     * ```graphql
     * query {
     *   tokens(contracts: [
     *     { chain: ETHEREUM, address: "0x..." }
     *     { chain: POLYGON, address: "0x..." }
     *   ]) {
     *     id
     *     symbol
     *     name
     *   }
     * }
     * ```
     */
    tokens: async (
      _: ResolversParentTypes['Query'],
      args: QueryTokensArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['Token'] | null>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['Token'] | null>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'tokens') ?? {}
      const params: QueryTokensArgs = {
        contracts: (argsFromInfo.contracts as ContractInput[] | undefined) ?? args.contracts,
      }
      const { contracts } = params
      const requestContext = createErrorContext(
        'tokens',
        { contracts: contracts?.length || 0 },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'tokens',
        async () => {
          try {
            // Validate and clean contract inputs
            const validatedContracts = AddressValidator.validateContracts(contracts || [])

            if (validatedContracts.length === 0) {
              getLogger().debug('tokens query: no valid contracts provided', requestContext)
              return []
            }

            // 统一用 contractService 规范化，得到校验后的 { chain, address }
            const normalizedShapes = validatedContracts.map((c) => normalizeFromContractInput(c))

            getLogger().debug('tokens query: processing contracts', {
              ...requestContext,
              validatedCount: validatedContracts.length,
              originalCount: contracts?.length || 0,
            })

            // ✅ 缓存键镜像请求参数（真实内容），使用规范化后的 shape
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'tokens',
              contracts: normalizedShapes as ContractInput[],
            })

            // ✅ 检查缓存（整个查询结果的缓存）
            const cachedTokens =
              context.cacheDataSource.getCached<Array<ResolversParentTypes['Token'] | null>>(
                cacheKey,
              )
            if (cachedTokens && Array.isArray(cachedTokens) && cachedTokens.length > 0) {
              getLogger().debug('tokens query: cache HIT', {
                ...requestContext,
                cacheKey,
                cachedCount: cachedTokens.length,
              })
              // 整查询缓存可能早于 _localData；挂上当前本地行，保证 feeData 与 localTokens 一致（FOT bps 等）
              const { getLocalTokenForLookup } = await import('../services/localDataService.js')
              const refreshed = cachedTokens.map((t) => {
                if (!t?.chain) {
                  return t
                }
                const rawAddr = t.address
                if (
                  typeof rawAddr !== 'string' ||
                  rawAddr === '' ||
                  rawAddr === TokenStandard.Native
                ) {
                  return t
                }
                try {
                  const fresh = getLocalTokenForLookup(t.chain as Chain, rawAddr)
                  return fresh ? attachLocalDataToGraphQLToken(t, fresh) : t
                } catch {
                  return t
                }
              })
              return refreshed
            }

            // ✅ 优先级 0: 从 GraphQLContext.unifiedDataSourceStructure 中获取数据
            // 使用 hasRequestedField 检查是否请求了 tokens 字段，如果请求了，则从 GraphQLContext.unifiedDataSourceStructure 中获取数据
            if (hasRequestedField(info, ['tokens']) && context.unifiedDataSourceStructure?.tokens) {
              // ✅ 开头预计算已缓存的 Token key 集合，避免 loop 内重复 hasCached（使用规范化 shape）
              const alreadyCachedTokenKeys = new Set(
                normalizedShapes
                  .map((shape) => {
                    const validatedChain = shape.chain
                    const currencyShape = validatedChain
                      ? currencyFromChainAndAddress(validatedChain, shape.address ?? undefined)
                      : null
                    const addressForCacheKey =
                      !shape.address || (currencyShape !== null && isNativeCurrency(currencyShape))
                        ? undefined
                        : shape.address
                    return context.cacheDataSource.CacheKeys.query({
                      field: 'token',
                      chain: validatedChain,
                      address: addressForCacheKey,
                    })
                  })
                  .filter((k) => context.cacheDataSource.hasCached(k)),
              )

              // 批量匹配所有 contracts（使用规范化 shape）
              const matchedTokens: Array<ResolversParentTypes['Token'] | null> = await Promise.all(
                normalizedShapes.map(async (shape) => {
                  const { chain, address } = shape
                  const validatedChain = AddressValidator.validateChainWithWarning(chain, 'tokens')
                  const resolved = AddressValidator.resolveGraphQLTokenAddress(
                    validatedChain,
                    address ?? undefined,
                  )
                  const isNativeToken = resolved.isNative
                  const frontendAddress = resolved.addressForLookup

                  // ✅ 直接按 (chain, address) 匹配，无变体、无优先级
                  const addressToMatch = isSolanaChain(validatedChain)
                    ? frontendAddress
                    : frontendAddress.toLowerCase()
                  const addressVariants: string[] = [addressToMatch]
                  const sanitized = address ? AddressValidator.sanitize(address) : null
                  if (sanitized && sanitized.toLowerCase() !== addressToMatch.toLowerCase()) {
                    addressVariants.push(
                      isSolanaChain(validatedChain) ? sanitized : sanitized.toLowerCase(),
                    )
                  }

                  const matchedToken = context.unifiedDataSourceStructure.tokens.find((token) => {
                    if (!token || !token.address) {
                      return false
                    }
                    const tokenChainId =
                      typeof token.chain === 'string'
                        ? getChainId((token.chain as string).toUpperCase() as Chain) ??
                          token.chainId ??
                          0
                        : token.chainId ?? 0
                    if (tokenChainId !== getChainId(validatedChain)) {
                      return false
                    }

                    const tokenAddress = token.address.toLowerCase()
                    const tokenId = token.id?.toLowerCase() || ''

                    return addressVariants.some((variant) => {
                      const variantLower = variant.toLowerCase()
                      return (
                        tokenAddress === variantLower ||
                        tokenId === variantLower ||
                        tokenId.includes(variantLower)
                      )
                    })
                  })

                  if (matchedToken) {
                    const token = localTokenToGraphQLParent(matchedToken, validatedChain, {
                      lookupAddress: frontendAddress,
                      attachLocalData: true,
                      defaultDecimals: 18,
                    })

                    if (token) {
                      const addressForTokenCache = isNativeToken
                        ? undefined
                        : toGraphQLTokenParentAddress(token.address) || frontendAddress
                      const tokenCacheKey = context.cacheDataSource.CacheKeys.query({
                        field: 'token',
                        chain: validatedChain,
                        address: addressForTokenCache,
                      })
                      if (!alreadyCachedTokenKeys.has(tokenCacheKey)) {
                        context.cacheDataSource.setCached(
                          tokenCacheKey,
                          token,
                          context.cacheDataSource.TTL_PRESETS.MEDIUM,
                        )
                      }
                      return token
                    }
                  }

                  return null
                }),
              )

              // 过滤掉 null 值，但保留数组结构（符合 schema: [Token]）
              const validTokens = matchedTokens.filter(
                (t): t is ResolversParentTypes['Token'] => t !== null,
              )

              if (validTokens.length > 0) {
                // 缓存整个查询结果
                context.cacheDataSource.setCached(
                  cacheKey,
                  matchedTokens,
                  context.cacheDataSource.getTTLByKey(cacheKey),
                )

                getLogger().debug(
                  'tokens query: returned tokens from GraphQLContext.unifiedDataSourceStructure',
                  {
                    ...requestContext,
                    cacheKey,
                    requestedCount: validatedContracts.length,
                    returnedCount: validTokens.length,
                  },
                )

                return validTokens
              }
            }

            getLogger().debug('tokens query: cache MISS, fetching tokens from tokensService', {
              ...requestContext,
              cacheKey,
            })

            // ✅ 使用 tokensService 查询 tokens数据
            const { queryTokens } = await import('../services/tokensService.js')
            const { prefetchTokenData } = await import('../utils/prefetch.js')

            // ✅ 使用 tokensService 查询 tokens（传入规范化后的 shape）
            const tokens = await queryTokens(normalizedShapes as ContractInput[], {
              enableCache: true,
              cacheTTL: context.cacheDataSource.CACHE_TTL.TOKEN,
              batchSize: 50,
              concurrency: 5,
              useFullQuery: true,
              context: requestContext,
            })

            getLogger().debug(
              'tokens query: tokensService queryTokens result returned successfully. Returning tokens to GraphQL resolver. Returning tokens to GraphQL resolver.',
              {
                ...requestContext,
                requestedCount: validatedContracts.length,
                resultCount: tokens.length,
              },
            )

            // ✅ 缓存整个查询结果（使用统一的缓存键）
            if (tokens.length > 0) {
              context.cacheDataSource.setCached(
                cacheKey,
                tokens,
                context.cacheDataSource.getTTLByKey(cacheKey),
              )
              getLogger().debug('tokens query: cached result', {
                ...requestContext,
                cacheKey,
                tokenCount: tokens.length,
              })
            }

            // Prefetch token project and market data in background (fire and forget)
            if (tokens.length > 0) {
              prefetchTokenData(
                tokens
                  .filter((t): t is ResolversParentTypes['Token'] => t !== null)
                  .map((t) => ({ chain: t.chain, address: t.address }))
                  .filter((t): t is { chain: Chain; address: string } => !!t.address),
                {
                  prefetchProject: true,
                  prefetchMarket: true,
                  parallel: true,
                },
              ).catch((error) => {
                getLogger().debug(
                  'tokens query: prefetchTokenData in background failed (non-critical). Continuing with query results. Continuing with query results.',
                  { ...requestContext, error },
                )
              })
            }

            return tokens
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('tokens', error, requestContext)
              return []
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext(
          'tokens query: error in tokens query. Returning empty array. Returning empty array. Returning empty array.',
          error,
          {
            ...requestContext,
            requestId: requestContext.requestId || (`req_${getCurrentTimestamp()}` as string),
          },
        )
        return []
      })
    },

    /**
     * Get top tokens by popularity/TVL/volume/market cap
     *
     * Fetches top tokens sorted by various metrics with pagination support.
     * Uses local token data source for fast, reliable results.
     *
     * ## Sorting Options
     * - **Popularity**: Default sorting by token popularity/usage
     * - **TVL**: Total Value Locked in pools
     * - **Volume**: Trading volume
     * - **Market Cap**: Market capitalization
     *
     * ## Data Source Priority
     * 1. Local data source (localTokens.json) - filters and sorts tokens
     * 2. No subgraph fallback - uses local data only for performance
     *
     * ## Pagination
     * - Uses page-based pagination (page, pageSize)
     * - Default: page=1, pageSize=100
     * - Maximum pageSize: 1000
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.TOKEN_LIST)
     * - Cache key includes chain, page, pageSize, and orderBy
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query (optional, defaults to ETHEREUM)
     * @param args.page - Page number (default: 1)
     * @param args.pageSize - Number of tokens per page (default: 100, max: 1000)
     * @param args.orderBy - Sort field (default: Popularity)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns Array of Token objects, sorted by specified metric
     *
     * @example
     * ```graphql
     * query {
     *   topTokens(chain: ETHEREUM, page: 1, pageSize: 50, orderBy: TVL) {
     *     id
     *     symbol
     *     name
     *   }
     * }
     * ```
     */
    topTokens: async (
      _: ResolversParentTypes['Query'],
      args: QueryTopTokensArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['Token'] | null>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['Token'] | null>>(
        info,
        graphQLContext.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'topTokens') ?? {}
      const params: QueryTopTokensArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        page: (argsFromInfo.page as number) ?? args.page ?? 1,
        pageSize: (argsFromInfo.pageSize as number) ?? args.pageSize ?? 100,
        orderBy:
          (argsFromInfo.orderBy as TokenSortableField) ??
          args.orderBy ??
          TokenSortableFieldEnum.Popularity,
      }
      const {
        chain,
        page = 1,
        pageSize = 100,
        orderBy = TokenSortableFieldEnum.Popularity,
      } = params
      const requestContext = createErrorContext(
        'topTokens',
        { chain, page, pageSize, orderBy },
        graphQLContext.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance(
        'topTokens',
        async () => {
          try {
            // Validate chain (optional, defaults to ETHEREUM if not provided)
            const validatedChain = chain
              ? AddressValidator.validateChainWithWarning(chain, 'topTokens')
              : ChainEnum.Ethereum

            // Validate pagination
            const validatedPage = Math.max(1, Math.floor(page || 1))
            const validatedPageSize = Math.max(1, Math.min(Math.floor(pageSize || 100), 1000))
            const validatedOrderBy = orderBy || TokenSortableFieldEnum.Popularity

            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(validatedChain)) {
              getLogger().debug('topTokens: Solana chain has no Uniswap tokens', requestContext)
              // ✅ 缓存 Solana 的空结果
              const cacheKey = graphQLContext.cacheDataSource.CacheKeys.query({
                field: 'topTokens',
                chain: validatedChain,
                page: validatedPage,
                pageSize: validatedPageSize,
                orderBy: validatedOrderBy,
              })
              graphQLContext.cacheDataSource.setCached(
                cacheKey,
                [],
                graphQLContext.cacheDataSource.CACHE_TTL.TOKEN,
              )
              return []
            }

            // ✅ 添加缓存检查 (Layer2 - 内存缓存)
            const cacheKey = graphQLContext.cacheDataSource.CacheKeys.query({
              field: 'topTokens',
              chain: validatedChain,
              page: validatedPage,
              pageSize: validatedPageSize,
              orderBy: validatedOrderBy,
            })

            const cached = graphQLContext.cacheDataSource.getCached<Array<
              ResolversParentTypes['Token']
            > | null>(cacheKey)
            if (cached) {
              getLogger().debug('topTokens cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.length,
              })
              return cached
            }

            getLogger().debug('topTokens cache MISS, fetching from local data', {
              ...requestContext,
              cacheKey,
            })

            // Get tokens from local pools (similar to warmupTopTokensCache)
            const { getLocalPoolsByChainId } = await import('../services/localDataService.js')
            const { extractTokensFromPools } = await import('../utils/prefetch.js')
            const { batchTokenProjectTokens } = await import('../utils/batchQuery.js')

            let allTokens: Array<{ chain: Chain; address: string }> = []

            try {
              const localPools = getLocalPoolsByChainId(getChainId(validatedChain))
              if (localPools && localPools.length > 0) {
                // Sort pools by TVL (for POPULARITY order)
                const sortedPools = [...localPools].sort(
                  (a: LocalPoolDataSource, b: LocalPoolDataSource) => {
                    const tvlA =
                      typeof a.totalValueLockedUSD === 'object' && a.totalValueLockedUSD?.value
                        ? parseFloat(String(a.totalValueLockedUSD.value))
                        : parseFloat(String(a.totalValueLockedUSD || '0'))
                    const tvlB =
                      typeof b.totalValueLockedUSD === 'object' && b.totalValueLockedUSD?.value
                        ? parseFloat(String(b.totalValueLockedUSD.value))
                        : parseFloat(String(b.totalValueLockedUSD || '0'))
                    return tvlB - tvlA
                  },
                )

                // Extract tokens from top pools
                const tokensFromPools = extractTokensFromPools(sortedPools)
                allTokens = tokensFromPools
              }
            } catch (localError) {
              getLogger().debug('topTokens: Failed to get tokens from local pools', {
                ...requestContext,
                error: localError instanceof Error ? localError.message : String(localError),
              })
            }

            // Fetch full token data for all tokens
            type TokenWithMetrics = {
              id: string
              totalValueLockedUSD?: string | number
              volumeUSD?: string | number
              [key: string]: unknown
            }
            let tokens: TokenWithMetrics[] = []
            if (allTokens.length > 0) {
              // Batch query token data
              const tokenData = await batchTokenProjectTokens(
                allTokens[0].chain,
                allTokens.map((t) => t.address),
                {
                  batchSize: 50,
                  concurrency: 5,
                  enableCache: true,
                  cacheTTL: graphQLContext.cacheDataSource.CACHE_TTL.TOKEN,
                },
              )

              tokens = tokenData
                .map(({ token }) => {
                  if (!token || !token.id) {
                    return null
                  }
                  // ✅ 只使用 Token schema 定义的字段
                  // 市场数据（totalValueLockedUSD, volumeUSD 等）应通过 Token.market resolver 访问
                  // 对于排序，我们需要通过 Token.market resolver 获取市场数据
                  const tokenWithMetrics: TokenWithMetrics = {
                    id: token.id,
                    // Market data fields are not available in TokenBasicData (based on LocalTokenDataSource)
                    // They should be accessed via Token.market resolver
                    totalValueLockedUSD: undefined, // Will be populated via Token.market resolver if needed
                    volumeUSD: undefined, // Will be populated via Token.market resolver if needed
                    // Include Token schema fields
                    chain: token.chain,
                    address: token.address,
                    symbol: token.symbol,
                    name: token.name,
                    decimals: token.decimals,
                  }
                  return tokenWithMetrics
                })
                .filter((token): token is TokenWithMetrics => {
                  if (!token || !token.id || !token.chain) {
                    return false
                  }
                  const addr = token.address
                  const chain = token.chain as Chain
                  return (
                    typeof addr === 'string' &&
                    addr.length > 0 &&
                    AddressValidator.isValid(addr, chain)
                  )
                })
            }

            // Sort tokens based on orderBy
            // ✅ 批量查询 Token.market resolver 获取准确的市场数据用于排序
            let sortedTokens = [...tokens]

            // Determine if we need market data for sorting
            const needsMarketData =
              validatedOrderBy === TokenSortableFieldEnum.TotalValueLocked ||
              validatedOrderBy === TokenSortableFieldEnum.MarketCap ||
              validatedOrderBy === TokenSortableFieldEnum.Volume

            if (needsMarketData && tokens.length > 0) {
              try {
                const { batchQueryTokenMarkets, batchQueryTokenMarketsWithVolume } = await import(
                  '../utils/batchTokenMarket.js'
                )

                // Prepare token identifiers for batch query
                const tokenIdentifiers = tokens
                  .filter((token): token is TokenWithMetrics => {
                    return (
                      token !== null &&
                      token !== undefined &&
                      !!token.id &&
                      !!token.chain &&
                      !!token.address &&
                      typeof token.address === 'string' &&
                      token.address.length > 0
                    )
                  })
                  .map((token) => ({
                    chain: token.chain as Chain,
                    address: token.address as string, // Already validated in filter
                    id: token.id,
                  }))

                if (tokenIdentifiers.length > 0) {
                  // Batch query market data (with volume if needed for Volume sorting)
                  const marketDataMap =
                    validatedOrderBy === TokenSortableFieldEnum.Volume
                      ? await batchQueryTokenMarketsWithVolume(
                          tokenIdentifiers,
                          HistoryDurationEnum.Day,
                          { concurrency: 10, continueOnError: true },
                        )
                      : await batchQueryTokenMarkets(tokenIdentifiers, {
                          concurrency: 10,
                          continueOnError: true,
                        })

                  // Update tokens with market data for sorting
                  sortedTokens = tokens.map((token) => {
                    if (!token || !token.id) {
                      return token
                    }
                    const marketData = marketDataMap.get(token.id)
                    if (marketData) {
                      return {
                        ...token,
                        totalValueLockedUSD: marketData.totalValueLockedUSD ?? undefined,
                        volumeUSD: marketData.volumeUSD ?? undefined,
                        priceUSD: marketData.priceUSD ?? undefined,
                      }
                    }
                    return token
                  })
                }
              } catch (error) {
                getLogger().warn(
                  'topTokens: Failed to batch query market data, using fallback sorting',
                  {
                    ...requestContext,
                    error: error instanceof Error ? error.message : String(error),
                    orderBy: validatedOrderBy,
                  },
                )
                // Fallback to original order if batch query fails
              }
            }

            // Apply sorting based on orderBy
            switch (validatedOrderBy) {
              case TokenSortableFieldEnum.TotalValueLocked:
                sortedTokens.sort((a: TokenWithMetrics, b: TokenWithMetrics) => {
                  const tvlA =
                    a.totalValueLockedUSD !== undefined && a.totalValueLockedUSD !== null
                      ? parseFloat(String(a.totalValueLockedUSD))
                      : 0
                  const tvlB =
                    b.totalValueLockedUSD !== undefined && b.totalValueLockedUSD !== null
                      ? parseFloat(String(b.totalValueLockedUSD))
                      : 0
                  return tvlB - tvlA
                })
                break
              case TokenSortableFieldEnum.MarketCap:
                // Market cap is not directly available in TokenMarket, use TVL as approximation
                // The actual marketCap is only available via TokenProjectMarket (used in Portfolio context)
                sortedTokens.sort((a: TokenWithMetrics, b: TokenWithMetrics) => {
                  const tvlA =
                    a.totalValueLockedUSD !== undefined && a.totalValueLockedUSD !== null
                      ? parseFloat(String(a.totalValueLockedUSD))
                      : 0
                  const tvlB =
                    b.totalValueLockedUSD !== undefined && b.totalValueLockedUSD !== null
                      ? parseFloat(String(b.totalValueLockedUSD))
                      : 0
                  return tvlB - tvlA
                })
                break
              case TokenSortableFieldEnum.Volume:
                sortedTokens.sort((a: TokenWithMetrics, b: TokenWithMetrics) => {
                  const volA =
                    a.volumeUSD !== undefined && a.volumeUSD !== null
                      ? parseFloat(String(a.volumeUSD))
                      : 0
                  const volB =
                    b.volumeUSD !== undefined && b.volumeUSD !== null
                      ? parseFloat(String(b.volumeUSD))
                      : 0
                  return volB - volA
                })
                break
              case TokenSortableFieldEnum.Popularity:
              default:
                // POPULARITY is based on TVL (already sorted by TVL from pools)
                // If market data is available, use it for more accurate sorting
                if (needsMarketData) {
                  sortedTokens.sort((a: TokenWithMetrics, b: TokenWithMetrics) => {
                    const tvlA =
                      a.totalValueLockedUSD !== undefined && a.totalValueLockedUSD !== null
                        ? parseFloat(String(a.totalValueLockedUSD))
                        : 0
                    const tvlB =
                      b.totalValueLockedUSD !== undefined && b.totalValueLockedUSD !== null
                        ? parseFloat(String(b.totalValueLockedUSD))
                        : 0
                    return tvlB - tvlA
                  })
                }
                break
            }

            // Apply pagination using utility function
            const paginationArgs: PaginationArgs = {
              first: validatedPageSize,
              after:
                validatedPage > 1 ? String((validatedPage - 1) * validatedPageSize) : undefined,
            }
            const pagination = calculatePagination(
              paginationArgs,
              sortedTokens.length,
              validatedPageSize,
            )
            const paginatedTokens = sortedTokens.slice(pagination.startIndex, pagination.endIndex)

            // Filter out any PoolDataArray items and ensure only Token types are returned
            // API-482: Enrich with feeData/protectionInfo when available from local data to avoid incorrectly returning null
            const validTokens: Array<ResolversParentTypes['Token']> = paginatedTokens
              .filter((token): token is TokenWithMetrics => {
                // Filter out PoolDataArray items (which have pool/pair properties)
                return (
                  token !== null && token !== undefined && !('pool' in token) && !('pair' in token)
                )
              })
              .map((token): ResolversParentTypes['Token'] => {
                const chain = token.chain as Chain
                const addressFromField =
                  typeof token.address === 'string' || token.address == null
                    ? (token.address as string | null | undefined)
                    : undefined
                const addressFromId =
                  typeof token.id === 'string' && token.id.includes(':')
                    ? token.id.split(':').slice(1).join(':')
                    : undefined
                const address =
                  toGraphQLTokenParentAddress(addressFromField) ??
                  toGraphQLTokenParentAddress(addressFromId)
                const symbolRaw =
                  typeof token.symbol === 'string' || token.symbol == null
                    ? (token.symbol as string | null | undefined)
                    : undefined
                const nameRaw =
                  typeof token.name === 'string' || token.name == null
                    ? (token.name as string | null | undefined)
                    : undefined
                const baseToken: ResolversParentTypes['Token'] = {
                  __typename: GraphQLTypename.Token,
                  id: token.id,
                  chain,
                  address,
                  symbol: toGraphQLMaybeString(symbolRaw),
                  name: toGraphQLMaybeString(nameRaw),
                  decimals: typeof token.decimals === 'number' ? token.decimals : 18,
                  standard: undefined, // Will be resolved by TokenResolver
                }

                if (!address || typeof address !== 'string') {
                  return finalizeGraphQLTokenParent(chain, baseToken)
                }

                // Enrich with feeData when available (avoids TokenResolver returning null for topTokens)
                const feeData = getLocalFeeData(chain, address)
                if (feeData) {
                  baseToken.feeData = {
                    sellFeeBps: feeData.sellFeeBps ?? undefined,
                    buyFeeBps: feeData.buyFeeBps ?? undefined,
                    feeTakenOnTransfer: feeData.feeTakenOnTransfer ?? undefined,
                    externalTransferFailed: feeData.externalTransferFailed ?? undefined,
                    sellReverted: feeData.sellReverted ?? undefined,
                    __typename: GraphQLTypename.FeeData,
                  }
                }

                // Enrich with protectionInfo when available (avoids TokenResolver returning null for topTokens)
                const resolvedForLocalToken = AddressValidator.resolveGraphQLTokenAddress(
                  chain,
                  address,
                )
                const localToken = getLocalTokenForLookup(
                  chain,
                  resolvedForLocalToken.addressForLookup || undefined,
                )
                if (localToken?.protectionInfo) {
                  const pi = localToken.protectionInfo
                  const protectionInfo: ResolversParentTypes['ProtectionInfo'] = {
                    result: pi.result as ResolversParentTypes['ProtectionInfo']['result'],
                    attackTypes:
                      pi.attackTypes as ResolversParentTypes['ProtectionInfo']['attackTypes'],
                    blockaidFees:
                      pi.blockaidFees as ResolversParentTypes['ProtectionInfo']['blockaidFees'],
                    __typename: GraphQLTypename.ProtectionInfo,
                  }
                  baseToken.protectionInfo = protectionInfo
                }

                return finalizeGraphQLTokenParent(chain, baseToken)
              })

            // ✅ 缓存结果 (Layer2 - 内存缓存)
            graphQLContext.cacheDataSource.setCached(
              cacheKey,
              validTokens,
              graphQLContext.cacheDataSource.CACHE_TTL.TOP_TOKENS,
            )

            getLogger().debug('topTokens query completed', {
              ...requestContext,
              totalTokens: tokens.length,
              requestedPage: validatedPage,
              requestedPageSize: validatedPageSize,
              resultCount: paginatedTokens.length,
              orderBy: validatedOrderBy,
            })

            return validTokens
          } catch (error) {
            logErrorWithContext('topTokens', error, requestContext)
            return []
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('topTokens', error, {
          ...requestContext,
          requestId: requestContext.requestId || (`req_${getCurrentTimestamp()}` as string),
        })
        return []
      })
    },

    /**
     * Get a single V2 pair by address (with caching and prefetching)
     * For Solana, returns null (Solana doesn't use Uniswap pools)
     */
    v2Pair: async (
      _: ResolversParentTypes['Query'],
      args: QueryV2PairArgs,
      graphQLContext: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['V2Pair'] | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        PoolDataWrapper | ResolversParentTypes['V2Pair'] | null
      >(info, graphQLContext.cacheDataSource, _)
      const argsFromInfo = extractFieldArguments(info, 'v2Pair') ?? {}
      const params: QueryV2PairArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        address: (argsFromInfo.address as string) ?? args.address,
      }
      if (cached != null) {
        const chain = AddressValidator.validateChainWithWarning(params.chain, 'v2Pair')
        const extracted = extractPoolFromWrapper(cached as PoolDataWrapper, chain, 'V2Pair')
        if (extracted) {
          return extracted
        }
        return cached as ResolversParentTypes['V2Pair']
      }
      if (shouldShortCircuitQueryField(info)) {
        return null
      }
      const { chain, address } = params
      const requestContext = createErrorContext(
        'v2Pair',
        { chain, address },
        graphQLContext.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance(
        'v2Pair',
        async () => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(chain, 'v2Pair')

            // Solana doesn't use Uniswap pools
            const solanaResult = handleSolanaChain<null>(
              validatedChain,
              'v2Pair',
              'null',
              graphQLContext.cacheDataSource.CacheKeys.query({
                field: 'v2Pair',
                chain: validatedChain,
                address,
              }),
              graphQLContext.cacheDataSource.CACHE_TTL.POOL_DATA,
            )
            if (solanaResult !== null) {
              return solanaResult as ResolversParentTypes['V2Pair'] | null
            }

            const validatedAddress = AddressValidator.validate(address, 'address')
            const pairId = validatedAddress

            const cacheKey = graphQLContext.cacheDataSource.CacheKeys.query({
              field: 'v2Pair',
              chain: validatedChain,
              address: pairId,
            })

            // Check cache first
            const cached = graphQLContext.cacheDataSource.getCached<PoolDataWrapper | null>(
              cacheKey,
            )
            if (cached) {
              getLogger().debug('v2Pair cache HIT', { ...requestContext, cacheKey })
              prefetchTokensFromPools([cached.pair || cached], {
                prefetchProject: true,
                prefetchMarket: true,
                parallel: true,
              }).catch((error) => {
                getLogger().debug('v2Pair prefetch failed (non-critical)', {
                  ...requestContext,
                  error,
                })
              })

              // Extract pair from cached wrapper
              const extractedPair = extractPoolFromWrapper(cached, validatedChain, 'V2Pair')
              if (extractedPair) {
                return extractedPair
              }
              return cached as ResolversParentTypes['V2Pair']
            }

            getLogger().debug('v2Pair cache MISS, fetching from local data', {
              ...requestContext,
              cacheKey,
            })

            // ✅ 仅使用本地数据源，不使用 subgraph
            let pairData: PoolDataWrapper | null = null
            try {
              const { getLocalPool } = await import('../services/localDataService.js')
              const localPool = getLocalPool(
                getChainId(validatedChain),
                (pairId || '').toLowerCase() as string,
              )

              if (localPool) {
                // Check if it's a V2 pair
                const version = localPool.protocolVersion
                if (
                  version === 'V2' ||
                  (typeof version === 'string' && version.toUpperCase() === 'V2')
                ) {
                  getLogger().debug('v2Pair: Found in local data', { ...requestContext, pairId })
                  // Clean and validate pair data from local source
                  const cleanedPair = cleanPoolData(localPool, validatedChain)
                  if (cleanedPair) {
                    // ✅ 构建完整的 V2Pair 对象，包含所有字段数据，供 resolver 从父对象中获取
                    const v2Pair: ResolversParentTypes['V2Pair'] = {
                      ...cleanedPair,
                      chain: validatedChain,
                      address: pairId,
                      id: pairId,
                      protocolVersion: ProtocolVersion.V2,
                      // ✅ 包含 LocalPoolDataSource 中的字段，供 resolver 从父对象中获取
                      volume24h: localPool.volume24h,
                      volumeUSD: localPool.volumeUSD,
                      totalLiquidityPercentChange24h: localPool.totalLiquidityPercentChange24h,
                      historicalVolume: localPool.historicalVolume,
                      priceHistory: localPool.priceHistory,
                      totalLiquidity: localPool.totalLiquidity || localPool.totalLiquidityAmount,
                      totalValueLockedUSD: localPool.totalValueLockedUSD,
                      // ✅ V2 专用字段：reserveUSD, reserve0, reserve1
                      reserveUSD: normalizeReserveUSD(localPool.reserveUSD, pairId),
                      reserve0: localPool.reserve0,
                      reserve1: localPool.reserve1,
                    } as ResolversParentTypes['V2Pair']

                    pairData = {
                      pair: v2Pair,
                      chain: validatedChain,
                    }
                    // Cache the result
                    graphQLContext.cacheDataSource.setCached(
                      cacheKey,
                      pairData,
                      graphQLContext.cacheDataSource.CACHE_TTL.POOL_DATA,
                    )

                    // Prefetch token data in background
                    prefetchTokensFromPools([v2Pair], {
                      prefetchProject: true,
                      prefetchMarket: true,
                      parallel: true,
                    }).catch((error) => {
                      getLogger().debug('v2Pair prefetch failed (non-critical)', {
                        ...requestContext,
                        error,
                      })
                    })

                    getLogger().debug('v2Pair query completed from local data', {
                      ...requestContext,
                      pairId,
                      token0: cleanedPair.token0?.symbol,
                      token1: cleanedPair.token1?.symbol,
                    })

                    return v2Pair
                  } else {
                    getLogger().debug('v2Pair: Local pool data validation failed', {
                      ...requestContext,
                      pairId,
                    })
                  }
                } else {
                  getLogger().debug('v2Pair: Local pool is not V2 protocol', {
                    ...requestContext,
                    pairId,
                    protocolVersion: version,
                  })
                }
              } else {
                getLogger().debug('v2Pair: Not found in local data', { ...requestContext, pairId })
              }
            } catch (error) {
              getLogger().debug('v2Pair: Error loading local data', {
                ...requestContext,
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // ✅ 如果本地数据找不到，直接返回 null（不再查询 subgraph）
            getLogger().debug('v2Pair: Not found in local data source', {
              ...requestContext,
              pairId,
            })
            return null
          } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error)

            // Check if it's a network/subgraph error (common and expected)
            const isNetworkError =
              errorMessage.includes('network') ||
              errorMessage.includes('subgraph') ||
              errorMessage.includes('ECONNREFUSED') ||
              errorMessage.includes('timeout') ||
              errorMessage.includes('fetch failed') ||
              errorMessage.includes('Failed to fetch') ||
              errorMessage.includes('GraphQL error')

            if (error instanceof AddressValidator.ValidationError) {
              getLogger().debug('QueryResolver: v2Pair validation failed', {
                ...requestContext,
                error: error.message,
              })
              return null
            } else if (isNetworkError) {
              // Network errors are expected fallback scenarios, log as debug
              getLogger().debug('QueryResolver: v2Pair subgraph unavailable', {
                ...requestContext,
                error: errorMessage,
                note: 'Subgraph network error occurred, local data fallback was attempted',
              })
              return null
            } else {
              // Non-network errors are actual problems, log as warning
              getLogger().warn('QueryResolver: v2Pair failed', {
                ...requestContext,
                error: errorMessage,
                errorType: error instanceof Error ? error.constructor.name : typeof error,
                stack: error instanceof Error ? error.stack : undefined,
              })
              return null
            }
          }
        },
        requestContext,
      ).catch((error) => {
        const errorMessage = error instanceof Error ? error.message : String(error)

        // Check if it's a network/subgraph error (common and expected)
        const isNetworkError =
          errorMessage.includes('network') ||
          errorMessage.includes('subgraph') ||
          errorMessage.includes('ECONNREFUSED') ||
          errorMessage.includes('timeout') ||
          errorMessage.includes('fetch failed') ||
          errorMessage.includes('Failed to fetch') ||
          errorMessage.includes('GraphQL error')

        if (error instanceof AddressValidator.ValidationError) {
          getLogger().debug('QueryResolver: v2Pair validation failed (outer catch)', {
            ...requestContext,
            requestId: requestContext.requestId || (`req_${getCurrentTimestamp()}` as string),
            error: error.message,
          })
        } else if (isNetworkError) {
          // Network errors are expected fallback scenarios, log as debug
          getLogger().debug('QueryResolver: v2Pair subgraph unavailable (outer catch)', {
            ...requestContext,
            requestId: requestContext.requestId || (`req_${getCurrentTimestamp()}` as string),
            error: errorMessage,
            note: 'Subgraph network error occurred, local data fallback was attempted',
          })
        } else {
          // Non-network errors are actual problems, log as warning
          getLogger().warn('QueryResolver: v2Pair failed (outer catch)', {
            ...requestContext,
            requestId: requestContext.requestId || (`req_${getCurrentTimestamp()}` as string),
            error: errorMessage,
            errorType: error instanceof Error ? error.constructor.name : typeof error,
            stack: error instanceof Error ? error.stack : undefined,
          })
        }
        return null
      })
    },

    /**
     * Get top V2 pairs by TVL
     *
     * Fetches the top V2 pairs sorted by Total Value Locked (TVL) with pagination support.
     * Similar to topV3Pools but for V2 pairs.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localPools.json) - filters and sorts V2 pairs
     * 3. No subgraph fallback - uses local data only for performance
     *
     * ## Filtering & Sorting
     * - Filters pairs by protocol version (V2 only)
     * - Sorts by TVL descending
     * - Supports token filter (filters pairs containing the specified token)
     * - Supports TVL cursor for pagination
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.POOL_LIST)
     * - Cache key includes chain, first, tvlCursor, and tokenFilter
     * - Empty results are not cached (allows re-querying)
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.first - Maximum number of pairs to return (max 1000)
     * @param args.tvlCursor - Optional TVL cursor for pagination
     * @param args.tokenFilter - Optional token address to filter pairs containing this token
     * @param context - Apollo Server context
     * @returns Array of PoolDataArray objects, sorted by TVL descending
     *
     * @example
     * ```graphql
     * query {
     *   topV2Pairs(chain: ETHEREUM, first: 10, tvlCursor: 1000000) {
     *     pair {
     *       id
     *       reserveUSD
     *     }
     *   }
     * }
     * ```
     */
    topV2Pairs: async (
      _: ResolversParentTypes['Query'],
      args: QueryTopV2PairsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['V2Pair']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['V2Pair']>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }

      // ✅ 显式用 extractFieldArguments(info) 取 args，与 resolveFieldCache 的 CacheKeys.query 一致
      const argsFromInfo = extractFieldArguments(info, 'topV2Pairs') ?? {}
      const params: QueryTopV2PairsArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        first: (argsFromInfo.first as number) ?? args.first,
        tvlCursor: (argsFromInfo.tvlCursor as number | undefined) ?? args.tvlCursor,
        tokenFilter: (argsFromInfo.tokenFilter as string | undefined) ?? args.tokenFilter,
      }
      const requestContext = createErrorContext(
        'topV2Pairs',
        params,
        context.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance(
        'topV2Pairs',
        async () => {
          try {
            // Validate inputs (from params = info args + resolver args fallback)
            const validatedChain = AddressValidator.validateChainWithWarning(
              params.chain,
              'topV2Pairs',
            )

            getLogger().info('topV2Pairs: Request received', {
              ...requestContext,
              originalChain: params.chain,
              validatedChain,
              chainType: typeof params.chain,
            })
            const validatedFirst = AddressValidator.validatePagination(params.first, 100, 'first')
            const validatedTvlCursor = params.tvlCursor
              ? AddressValidator.validateNumeric(params.tvlCursor, 'tvlCursor')
              : undefined

            // Schema: tokenFilter 空字符串与 undefined 统一，保证缓存键与 resolveFieldCache 一致
            const normalizedTokenFilter =
              params.tokenFilter && params.tokenFilter.trim() !== ''
                ? params.tokenFilter.trim()
                : undefined

            // ✅ 与 resolveFieldCache 相同的 CacheKeys.query({ field: 'topV2Pairs', ... }) 读/写缓存
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'topV2Pairs',
              chain: validatedChain,
              first: validatedFirst,
              tvlCursor: validatedTvlCursor ?? undefined,
              tokenFilter: normalizedTokenFilter,
            })

            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(validatedChain)) {
              getLogger().debug('topV2Pairs: Solana chain has no Uniswap pairs', requestContext)
              const solanaFirst = AddressValidator.validatePagination(params.first, 1000, 'first')
              const solanaTvlCursor = AddressValidator.validateNumeric(
                params.tvlCursor,
                'tvlCursor',
                0,
                undefined,
                true,
              )
              const solanaCacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'topV2Pairs',
                chain: validatedChain,
                first: solanaFirst,
                tvlCursor: solanaTvlCursor ?? undefined,
                tokenFilter: normalizedTokenFilter,
              })
              context.cacheDataSource.setCached(
                solanaCacheKey,
                [],
                context.cacheDataSource.CACHE_TTL.POOL_LIST,
              )
              return []
            }

            // Check cache first
            const cached = context.cacheDataSource.getCached<PoolDataArray | null>(cacheKey)
            if (cached) {
              // If cached data is empty array, clear cache and re-query to check if local data is now available
              if (Array.isArray(cached) && cached.length === 0) {
                getLogger().debug(
                  'topV2Pairs cache HIT but empty, clearing cache and re-querying local data',
                  {
                    ...requestContext,
                    cacheKey,
                  },
                )
                const { clearCacheKey } = await import('../utils/graphQLcache.js')
                clearCacheKey(cacheKey)
                // Fall through to re-query local data
              } else {
                getLogger().debug('topV2Pairs cache HIT', {
                  ...requestContext,
                  cacheKey,
                  count: cached.length,
                })
                // Prefetch token data in background
                prefetchTokensFromPools(
                  cached
                    .map((item) => (item.pair || item) as LocalPoolDataSource)
                    .filter((p): p is LocalPoolDataSource => p !== undefined),
                  {
                    prefetchProject: true,
                    prefetchMarket: true,
                    parallel: true,
                  },
                ).catch((error) => {
                  getLogger().debug('topV2Pairs prefetch failed (non-critical)', {
                    ...requestContext,
                    error,
                  })
                })

                // Extract pair objects from cached array
                return extractV2PairsFromArray(cached, validatedChain)
              }
            }

            getLogger().debug('topV2Pairs cache MISS, trying local data first', {
              ...requestContext,
              cacheKey,
              validatedFirst,
              validatedTvlCursor,
            })

            // Try local data first (only for supported chains)
            let pairs: Array<{
              pair?: LocalPoolDataSource | V2Pair
              pool?: LocalPoolDataSource | V3Pool | V4Pool
              chain: Chain
            }> = []
            try {
              const { isSupportedChainForLocalData } = await import('../utils/validation.js')

              // Skip local data for UNKNOWN_CHAIN and SOLANA
              if (!isSupportedChainForLocalData(validatedChain)) {
                getLogger().info(
                  'topV2Pairs: Chain not supported for local data, skipping local query',
                  {
                    ...requestContext,
                    validatedChain,
                    originalChain: params.chain,
                    isSupported: isSupportedChainForLocalData(validatedChain),
                  },
                )
              } else {
                const { getLocalPoolsByChainId, getLocalPools } = await import(
                  '../services/localDataService.js'
                )
                const allLocalPools = getLocalPools()
                const localPools = getLocalPoolsByChainId(getChainId(validatedChain))

                // Always log this information to help debug
                getLogger().info('topV2Pairs: Checking local data', {
                  ...requestContext,
                  validatedChain,
                  allLocalPoolsCount: allLocalPools.length,
                  localPoolsForChainCount: localPools.length,
                  sampleChain: allLocalPools[0]?.chain,
                  sampleChainId: allLocalPools[0]?.chainId,
                  sampleProtocolVersion: allLocalPools[0]?.protocolVersion,
                })

                // Filter V2 pairs (check protocolVersion or version field)
                const v2Pairs = localPools.filter((pool: LocalPoolDataSource) => {
                  return pool.protocolVersion === 'V2'
                })

                // Log detailed filtering information
                const filterLogData = {
                  ...requestContext,
                  validatedChain,
                  localPoolsCount: localPools.length,
                  v2PairsCount: v2Pairs.length,
                  sampleLocalPool: localPools[0]
                    ? {
                        chain: localPools[0].chain,
                        chainId: localPools[0].chainId,
                        protocolVersion: localPools[0].protocolVersion,
                      }
                    : null,
                  firstFewV2Pairs: v2Pairs.slice(0, 3).map((p: LocalPoolDataSource) => ({
                    id: p.id,
                    chain: p.chain,
                    chainId: p.chainId,
                    protocolVersion: p.protocolVersion,
                  })),
                  // Show protocol versions of first few pools for debugging
                  firstFewPoolVersions: localPools.slice(0, 5).map((pool: LocalPoolDataSource) => {
                    const version = pool.protocolVersion
                    return {
                      id: pool.id,
                      chain: pool.chain,
                      chainId: pool.chainId,
                      protocolVersion: pool.protocolVersion,
                      versionString: version ? String(version) : 'unknown',
                      matchesV2: version === ProtocolVersionEnum.V2,
                    }
                  }),
                }
                getLogger().info('topV2Pairs: Filtering V2 pairs from local pools', filterLogData)

                if (v2Pairs.length > 0) {
                  const getTVL = (pool: LocalPoolDataSource): number => {
                    const tvlValue = pool.totalValueLockedUSD ?? pool.reserveUSD
                    if (typeof tvlValue === 'object' && tvlValue !== null && 'value' in tvlValue) {
                      const value = (tvlValue as { value: string | number }).value
                      return typeof value === 'string' ? parseFloat(value) : value || 0
                    }
                    return typeof tvlValue === 'string'
                      ? parseFloat(tvlValue)
                      : typeof tvlValue === 'number'
                      ? tvlValue
                      : 0
                  }
                  v2Pairs.sort(
                    (a: LocalPoolDataSource, b: LocalPoolDataSource) => getTVL(b) - getTVL(a),
                  )

                  // Clean only top-N (+ buffer). Diary: 53k V2 pairs → cleanArray before slice → 8s HTTP_SLOW.
                  let rankedV2Pairs = v2Pairs
                  if (normalizedTokenFilter && normalizedTokenFilter.trim() !== '') {
                    const tokenFilterLower = normalizedTokenFilter.toLowerCase()
                    rankedV2Pairs = rankedV2Pairs.filter((pool) => {
                      const token0Id =
                        pool.token0?.address?.toLowerCase() || pool.token0?.id?.toLowerCase() || ''
                      const token1Id =
                        pool.token1?.address?.toLowerCase() || pool.token1?.id?.toLowerCase() || ''
                      return token0Id === tokenFilterLower || token1Id === tokenFilterLower
                    })
                  }
                  if (validatedTvlCursor) {
                    rankedV2Pairs = rankedV2Pairs.filter(
                      (pool) => getTVL(pool) < validatedTvlCursor,
                    )
                  }
                  const cleanBudget = Math.min(
                    rankedV2Pairs.length,
                    Math.max(validatedFirst * 3, validatedFirst + 16),
                  )
                  rankedV2Pairs = rankedV2Pairs.slice(0, cleanBudget)

                  getLogger().info('topV2Pairs: Using local data', {
                    ...requestContext,
                    localPairCount: v2Pairs.length,
                    rankedPairCount: rankedV2Pairs.length,
                    requestedCount: validatedFirst,
                  })
                  pairs = rankedV2Pairs.map((p: LocalPoolDataSource) => ({
                    pair: p,
                    chain: validatedChain,
                  }))
                } else {
                  // Log detailed information about why no V2 pairs were found
                  const protocolVersions = localPools
                    .map((p: LocalPoolDataSource) => String(p.protocolVersion))
                    .filter(Boolean)
                  const uniqueVersions = [...new Set(protocolVersions)]

                  getLogger().info('topV2Pairs: No local V2 pairs found, returning empty array', {
                    ...requestContext,
                    totalLocalPools: localPools.length,
                    validatedChain,
                    allLocalPoolsCount: allLocalPools.length,
                    localPoolsForChainCount: localPools.length,
                    note: 'Using local data source only, no subgraph fallback',
                    uniqueProtocolVersions: uniqueVersions,
                    samplePool: localPools[0]
                      ? {
                          chain: localPools[0].chain,
                          chainId: localPools[0].chainId,
                          protocolVersion: localPools[0].protocolVersion,
                        }
                      : null,
                    firstFewPools: localPools.slice(0, 3).map((p: LocalPoolDataSource) => ({
                      chain: p.chain,
                      chainId: p.chainId,
                      protocolVersion: p.protocolVersion,
                    })),
                  })
                }
              }
            } catch (error) {
              getLogger().debug('topV2Pairs: Error loading local data, returning empty array', {
                ...requestContext,
                error: error instanceof Error ? error.message : String(error),
                note: 'Using local data source only, no subgraph fallback',
              })
            }

            // Use local data only - no subgraph fallback
            // If local data is available (even if less than requested), return it
            // If no local data, return empty array
            if (pairs.length === 0) {
              // Log when no data found - this is important for debugging
              getLogger().debug('topV2Pairs: No local data available, returning empty array', {
                ...requestContext,
                cacheKey,
                validatedFirst,
                note: 'Using local data source only, no subgraph fallback',
              })
            } else {
              // Log when using local data (even if less than requested)
              getLogger().debug('topV2Pairs: Using local data', {
                ...requestContext,
                localPairsCount: pairs.length,
                requestedCount: validatedFirst,
                note:
                  pairs.length < validatedFirst
                    ? 'Returning available local data (less than requested)'
                    : 'Returning full local data',
              })
            }

            // ✅ 列表只包含 cleanPoolData(pool, chain) !== null 的项，保证每条符合 schema V2Pair（含 address: String!）
            const extractedPairs = pairs
              .map((p) => {
                // Extract pair from wrapper: { pair: V2Pair } or { pool: LocalPoolDataSource }
                if ('pair' in p && p.pair) {
                  const pair = p.pair
                  // If it's LocalPoolDataSource, clean it using cleanPoolData
                  if (
                    'protocolVersion' in pair &&
                    'chainId' in pair &&
                    pair.protocolVersion === 'V2'
                  ) {
                    const cleaned = cleanPoolData(pair as LocalPoolDataSource, validatedChain)
                    return cleaned as ResolversParentTypes['V2Pair']
                  }
                  // Otherwise, assume it's already a V2Pair
                  return pair as ResolversParentTypes['V2Pair']
                }
                // If it's in pool field (LocalPoolDataSource)
                if ('pool' in p && p.pool) {
                  const pool = p.pool
                  if (
                    'protocolVersion' in pool &&
                    'chainId' in pool &&
                    pool.protocolVersion === 'V2'
                  ) {
                    const cleaned = cleanPoolData(pool as LocalPoolDataSource, validatedChain)
                    return cleaned as ResolversParentTypes['V2Pair']
                  }
                }
                return null
              })
              .filter((p): p is ResolversParentTypes['V2Pair'] => {
                // Ensure pair is a valid V2Pair matching GraphQL schema
                return (
                  p !== null &&
                  p !== undefined &&
                  typeof p === 'object' &&
                  'address' in p &&
                  typeof (p as ResolversParentTypes['V2Pair']).address === 'string'
                )
              })

            // ✅ Filter by token if provided (使用 normalizedTokenFilter 确保一致性)
            if (normalizedTokenFilter && normalizedTokenFilter.trim() !== '') {
              const tokenFilterLower = normalizedTokenFilter.toLowerCase()
              const filteredPairs = extractedPairs.filter((pair) => {
                // Extract token IDs from V2Pair object (matching GraphQL schema)
                const token0Id =
                  (pair.token0 as { id?: string } | undefined)?.id?.toLowerCase() || ''
                const token1Id =
                  (pair.token1 as { id?: string } | undefined)?.id?.toLowerCase() || ''
                return token0Id === tokenFilterLower || token1Id === tokenFilterLower
              })
              getLogger().debug('topV2Pairs filtered by token', {
                ...requestContext,
                tokenFilter: normalizedTokenFilter,
                beforeFilter: extractedPairs.length,
                afterFilter: filteredPairs.length,
              })
              // Update extractedPairs with filtered results
              extractedPairs.length = 0
              extractedPairs.push(...filteredPairs)
            }

            // Apply cursor filter and limit
            let v2Pairs: Array<ResolversParentTypes['V2Pair']>
            if (validatedTvlCursor) {
              v2Pairs = extractedPairs
                .filter((pair) => {
                  const tvlUSD = getPoolTvlUsd(pair) || 0
                  return tvlUSD < validatedTvlCursor!
                })
                .slice(0, validatedFirst)
            } else {
              v2Pairs = extractedPairs.slice(0, validatedFirst)
            }

            const pairsData = v2Pairs.map((pair) => ({
              pair,
              chain: validatedChain,
            }))

            // Only cache non-empty results to avoid caching empty arrays
            // Empty arrays indicate no data available, which may change when local data is updated
            if (pairsData.length > 0) {
              context.cacheDataSource.setCached(
                cacheKey,
                pairsData,
                context.cacheDataSource.CACHE_TTL.POOL_LIST,
              )
            } else {
              getLogger().debug(
                'topV2Pairs: Not caching empty result, will re-query on next request',
                {
                  ...requestContext,
                  cacheKey,
                },
              )
            }

            // ✅ Return extracted V2Pair objects (already validated and matching GraphQL schema)
            return v2Pairs
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('topV2Pairs', error, requestContext)
              return []
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('topV2Pairs', error, {
          ...requestContext,
          requestId:
            requestContext.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
        })
        return []
      })
    },

    /**
     * Get V2 transactions
     *
     * Fetches V2 pair transactions (swaps, mints, burns) with rate limiting and error handling.
     * Combines all transaction types to match frontend PoolTransactionType enum requirements.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source - fallback if subgraph fails
     * 3. Subgraph queries - fetches swaps, mints, burns in parallel
     *
     * ## Rate Limiting
     * - Rate limit key: `{chain}:v2Transactions`
     * - Prevents subgraph overload
     * - Returns empty array if rate limit exceeded (graceful degradation)
     *
     * ## Transaction Types
     * - Swaps (SWAP): Token swaps within V2 pairs
     * - Mints (ADD): Adding liquidity to V2 pairs
     * - Burns (REMOVE): Removing liquidity from V2 pairs
     *
     * ## Caching
     * - Uses tiered caching with 'transactionData' tier
     * - Cache key includes chain, first, and timestampCursor
     *
     * ## Error Handling
     * - Network errors: Retry with exponential backoff (max 2 retries)
     * - Rate limit exceeded: Returns empty array with warning log
     * - Subgraph failures: Falls back to local data source
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.first - Maximum number of transactions to return (max 1000)
     * @param args.timestampCursor - Optional timestamp cursor for pagination
     * @param context - Apollo Server context with requestId
     * @param info - GraphQL resolve info (optional)
     * @returns Array of PoolTransaction objects, sorted by timestamp descending
     *
     * @example
     * ```graphql
     * query {
     *   v2Transactions(chain: ETHEREUM, first: 50, timestampCursor: 1234567890) {
     *     id
     *     type
     *     hash
     *     timestamp
     *   }
     * }
     * ```
     */
    v2Transactions: async (
      _: ResolversParentTypes['Query'],
      args: QueryV2TransactionsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['PoolTransaction'] | null>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        Array<ResolversParentTypes['PoolTransaction'] | null>
      >(info, context.cacheDataSource, _)
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'v2Transactions') ?? {}
      const params = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        first: (argsFromInfo.first as number) ?? args.first,
        timestampCursor:
          (argsFromInfo.timestampCursor as number | undefined) ?? args.timestampCursor,
        orderBy:
          (argsFromInfo.orderBy as string | undefined) ?? (args as { orderBy?: string }).orderBy,
        asc: (argsFromInfo.asc as boolean | undefined) ?? (args as { asc?: boolean }).asc,
      }
      const { chain, first, timestampCursor, orderBy, asc } = params
      const requestContext = createErrorContext(
        'v2Transactions',
        { chain, first, timestampCursor },
        context.requestId,
      )
      const requestId = context.requestId || (`req_${getCurrentTimestamp().toString()}` as string)

      return measurePerformance(
        'v2Transactions',
        async () => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(
              chain,
              'v2Transactions',
            )
            const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
            const validatedTimestampCursor =
              timestampCursor !== undefined
                ? AddressValidator.validateTimestamp(timestampCursor, 'timestampCursor')
                : undefined

            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(validatedChain)) {
              getLogger().debug('v2Transactions: Solana chain has no Uniswap pools', requestContext)
              // ✅ 缓存 Solana 的空结果（使用已验证的参数）
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'v2Transactions',
                chain: validatedChain,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy,
                asc,
              } as Parameters<typeof context.cacheDataSource.CacheKeys.query>[0])
              setCachedWithTier(cacheKey, [], 'transactionData')
              return []
            }

            // Rate limiting: Check rate limit before processing
            const rateLimitKey = `${validatedChain}:v2Transactions`
            const rateLimitResult = checkRateLimit(rateLimitKey, 'transactions')
            if (!rateLimitResult.allowed) {
              const structuredError = createStructuredError(
                new Error(
                  `Rate limit exceeded. Retry after ${rateLimitResult.retryAfter} seconds.`,
                ),
                {
                  ...requestContext,
                  requestId,
                  rateLimitRemaining: rateLimitResult.remaining,
                  operation: 'v2Transactions',
                },
              )
              getLogger().warn('v2Transactions rate limit exceeded', structuredError)
              // Return empty array with graceful degradation instead of throwing
              return []
            }

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'v2Transactions',
              chain: validatedChain,
              first: validatedFirst,
              timestampCursor: validatedTimestampCursor,
              orderBy,
              asc,
            } as Parameters<typeof context.cacheDataSource.CacheKeys.query>[0])

            // Try tiered cache first
            const cachedResult = getCachedWithTier<PoolTransaction[]>(cacheKey, 'transactionData')
            if (cachedResult) {
              // Lightweight validation: only check critical fields (token0, token1) for performance
              // Full re-cleaning is expensive for large datasets, so we only validate essential fields
              const validatedCached = cachedResult.data.filter((tx) => validateTransactionCache(tx))

              if (validatedCached.length > 0) {
                // If some transactions were invalid, log but don't fail the entire cache
                if (validatedCached.length < cachedResult.data.length) {
                  getLogger().debug('v2Transactions cache: filtered invalid transactions', {
                    ...requestContext,
                    cacheKey,
                    originalCount: cachedResult.data.length,
                    validCount: validatedCached.length,
                    filteredCount: cachedResult.data.length - validatedCached.length,
                    tier: cachedResult.tier,
                  })
                }
                getLogger().debug('v2Transactions cache HIT', {
                  ...requestContext,
                  cacheKey,
                  count: validatedCached.length,
                  tier: cachedResult.tier,
                })
                // Prefetch fresh data in background if using stale cache
                if (cachedResult.tier === 'stale') {
                  prefetchRelated(
                    cacheKey,
                    async () => {
                      // This will be called in background to refresh cache
                      return await fetchV2Transactions(
                        validatedChain,
                        validatedFirst,
                        validatedTimestampCursor,
                        undefined,
                        getChainApolloClientOptionsFromContext(context),
                      )
                    },
                    'transactionData',
                    { priority: 'low' },
                  ).catch(() => {
                    // Ignore prefetch errors
                  })
                }
                return validatedCached
              } else {
                // All cached data was invalid, clear cache and continue with fresh fetch
                getLogger().debug(
                  'v2Transactions cached data invalid, clearing cache and fetching fresh',
                  {
                    ...requestContext,
                    cacheKey,
                    originalCount: cachedResult.data.length,
                  },
                )
              }
            }

            getLogger().debug('v2Transactions cache MISS, trying local data source first', {
              ...requestContext,
              cacheKey,
              validatedFirst,
            })

            // Try to get transactions from local data source first
            const { getLocalTransactionsByChainAndVersion } = await import(
              '../services/localDataService.js'
            )
            const localTransactions = getLocalTransactionsByChainAndVersion(validatedChain, 'V2')

            if (localTransactions.length > 0) {
              getLogger().debug('v2Transactions found in local data source', {
                ...requestContext,
                localCount: localTransactions.length,
              })

              // Filter and sort local transactions
              let filteredTransactions = localTransactions

              // Filter by timestamp cursor if provided
              if (validatedTimestampCursor !== undefined) {
                filteredTransactions = filteredTransactions.filter((tx) => {
                  const txTimestamp =
                    tx.timestamp || (tx as { blockTimestamp?: number }).blockTimestamp || 0
                  return txTimestamp <= validatedTimestampCursor
                })
              }

              // Sort by orderBy (default TIMESTAMP desc)
              const sortedTransactions = sortPoolTransactionsByField(
                filteredTransactions,
                orderBy ?? 'TIMESTAMP',
                asc ?? false,
              )

              // Limit to requested count
              const limitedTransactions = sortedTransactions.slice(0, validatedFirst)

              if (limitedTransactions.length > 0) {
                // Clean and transform transaction data
                const cleanedTransactions = cleanArray(limitedTransactions, (tx) =>
                  cleanTransactionData(tx as TransactionDataInput, validatedChain),
                )

                // Cache the result
                setCachedWithTier(cacheKey, cleanedTransactions, 'transactionData')

                getLogger().debug('v2Transactions query completed from local data', {
                  ...requestContext,
                  requestedCount: validatedFirst,
                  resultCount: cleanedTransactions.length,
                })

                return cleanedTransactions
              }
            }

            getLogger().debug('v2Transactions not found in local data, fetching from subgraph', {
              ...requestContext,
              cacheKey,
              validatedFirst,
            })

            // Use graceful degradation: try primary source with fallback
            const transactions = await withGracefulDegradation(
              // Primary: Fetch from subgraph
              async () => {
                return await retryWithBackoff(
                  async () => {
                    return await fetchV2Transactions(
                      validatedChain,
                      validatedFirst,
                      validatedTimestampCursor,
                      undefined,
                      getChainApolloClientOptionsFromContext(context),
                    )
                  },
                  {
                    maxRetries: 2,
                    initialDelay: 1000,
                    context: { ...requestContext, requestId, operation: 'v2Transactions' },
                  },
                )
              },
              // Fallback: Try local data again (in case subgraph fails)
              async () => {
                getLogger().debug(
                  'v2Transactions: Subgraph failed, trying local data as final fallback',
                  {
                    ...requestContext,
                    note: 'Subgraph network error occurred, attempting to use local data source',
                  },
                )

                // Try local data again as final fallback
                const {
                  getLocalTransactionsByChainAndVersion: getLocalTransactionsFallback,
                  isLocalDataAvailable,
                } = await import('../services/localDataService.js')

                // Check if local data file exists
                const localDataAvailable = isLocalDataAvailable()
                if (!localDataAvailable) {
                  getLogger().debug(
                    'v2Transactions: Local transactions file (localTransactions.json) not found',
                    {
                      ...requestContext,
                      note: 'Consider running generateHistoricalTVLData script to populate local data',
                      filePath: 'backend/src/web/localTransactions.json',
                    },
                  )
                }

                const fallbackLocalTransactions = getLocalTransactionsFallback(validatedChain, 'V2')

                getLogger().debug('v2Transactions: Fallback local data check result', {
                  ...requestContext,
                  localDataAvailable,
                  fallbackLocalTransactionsCount: fallbackLocalTransactions.length,
                  note:
                    fallbackLocalTransactions.length === 0
                      ? 'No V2 transactions found in local data for this chain. Check that localTransactions.json contains transactions with chain matching the requested chain and protocolVersion="V2".'
                      : 'Found local transactions as fallback',
                })

                if (fallbackLocalTransactions.length > 0) {
                  // Filter and sort local transactions
                  let filteredTransactions = fallbackLocalTransactions

                  // Filter by timestamp cursor if provided
                  if (validatedTimestampCursor !== undefined) {
                    filteredTransactions = filteredTransactions.filter((tx) => {
                      const txTimestamp =
                        tx.timestamp || (tx as { blockTimestamp?: number }).blockTimestamp || 0
                      return txTimestamp <= validatedTimestampCursor
                    })
                  }

                  // Sort by orderBy (default TIMESTAMP desc)
                  const sortedTransactions = sortPoolTransactionsByField(
                    filteredTransactions,
                    orderBy ?? 'TIMESTAMP',
                    asc ?? false,
                  )

                  // Limit to requested count
                  const limitedTransactions = sortedTransactions.slice(0, validatedFirst)

                  if (limitedTransactions.length > 0) {
                    // Clean and transform transaction data
                    const cleanedTransactions = cleanArray(limitedTransactions, (tx) =>
                      cleanTransactionData(tx as TransactionDataInput, validatedChain),
                    )

                    // Cache the result
                    setCachedWithTier(cacheKey, cleanedTransactions, 'transactionData')

                    getLogger().debug('v2Transactions query completed from local data (fallback)', {
                      ...requestContext,
                      requestedCount: validatedFirst,
                      resultCount: cleanedTransactions.length,
                      source: 'local (fallback after subgraph failure)',
                    })

                    return cleanedTransactions
                  }
                }

                // If local data also fails, return empty array
                getLogger().warn(
                  'v2Transactions: Both subgraph and local data failed, returning empty array',
                  {
                    ...requestContext,
                    note: 'No transactions available from either subgraph or local data source',
                  },
                )
                return []
              },
              { ...requestContext, requestId, operation: 'v2Transactions' },
            )

            // Sort by orderBy (default TIMESTAMP desc) before caching and returning
            const sortedTransactions = sortPoolTransactionsByField(
              transactions,
              orderBy ?? 'TIMESTAMP',
              asc ?? false,
            )

            // Cache the result with tiered caching
            setCachedWithTier(cacheKey, sortedTransactions, 'transactionData')

            getLogger().debug('v2Transactions query completed', {
              ...requestContext,
              requestedCount: validatedFirst,
              resultCount: sortedTransactions.length,
              rateLimitRemaining: rateLimitResult.remaining,
            })

            return sortedTransactions
          } catch (error) {
            // Enhanced error handling with structured errors
            return handleErrorWithFallback(
              error,
              { ...requestContext, requestId, operation: 'v2Transactions' },
              [],
              { logLevel: 'error' },
            )
          }
        },
        requestContext,
      ).catch((error) => {
        return handleErrorWithFallback(
          error,
          { ...requestContext, requestId, operation: 'v2Transactions' },
          [],
          {
            logLevel: 'error',
          },
        )
      })
    },

    /**
     * Get a single V4 pool by poolId (with caching and prefetching)
     * For Solana, returns null (Solana doesn't use Uniswap pools)
     */
    v4Pool: async (
      _: ResolversParentTypes['Query'],
      args: QueryV4PoolArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['V4Pool'] | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        PoolDataWrapper | ResolversParentTypes['V4Pool'] | null
      >(info, context.cacheDataSource, _)
      const argsFromInfo = extractFieldArguments(info, 'v4Pool') ?? {}
      const params: QueryV4PoolArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        poolId: (argsFromInfo.poolId as string) ?? args.poolId,
      }
      if (cached != null) {
        if (
          typeof cached === 'object' &&
          cached !== null &&
          'pool' in cached &&
          (cached as PoolDataWrapper).pool
        ) {
          return (cached as PoolDataWrapper).pool as ResolversParentTypes['V4Pool']
        }
        return cached as ResolversParentTypes['V4Pool'] | null
      }
      if (shouldShortCircuitQueryField(info)) {
        return null
      }
      const { chain, poolId } = params
      const requestContext = createErrorContext(
        'v4Pool',
        { chain, poolId },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'v4Pool',
        async () => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(chain, 'v4Pool')
            // V4 pools use poolId (64-char hash) instead of address (42-char)
            const { validateV4PoolId } = await import('../utils/validation.js')
            const validatedPoolId = validateV4PoolId(poolId, 'poolId')
            const poolIdLower = validatedPoolId.toLowerCase()

            // Solana doesn't use Uniswap pools
            const solanaResult = handleSolanaChain<null>(
              validatedChain,
              'v4Pool',
              'null',
              context.cacheDataSource.CacheKeys.query({
                field: 'v4Pool',
                chain: validatedChain,
                poolId: poolIdLower,
              }),
              context.cacheDataSource.CACHE_TTL.V4_POOL_DATA,
            )
            if (solanaResult !== null) {
              return solanaResult as ResolversParentTypes['V4Pool'] | null
            }

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'v4Pool',
              chain: validatedChain,
              poolId: poolIdLower,
            })

            // Check cache first
            const cached = context.cacheDataSource.getCached<PoolDataWrapper | null>(cacheKey)
            if (cached) {
              getLogger().debug('v4Pool cache HIT', { ...requestContext, cacheKey })
              prefetchTokensFromPools([cached.pool || cached], {
                prefetchProject: true,
                prefetchMarket: true,
                parallel: true,
              }).catch((error) => {
                getLogger().debug('v4Pool prefetch failed (non-critical)', {
                  ...requestContext,
                  error,
                })
              })

              // Extract pool from cached wrapper
              if ('pool' in cached && cached.pool) {
                return cached.pool as ResolversParentTypes['V4Pool']
              }
              return cached as ResolversParentTypes['V4Pool']
            }

            getLogger().debug('v4Pool cache MISS, trying local data first', {
              ...requestContext,
              cacheKey,
            })

            // Try local data first as fallback
            let poolData: PoolDataWithId | null = null
            try {
              const { getLocalPool } = await import('../services/localDataService.js')
              const localPool = getLocalPool(
                getChainId(validatedChain),
                (poolId || '').toLowerCase() as string,
              )

              if (localPool) {
                // Check if it's a V4 pool (V4 pools have poolId field)
                const version = localPool.protocolVersion
                const hasPoolId = localPool.poolId || localPool.id
                if (
                  version === 'V4' ||
                  (typeof version === 'string' && version.toUpperCase() === 'V4') ||
                  hasPoolId
                ) {
                  getLogger().debug('v4Pool: Found in local data', {
                    ...requestContext,
                    poolId: poolIdLower,
                  })
                  // ✅ Use convertLocalPoolToV4Pool to convert LocalPoolDataSource to V4Pool format
                  // This ensures complete matching with frontend GraphQL schema
                  // Type assertion: We've already checked that this is a V4 pool
                  const v4Pool = await convertLocalPoolToV4Pool(
                    localPool as LocalPoolDataSource & {
                      protocolVersion: 'V4'
                      poolId: string
                      chain: Chain
                    },
                  )
                  if (!v4Pool) {
                    getLogger().warn('v4Pool: Local data conversion failed', {
                      ...requestContext,
                      poolId: poolIdLower,
                    })
                    // Continue to try subgraph
                  } else {
                    // Additional validation: verify poolId matches
                    if (v4Pool.poolId && v4Pool.poolId.toLowerCase() !== poolIdLower) {
                      getLogger().warn('v4Pool: Local data poolId mismatch', {
                        ...requestContext,
                        expectedPoolId: poolIdLower,
                        actualPoolId: v4Pool.poolId,
                      })
                      // Continue to try subgraph instead of using mismatched data
                    } else {
                      // ✅ 构建完整的 V4Pool 对象，包含所有字段数据，供 resolver 从父对象中获取
                      const completeV4Pool: ResolversParentTypes['V4Pool'] = {
                        ...v4Pool,
                        chain: validatedChain,
                        poolId: poolIdLower,
                        id: poolIdLower,
                        protocolVersion: ProtocolVersion.V4,
                        // ✅ 包含 LocalPoolDataSource 中的字段，供 resolver 从父对象中获取
                        volume24h: localPool.volume24h,
                        volumeUSD: localPool.volumeUSD,
                        totalLiquidityPercentChange24h: localPool.totalLiquidityPercentChange24h,
                        historicalVolume: localPool.historicalVolume,
                        priceHistory: localPool.priceHistory,
                        totalLiquidity: localPool.totalLiquidity || localPool.totalLiquidityAmount,
                        totalValueLockedUSD: localPool.totalValueLockedUSD,
                      } as ResolversParentTypes['V4Pool']

                      const { getLocalTokenForLookup } = await import(
                        '../services/localDataService.js'
                      )
                      const { enrichPoolTokensWithLocalMarkets } = await import(
                        '../utils/poolTokenLocalMarket.js'
                      )
                      enrichPoolTokensWithLocalMarkets(
                        completeV4Pool,
                        validatedChain,
                        getLocalTokenForLookup,
                      )

                      poolData = {
                        pool: completeV4Pool,
                        chain: validatedChain,
                        poolId: poolIdLower,
                      }
                      // Cache the result (使用 V4 专用的缓存 TTL)
                      context.cacheDataSource.setCached(
                        cacheKey,
                        poolData,
                        context.cacheDataSource.CACHE_TTL.V4_POOL_DATA,
                      )

                      // Prefetch token data in background
                      prefetchTokensFromPools([completeV4Pool], {
                        prefetchProject: true,
                        prefetchMarket: true,
                        parallel: true,
                      }).catch((error) => {
                        getLogger().debug('v4Pool prefetch failed (non-critical)', {
                          ...requestContext,
                          error,
                        })
                      })

                      getLogger().debug('v4Pool: Using local data (converted to V4Pool format)', {
                        ...requestContext,
                        poolId: poolIdLower,
                        token0: v4Pool.token0?.symbol,
                        token1: v4Pool.token1?.symbol,
                        hook: v4Pool.hook
                          ? { id: v4Pool.hook.id, address: v4Pool.hook.address }
                          : null,
                        rewardsCampaign: v4Pool.rewardsCampaign
                          ? { id: v4Pool.rewardsCampaign.id }
                          : null,
                      })

                      // Return complete V4Pool with all fields
                      return completeV4Pool
                    }
                  }
                }
              }
            } catch (error) {
              getLogger().debug('v4Pool: Error loading local data, trying subgraph', {
                ...requestContext,
                error: error instanceof Error ? error.message : String(error),
              })
            }

            // If local data not found, try subgraph
            getLogger().debug('v4Pool: Fetching from subgraph', { ...requestContext, cacheKey })

            try {
              // Use chain-specific client for V4
              const chainClient = createChainApolloClient(
                validatedChain,
                ProtocolVersionEnum.V4,
                getChainApolloClientOptionsFromContext(context),
              )

              const result = await chainClient.query({
                query: GET_V4_POOL_QUERY,
                variables: { poolId: poolIdLower },
                fetchPolicy: 'network-only',
              })

              if (!result.data?.pool) {
                getLogger().warn('v4Pool not found in subgraph', {
                  ...requestContext,
                  poolId: poolIdLower,
                })
                return null
              }

              // Clean and validate pool data
              const cleanedPool = cleanPoolData(result.data.pool, validatedChain)
              if (!cleanedPool) {
                getLogger().warn('v4Pool data validation failed', {
                  ...requestContext,
                  poolId: poolIdLower,
                })
                return null
              }

              // ✅ 构建完整的 V4Pool 对象，包含所有字段数据
              const v4Pool: ResolversParentTypes['V4Pool'] = {
                ...cleanedPool,
                chain: validatedChain,
                poolId: poolIdLower,
                id: poolIdLower,
                protocolVersion: ProtocolVersion.V4,
              } as ResolversParentTypes['V4Pool']

              poolData = {
                pool: v4Pool,
                chain: validatedChain,
                poolId: poolIdLower,
              }

              // Cache the result (使用 V4 专用的缓存 TTL)
              context.cacheDataSource.setCached(
                cacheKey,
                poolData,
                context.cacheDataSource.CACHE_TTL.V4_POOL_DATA,
              )

              // Prefetch token data in background
              prefetchTokensFromPools([v4Pool], {
                prefetchProject: true,
                prefetchMarket: true,
                parallel: true,
              }).catch((error) => {
                getLogger().debug('v4Pool prefetch failed (non-critical)', {
                  ...requestContext,
                  error,
                })
              })

              getLogger().debug('v4Pool query completed', {
                ...requestContext,
                poolId: poolIdLower,
                token0: cleanedPool.token0?.symbol,
                token1: cleanedPool.token1?.symbol,
              })

              // Return complete V4Pool with all fields
              return v4Pool
            } catch (subgraphError) {
              // If subgraph fails and we haven't tried local data yet, try it as final fallback
              if (!poolData) {
                getLogger().debug('v4Pool: Subgraph failed, trying local data as final fallback', {
                  ...requestContext,
                  error:
                    subgraphError instanceof Error ? subgraphError.message : String(subgraphError),
                })

                try {
                  const { getLocalPool } = await import('../services/localDataService.js')
                  const localPool = getLocalPool(
                    getChainId(validatedChain),
                    (poolIdLower || '').toLowerCase() as string,
                  )

                  if (localPool) {
                    const version = localPool.protocolVersion
                    const hasPoolId = localPool.poolId || localPool.id
                    if (
                      version === 'V4' ||
                      (typeof version === 'string' && version.toUpperCase() === 'V4') ||
                      hasPoolId
                    ) {
                      // ✅ Use convertLocalPoolToV4Pool to convert LocalPoolDataSource to V4Pool format
                      // Type assertion: We've already checked that this is a V4 pool
                      const v4Pool = await convertLocalPoolToV4Pool(
                        localPool as LocalPoolDataSource & {
                          protocolVersion: 'V4'
                          poolId: string
                          chain: Chain
                        },
                      )
                      if (v4Pool) {
                        // ✅ 构建完整的 V4Pool 对象，包含所有字段数据
                        const completeV4Pool: ResolversParentTypes['V4Pool'] = {
                          ...v4Pool,
                          chain: validatedChain,
                          poolId: poolIdLower,
                          id: poolIdLower,
                          protocolVersion: ProtocolVersion.V4,
                          // ✅ 包含 LocalPoolDataSource 中的字段，供 resolver 从父对象中获取
                          volume24h: localPool.volume24h,
                          volumeUSD: localPool.volumeUSD,
                          totalLiquidityPercentChange24h: localPool.totalLiquidityPercentChange24h,
                          historicalVolume: localPool.historicalVolume,
                          priceHistory: localPool.priceHistory,
                          totalLiquidity:
                            localPool.totalLiquidity || localPool.totalLiquidityAmount,
                          totalValueLockedUSD: localPool.totalValueLockedUSD,
                        } as ResolversParentTypes['V4Pool']

                        const { getLocalTokenForLookup: getLocalTokenForLookupFallback } =
                          await import('../services/localDataService.js')
                        const { enrichPoolTokensWithLocalMarkets: enrichPoolTokensFallback } =
                          await import('../utils/poolTokenLocalMarket.js')
                        enrichPoolTokensFallback(
                          completeV4Pool,
                          validatedChain,
                          getLocalTokenForLookupFallback,
                        )

                        poolData = {
                          pool: completeV4Pool,
                          chain: validatedChain,
                          poolId: poolIdLower,
                        }
                        // Cache the result (使用 V4 专用的缓存 TTL)
                        context.cacheDataSource.setCached(
                          cacheKey,
                          poolData,
                          context.cacheDataSource.CACHE_TTL.V4_POOL_DATA,
                        )

                        // Prefetch token data in background
                        prefetchTokensFromPools([v4Pool], {
                          prefetchProject: true,
                          prefetchMarket: true,
                          parallel: true,
                        }).catch((error) => {
                          getLogger().debug('v4Pool prefetch failed (non-critical)', {
                            ...requestContext,
                            error,
                          })
                        })

                        getLogger().debug(
                          'v4Pool: Using local data as fallback (converted to V4Pool format)',
                          {
                            ...requestContext,
                            poolId: poolIdLower,
                            token0: v4Pool.token0?.symbol,
                            token1: v4Pool.token1?.symbol,
                            hook: v4Pool.hook
                              ? { id: v4Pool.hook.id, address: v4Pool.hook.address }
                              : null,
                            rewardsCampaign: v4Pool.rewardsCampaign
                              ? { id: v4Pool.rewardsCampaign.id }
                              : null,
                          },
                        )

                        return v4Pool
                      }
                    }
                  }
                } catch (localError) {
                  getLogger().debug('v4Pool: Local data fallback also failed', {
                    ...requestContext,
                    error: localError instanceof Error ? localError.message : String(localError),
                  })
                }
              }

              // 本地无 V4 数据时（可能是 V2/V3 池或 poolId 不匹配），静默返回 null，不抛出
              return null
            }
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('v4Pool', error, requestContext)
              return null
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('v4Pool', error, requestContext)
        return null
      })
    },

    /**
     * Get top V4 pools by TVL
     *
     * Fetches the top V4 pools sorted by Total Value Locked (TVL) with pagination support.
     * Similar to topV3Pools but for V4 pools.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localPools.json) - filters and sorts V4 pools
     * 3. No subgraph fallback - uses local data only for performance
     *
     * ## Filtering & Sorting
     * - Filters pools by protocol version (V4 only)
     * - Sorts by TVL descending
     * - Supports token filter (filters pools containing the specified token)
     * - Supports TVL cursor for pagination
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.POOL_LIST)
     * - Cache key includes chain, first, tvlCursor, and tokenFilter
     * - Empty results are not cached (allows re-querying)
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.first - Maximum number of pools to return (max 1000)
     * @param args.tvlCursor - Optional TVL cursor for pagination
     * @param args.tokenFilter - Optional token address to filter pools containing this token
     * @param context - Apollo Server context
     * @returns Array of PoolDataArray objects, sorted by TVL descending
     *
     * @example
     * ```graphql
     * query {
     *   topV4Pools(chain: ETHEREUM, first: 10, tvlCursor: 1000000) {
     *     pool {
     *       id
     *       totalValueLockedUSD
     *     }
     *   }
     * }
     * ```
     */
    topV4Pools: async (
      _: ResolversParentTypes['Query'],
      args: QueryTopV4PoolsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['V4Pool']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        PoolDataArray | Array<ResolversParentTypes['V4Pool']>
      >(info, context.cacheDataSource, _)
      if (cached != null && Array.isArray(cached)) {
        if (
          cached.length > 0 &&
          typeof cached[0] === 'object' &&
          cached[0] !== null &&
          'pool' in cached[0]
        ) {
          return (cached as PoolDataArray)
            .map((p) => p.pool)
            .filter((p): p is ResolversParentTypes['V4Pool'] => p != null)
        }
        return cached as Array<ResolversParentTypes['V4Pool']>
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      // ✅ 显式用 extractFieldArguments(info) 取 args，与 resolveFieldCache 的 CacheKeys.query 一致
      const argsFromInfo = extractFieldArguments(info, 'topV4Pools') ?? {}
      const params: QueryTopV4PoolsArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        first: (argsFromInfo.first as number) ?? args.first,
        tvlCursor: (argsFromInfo.tvlCursor as number | undefined) ?? args.tvlCursor,
        tokenFilter: (argsFromInfo.tokenFilter as string | undefined) ?? args.tokenFilter,
      }
      const { chain, first, tvlCursor, tokenFilter } = params
      const requestContext = createErrorContext(
        'topV4Pools',
        { chain, first, tvlCursor, tokenFilter },
        context.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance(
        'topV4Pools',
        async () => {
          try {
            const validatedChain = AddressValidator.validateChainWithWarning(chain, 'topV4Pools')

            getLogger().info('topV4Pools: Request received', {
              ...requestContext,
              originalChain: chain,
              validatedChain,
              chainType: typeof chain,
            })
            const validatedFirst = AddressValidator.validatePagination(first, 100, 'first')
            const validatedTvlCursor = tvlCursor
              ? AddressValidator.validateNumeric(tvlCursor, 'tvlCursor')
              : undefined
            const normalizedTokenFilter =
              tokenFilter && tokenFilter.trim() !== '' ? tokenFilter.trim() : undefined

            // ✅ 与 resolveFieldCache 相同的 CacheKeys.query({ field: 'topV4Pools', ... }) 读/写缓存
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'topV4Pools',
              chain: validatedChain,
              first: validatedFirst,
              tvlCursor: validatedTvlCursor ?? undefined,
              tokenFilter: normalizedTokenFilter,
            })

            if (AddressValidator.isSolana(validatedChain)) {
              getLogger().debug('topV4Pools: Solana chain has no Uniswap pools', requestContext)
              const solanaFirst = AddressValidator.validatePagination(first, 1000, 'first')
              const solanaTvlCursor = AddressValidator.validateNumeric(
                tvlCursor,
                'tvlCursor',
                0,
                undefined,
                true,
              )
              const solanaCacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'topV4Pools',
                chain: validatedChain,
                first: solanaFirst,
                tvlCursor: solanaTvlCursor ?? undefined,
                tokenFilter: normalizedTokenFilter,
              })
              context.cacheDataSource.setCached(
                solanaCacheKey,
                [],
                context.cacheDataSource.CACHE_TTL.POOL_LIST,
              )
              return []
            }

            // Check cache first
            const cached = context.cacheDataSource.getCached<PoolDataArray | null>(cacheKey)
            if (cached) {
              // If cached data is empty array, clear cache and re-query to check if local data is now available
              if (Array.isArray(cached) && cached.length === 0) {
                getLogger().debug(
                  'topV4Pools cache HIT but empty, clearing cache and re-querying local data',
                  {
                    ...requestContext,
                    cacheKey,
                  },
                )
                const { clearCacheKey } = await import('../utils/graphQLcache.js')
                clearCacheKey(cacheKey)
                // Fall through to re-query local data
              } else {
                getLogger().debug('topV4Pools cache HIT', {
                  ...requestContext,
                  cacheKey,
                  count: cached.length,
                })
                prefetchTokensFromPools(
                  cached
                    .map((item) => (item.pool || item) as LocalPoolDataSource)
                    .filter((p): p is LocalPoolDataSource => p !== undefined),
                  {
                    prefetchProject: true,
                    prefetchMarket: true,
                    parallel: true,
                  },
                ).catch((error) => {
                  getLogger().debug('topV4Pools prefetch failed (non-critical)', {
                    ...requestContext,
                    error,
                  })
                })

                // ✅ Extract pool objects from cached array using extractV4PoolsFromArray
                // This ensures proper extraction from parent objects matching GraphQL schema
                return extractV4PoolsFromArray(cached, validatedChain)
              }
            }

            getLogger().debug('topV4Pools cache MISS, trying local data first', {
              ...requestContext,
              cacheKey,
              validatedFirst,
              validatedTvlCursor,
            })

            // Try local data first (only for supported chains)
            let pools: Array<{ pool?: V3Pool | V4Pool | LocalPoolDataSource }> = []
            try {
              const { isSupportedChainForLocalData } = await import('../utils/validation.js')

              // Skip local data for UNKNOWN_CHAIN and SOLANA
              if (!isSupportedChainForLocalData(validatedChain)) {
                getLogger().info(
                  'topV4Pools: Chain not supported for local data, skipping local query',
                  {
                    ...requestContext,
                    validatedChain,
                    originalChain: chain,
                    isSupported: isSupportedChainForLocalData(validatedChain),
                  },
                )
              } else {
                const { getLocalPoolsByChainId, getLocalPools } = await import(
                  '../services/localDataService.js'
                )
                const allLocalPools = getLocalPools()
                const localPools = getLocalPoolsByChainId(getChainId(validatedChain))

                // Always log this information to help debug
                getLogger().info('topV4Pools: Checking local data', {
                  ...requestContext,
                  validatedChain,
                  allLocalPoolsCount: allLocalPools.length,
                  localPoolsForChainCount: localPools.length,
                  sampleChain: allLocalPools[0]?.chain,
                  sampleChainId: allLocalPools[0]?.chainId,
                  sampleProtocolVersion: allLocalPools[0]?.protocolVersion,
                })

                // Filter V4 pools (check protocolVersion or version field)
                const v4Pools = localPools.filter((pool: LocalPoolDataSource) => {
                  return pool.protocolVersion === 'V4'
                })

                // Log detailed filtering information
                const protocolVersions = localPools
                  .map((p: LocalPoolDataSource) => String(p.protocolVersion))
                  .filter(Boolean)
                const uniqueVersions = [...new Set(protocolVersions)]
                const versionCounts = uniqueVersions.map(
                  (v: unknown): { version: string; count: number } => ({
                    version: String(v),
                    count: localPools.filter(
                      (p: LocalPoolDataSource) => String(p.protocolVersion) === String(v),
                    ).length,
                  }),
                )

                getLogger().info('topV4Pools: Filtering V4 pools from local pools', {
                  ...requestContext,
                  validatedChain,
                  localPoolsCount: localPools.length,
                  v4PoolsCount: v4Pools.length,
                  uniqueProtocolVersions: uniqueVersions,
                  protocolVersionCounts: versionCounts,
                  sampleLocalPool: localPools[0]
                    ? {
                        chain: localPools[0].chain,
                        chainId: localPools[0].chainId,
                        protocolVersion: localPools[0].protocolVersion,
                      }
                    : null,
                  firstFewV4Pools: v4Pools.slice(0, 3).map((p: LocalPoolDataSource) => ({
                    id: p.id,
                    chain: p.chain,
                    chainId: p.chainId,
                    protocolVersion: p.protocolVersion,
                  })),
                })

                if (v4Pools.length > 0) {
                  // Sort by TVL (descending) - this matches frontend expectation of "top" pools
                  const sortedV4Pools = [...v4Pools].sort(
                    (a: LocalPoolDataSource, b: LocalPoolDataSource) => {
                      const getTVL = (pool: LocalPoolDataSource): number => {
                        if (
                          typeof pool.totalValueLockedUSD === 'object' &&
                          pool.totalValueLockedUSD?.value
                        ) {
                          const value = pool.totalValueLockedUSD.value
                          return typeof value === 'string' ? parseFloat(value) : value
                        }
                        if (typeof pool.totalValueLockedUSD === 'string') {
                          return parseFloat(pool.totalValueLockedUSD)
                        }
                        if (typeof pool.totalValueLockedUSD === 'number') {
                          return pool.totalValueLockedUSD
                        }
                        return 0
                      }
                      return getTVL(b) - getTVL(a)
                    },
                  )
                  getLogger().info('topV4Pools: Using local data', {
                    ...requestContext,
                    localPoolCount: sortedV4Pools.length,
                    sampleTVL: sortedV4Pools[0]
                      ? {
                          id: sortedV4Pools[0].id,
                          tvl:
                            sortedV4Pools[0].totalValueLockedUSD?.value ||
                            sortedV4Pools[0].totalValueLockedUSD,
                        }
                      : null,
                  })
                  // ✅ Use convertLocalPoolToV4Pool to convert each LocalPoolDataSource to V4Pool format
                  // This ensures complete matching with frontend GraphQL schema
                  // Type assertion: sortedV4Pools are already filtered to be V4 pools
                  const convertedPools = await Promise.allSettled(
                    sortedV4Pools.map(async (p: LocalPoolDataSource) => {
                      const v4Pool = await convertLocalPoolToV4Pool(
                        p as LocalPoolDataSource & {
                          protocolVersion: 'V4'
                          poolId: string
                          chain: Chain
                        },
                      )
                      if (!v4Pool) {
                        getLogger().warn('topV4Pools: Failed to convert pool to V4Pool format', {
                          ...requestContext,
                          poolId: p.id,
                          protocolVersion: p.protocolVersion,
                        })
                        return null
                      }
                      return { pool: v4Pool }
                    }),
                  )
                  pools = convertedPools
                    .filter(
                      (
                        result,
                      ): result is PromiseFulfilledResult<{
                        pool: ResolversParentTypes['V4Pool']
                      }> => result.status === 'fulfilled' && result.value !== null,
                    )
                    .map((result) => result.value)
                    .filter((p): p is { pool: ResolversParentTypes['V4Pool'] } => p !== null)
                } else {
                  // Log detailed information about why no V4 pools were found
                  const protocolVersions = localPools
                    .map((p: LocalPoolDataSource) => String(p.protocolVersion))
                    .filter(Boolean)
                  const uniqueVersions = [...new Set(protocolVersions)]

                  getLogger().info('topV4Pools: No local V4 pools found, returning empty array', {
                    ...requestContext,
                    totalLocalPools: localPools.length,
                    validatedChain,
                    allLocalPoolsCount: allLocalPools.length,
                    localPoolsForChainCount: localPools.length,
                    uniqueProtocolVersions: uniqueVersions,
                    samplePool: localPools[0]
                      ? {
                          chain: localPools[0].chain,
                          chainId: localPools[0].chainId,
                          protocolVersion: localPools[0].protocolVersion,
                        }
                      : null,
                    firstFewPools: localPools.slice(0, 3).map((p: LocalPoolDataSource) => ({
                      chain: p.chain,
                      chainId: p.chainId,
                      protocolVersion: p.protocolVersion,
                    })),
                    note: 'Using local data source only, no subgraph fallback',
                  })
                }
              }
            } catch (error) {
              getLogger().debug('topV4Pools: Error loading local data, returning empty array', {
                ...requestContext,
                error: error instanceof Error ? error.message : String(error),
                note: 'Using local data source only, no subgraph fallback',
              })
            }

            // Use local data only - no subgraph fallback
            // If local data is available (even if less than requested), return it
            // If no local data, return empty array
            if (pools.length === 0) {
              // Log when no data found - this is important for debugging
              getLogger().debug('topV4Pools: No local data available, returning empty array', {
                ...requestContext,
                cacheKey,
                validatedFirst,
                note: 'Using local data source only, no subgraph fallback',
              })
            } else {
              // Log when using local data (even if less than requested)
              getLogger().debug('topV4Pools: Using local data', {
                ...requestContext,
                localPoolCount: pools.length,
                requestedCount: validatedFirst,
                note:
                  pools.length < validatedFirst
                    ? 'Returning available local data (less than requested)'
                    : 'Returning full local data',
              })
            }

            // Track original count for logging
            const originalPoolsCount = pools.length

            // ✅ 列表只包含经 convertLocalPoolToV4Pool/cleanPoolData 合规的项，保证每条符合 schema V4Pool（含 poolId）
            const extractedPoolsResults = await Promise.allSettled(
              pools.map(async (p) => {
                if ('pool' in p && p.pool) {
                  const pool = p.pool
                  if (
                    'protocolVersion' in pool &&
                    'chainId' in pool &&
                    pool.protocolVersion === 'V4'
                  ) {
                    // Type assertion: We've already checked that this is a V4 pool
                    return await convertLocalPoolToV4Pool(
                      pool as LocalPoolDataSource & {
                        protocolVersion: 'V4'
                        poolId: string
                        chain: Chain
                      },
                    )
                  }
                  // Otherwise, assume it's already a V4Pool
                  return pool as ResolversParentTypes['V4Pool']
                }
                // If it's already a V4Pool (no wrapper)
                if (typeof p === 'object' && p !== null && 'poolId' in p) {
                  return p as ResolversParentTypes['V4Pool']
                }
                return null
              }),
            )
            const extractedPools = extractedPoolsResults
              .filter(
                (result): result is PromiseFulfilledResult<ResolversParentTypes['V4Pool']> =>
                  result.status === 'fulfilled' && result.value !== null,
              )
              .map((result) => result.value)
              .filter((p): p is ResolversParentTypes['V4Pool'] => {
                // Ensure pool is a valid V4Pool matching GraphQL schema
                return (
                  p !== null &&
                  p !== undefined &&
                  typeof p === 'object' &&
                  'poolId' in p &&
                  typeof (p as ResolversParentTypes['V4Pool']).poolId === 'string'
                )
              })

            // Filter by token if provided
            if (tokenFilter) {
              const tokenFilterLower = tokenFilter.toLowerCase()
              const filteredPools = extractedPools.filter((pool) => {
                // Extract token IDs from V4Pool object (matching GraphQL schema)
                const token0Id =
                  (pool.token0 as { id?: string } | undefined)?.id?.toLowerCase() || ''
                const token1Id =
                  (pool.token1 as { id?: string } | undefined)?.id?.toLowerCase() || ''
                return token0Id === tokenFilterLower || token1Id === tokenFilterLower
              })
              getLogger().debug('topV4Pools filtered by token', {
                ...requestContext,
                tokenFilter,
                beforeFilter: extractedPools.length,
                afterFilter: filteredPools.length,
              })
              // Update extractedPools with filtered results
              extractedPools.length = 0
              extractedPools.push(...filteredPools)
            }

            // Apply cursor filter and limit
            let v4Pools: Array<ResolversParentTypes['V4Pool']>
            if (validatedTvlCursor) {
              v4Pools = extractedPools
                .filter((pool) => {
                  const tvlUSD = getPoolTvlUsd(pool) || 0
                  return tvlUSD < validatedTvlCursor!
                })
                .slice(0, validatedFirst)
            } else {
              v4Pools = extractedPools.slice(0, validatedFirst)
            }

            const poolsData = v4Pools.map((pool) => ({
              pool,
              chain: validatedChain,
            }))

            // Only cache non-empty results to avoid caching empty arrays
            // Empty arrays indicate no data available, which may change when local data is updated
            if (poolsData.length > 0) {
              context.cacheDataSource.setCached(
                cacheKey,
                poolsData,
                context.cacheDataSource.CACHE_TTL.POOL_LIST,
              )
            } else {
              getLogger().debug(
                'topV4Pools: Not caching empty result, will re-query on next request',
                {
                  ...requestContext,
                  cacheKey,
                },
              )
            }

            // Prefetch token data in background
            prefetchTokensFromPools(
              v4Pools.map((pool) => ({
                token0: pool.token0?.id ? { id: pool.token0.id } : undefined,
                token1: pool.token1?.id ? { id: pool.token1.id } : undefined,
                chain: pool.chain,
              })),
              {
                prefetchProject: true,
                prefetchMarket: true,
                parallel: true,
              },
            ).catch((error) => {
              getLogger().debug('topV4Pools prefetch failed (non-critical)', {
                ...requestContext,
                error,
              })
            })

            getLogger().debug('topV4Pools query completed', {
              ...requestContext,
              requestedCount: validatedFirst,
              resultCount: poolsData.length,
              fetchedCount: originalPoolsCount,
            })

            // Return V4Pool objects directly (already converted)
            return v4Pools
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('topV4Pools', error, requestContext)
              return []
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('topV4Pools', error, requestContext)
        return []
      })
    },

    /**
     * Get V4 pools for a token pair
     *
     * Finds all V4 pools containing the specified token pair (token0 and token1).
     * Supports finding pools regardless of token order (token0/token1 or token1/token0).
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localPools.json) - filters pools by token pair
     * 3. Subgraph query - fallback if local data returns no pools
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.POOL_LIST)
     * - Cache key includes chain, token0, and token1 addresses
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.token0 - First token address
     * @param args.token1 - Second token address
     * @param context - Apollo Server context
     * @returns Array of PoolDataArray objects containing matching pools
     *
     * @example
     * ```graphql
     * query {
     *   v4PoolsForTokenPair(
     *     chain: ETHEREUM
     *     token0: "0x..."
     *     token1: "0x..."
     *   ) {
     *     pool { id }
     *   }
     * }
     * ```
     */
    v4PoolsForTokenPair: async (
      _: ResolversParentTypes['Query'],
      args: QueryV4PoolsForTokenPairArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['V4Pool']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        PoolDataArray | Array<ResolversParentTypes['V4Pool']>
      >(info, context.cacheDataSource, _)
      if (cached != null && Array.isArray(cached)) {
        if (
          cached.length > 0 &&
          typeof cached[0] === 'object' &&
          cached[0] !== null &&
          'pool' in cached[0]
        ) {
          return (cached as PoolDataArray)
            .map((p) => p.pool)
            .filter((p): p is ResolversParentTypes['V4Pool'] => p != null)
        }
        return cached as Array<ResolversParentTypes['V4Pool']>
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'v4PoolsForTokenPair') ?? {}
      const params: QueryV4PoolsForTokenPairArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        token0: (argsFromInfo.token0 as string) ?? args.token0,
        token1: (argsFromInfo.token1 as string) ?? args.token1,
      }
      const { chain, token0, token1 } = params
      const requestContext = createErrorContext(
        'v4PoolsForTokenPair',
        { chain, token0, token1 },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'v4PoolsForTokenPair',
        async () => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(
              chain,
              'v4PoolsForTokenPair',
            )
            AddressValidator.validateTokenPair(token0, token1)

            // Solana doesn't use Uniswap pools
            const solanaResult = handleSolanaChain<Array<ResolversParentTypes['V4Pool']>>(
              validatedChain,
              'v4PoolsForTokenPair',
              'array',
              context.cacheDataSource.CacheKeys.query({
                field: 'v4PoolsForTokenPair',
                chain: validatedChain,
                token0: token0.toLowerCase(),
                token1: token1.toLowerCase(),
              }),
              context.cacheDataSource.CACHE_TTL.POOL_LIST,
            )
            if (solanaResult !== null) {
              return solanaResult
            }

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'v4PoolsForTokenPair',
              chain: validatedChain,
              token0: token0.toLowerCase(),
              token1: token1.toLowerCase(),
            })

            // Check cache first
            const cached = context.cacheDataSource.getCached<PoolDataArray | null>(cacheKey)
            if (cached) {
              getLogger().debug('v4PoolsForTokenPair cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.length,
              })
              prefetchTokensFromPools(
                cached
                  .map((item) => (item.pool || item) as LocalPoolDataSource)
                  .filter((p): p is LocalPoolDataSource => p !== undefined),
                {
                  prefetchProject: true,
                  prefetchMarket: true,
                  parallel: true,
                },
              ).catch((error) => {
                getLogger().debug('v4PoolsForTokenPair prefetch failed (non-critical)', {
                  ...requestContext,
                  error,
                })
              })

              // Extract pool objects from cached array
              return extractV4PoolsFromArray(cached, validatedChain)
            }

            // 优先级 1: 从本地数据源获取（最快，最可靠）
            getLogger().debug(
              'v4PoolsForTokenPair cache MISS, trying local data source first (priority 1)',
              {
                ...requestContext,
                cacheKey,
              },
            )

            let poolsData: PoolDataArray = []
            try {
              const { getLocalPoolsForTokenPair } = await import('../services/localDataService.js')
              const localPools = getLocalPoolsForTokenPair(
                getChainId(validatedChain),
                (token0 || '').toLowerCase() as string,
                (token1 || '').toLowerCase() as string,
              )

              if (localPools.length > 0) {
                // 过滤出 V4 池子
                const v4LocalPools = localPools.filter((pool: LocalPoolDataSource) => {
                  const version = pool.protocolVersion
                  return version && (version.toUpperCase() === 'V4' || version.includes('V4'))
                })

                if (v4LocalPools.length > 0) {
                  // Clean and validate pool data
                  const cleanedPools = cleanArray(v4LocalPools, (pool) =>
                    cleanPoolData(pool as PoolDataInput, validatedChain),
                  ).filter(Boolean)

                  poolsData = cleanedPools.map((pool) => ({
                    pool,
                    chain: validatedChain,
                  }))

                  getLogger().info(
                    'v4PoolsForTokenPair: Found pools in local data source (priority 1)',
                    {
                      ...requestContext,
                      cacheKey,
                      localPoolsCount: v4LocalPools.length,
                      cleanedPoolsCount: poolsData.length,
                    },
                  )

                  // Cache the result
                  context.cacheDataSource.setCached(
                    cacheKey,
                    poolsData,
                    context.cacheDataSource.CACHE_TTL.POOL_LIST,
                  )

                  // Prefetch token data in background
                  prefetchTokensFromPools(
                    poolsData
                      .map((p) => p.pool)
                      .filter((p): p is NonNullable<typeof p> => p != null),
                    {
                      prefetchProject: true,
                      prefetchMarket: true,
                      parallel: true,
                    },
                  ).catch((error) => {
                    getLogger().debug('v4PoolsForTokenPair prefetch failed (non-critical)', {
                      ...requestContext,
                      error,
                    })
                  })

                  // ✅ Extract pool objects from poolsData array using extractV4PoolsFromArray
                  // This ensures proper extraction from parent objects matching GraphQL schema
                  return extractV4PoolsFromArray(poolsData, validatedChain)
                }
              }
            } catch (error) {
              getLogger().debug(
                'v4PoolsForTokenPair: Local data source failed or returned no pools, trying subgraph (priority 2)',
                {
                  ...requestContext,
                  cacheKey,
                  error: error instanceof Error ? error.message : String(error),
                },
              )
            }

            // 优先级 2: 如果本地数据源返回空结果，尝试从子图获取（回退）
            if (poolsData.length === 0) {
              getLogger().debug(
                'v4PoolsForTokenPair: Local data source returned no pools, trying subgraph as fallback (priority 2)',
                {
                  ...requestContext,
                  cacheKey,
                },
              )

              try {
                // Use chain-specific client for V4
                const chainClient = createChainApolloClient(
                  validatedChain,
                  ProtocolVersionEnum.V4,
                  getChainApolloClientOptionsFromContext(context),
                )

                const result = await chainClient.query({
                  query: GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
                  variables: {
                    token0: token0.toLowerCase(),
                    token1: token1.toLowerCase(),
                  },
                  fetchPolicy: 'network-only',
                })

                const pools = result.data?.pools || []

                // Clean and validate pool data
                const cleanedPools = cleanArray(pools, (pool) =>
                  cleanPoolData(pool as PoolDataInput, validatedChain),
                ).filter(Boolean)

                poolsData = cleanedPools.map((pool) => ({
                  pool,
                  chain: validatedChain,
                }))

                // Cache the result
                context.cacheDataSource.setCached(
                  cacheKey,
                  poolsData,
                  context.cacheDataSource.CACHE_TTL.POOL_LIST,
                )

                // Prefetch token data in background
                prefetchTokensFromPools(
                  poolsData.map((p) => p.pool).filter((p): p is NonNullable<typeof p> => p != null),
                  {
                    prefetchProject: true,
                    prefetchMarket: true,
                    parallel: true,
                  },
                ).catch((error) => {
                  getLogger().debug('v4PoolsForTokenPair prefetch failed (non-critical)', {
                    ...requestContext,
                    error,
                  })
                })
              } catch (subgraphError) {
                getLogger().error('v4PoolsForTokenPair: Failed to fetch pools from subgraph', {
                  ...requestContext,
                  cacheKey,
                  error:
                    subgraphError instanceof Error ? subgraphError.message : String(subgraphError),
                })
                // Return empty array if subgraph also fails
                return []
              }
            }

            getLogger().debug('v4PoolsForTokenPair query completed', {
              ...requestContext,
              resultCount: poolsData.length,
              source:
                poolsData.length > 0
                  ? (poolsData[0] as { _source?: string })?._source || 'unknown'
                  : 'none',
            })

            // Extract pool objects from poolsData array
            return extractV4PoolsFromArray(poolsData, validatedChain)
          } catch (error) {
            if (error instanceof AddressValidator.ValidationError) {
              logErrorWithContext('v4PoolsForTokenPair', error, requestContext)
              return []
            }
            throw error
          }
        },
        requestContext,
      ).catch((error) => {
        logErrorWithContext('v4PoolsForTokenPair', error, requestContext)
        return []
      })
    },

    /**
     * Get V4 transactions
     *
     * Fetches V4 pool transactions (swaps, modify liquidity) with rate limiting and error handling.
     * V4 uses "modify liquidity" transactions instead of separate mints/burns.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source - fallback if subgraph fails
     * 3. Subgraph queries - fetches swaps and modify liquidity transactions
     *
     * ## Rate Limiting
     * - Rate limit key: `{chain}:v4Transactions`
     * - Prevents subgraph overload
     * - Returns empty array if rate limit exceeded (graceful degradation)
     *
     * ## Transaction Types
     * - Swaps (SWAP): Token swaps within V4 pools
     * - Modify Liquidity (ADD/REMOVE): Adding or removing liquidity from V4 pools
     *
     * ## Caching
     * - Uses tiered caching with 'transactionData' tier
     * - Cache key includes chain, first, and timestampCursor
     *
     * ## Error Handling
     * - Network errors: Retry with exponential backoff (max 2 retries)
     * - Rate limit exceeded: Returns empty array with warning log
     * - Subgraph failures: Falls back to local data source
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.first - Maximum number of transactions to return (max 1000)
     * @param args.timestampCursor - Optional timestamp cursor for pagination
     * @param context - Apollo Server context with requestId
     * @param info - GraphQL resolve info (optional)
     * @returns Array of PoolTransaction objects, sorted by timestamp descending
     *
     * @example
     * ```graphql
     * query {
     *   v4Transactions(chain: ETHEREUM, first: 50, timestampCursor: 1234567890) {
     *     id
     *     type
     *     hash
     *     timestamp
     *   }
     * }
     * ```
     */
    v4Transactions: async (
      _: ResolversParentTypes['Query'],
      args: QueryV4TransactionsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['PoolTransaction']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['PoolTransaction']>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'v4Transactions') ?? {}
      const params = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        first: (argsFromInfo.first as number) ?? args.first,
        timestampCursor:
          (argsFromInfo.timestampCursor as number | undefined) ?? args.timestampCursor,
        orderBy:
          (argsFromInfo.orderBy as string | undefined) ?? (args as { orderBy?: string }).orderBy,
        asc: (argsFromInfo.asc as boolean | undefined) ?? (args as { asc?: boolean }).asc,
      }
      const { chain, first, timestampCursor, orderBy, asc } = params
      const requestContext = createErrorContext(
        'v4Transactions',
        { chain, first, timestampCursor },
        context.requestId || `req_${getCurrentTimestamp()}`,
      )
      return measurePerformance(
        'v4Transactions',
        async () => {
          try {
            // Validate inputs
            const validatedChain = AddressValidator.validateChainWithWarning(
              chain,
              'v4Transactions',
            )
            const validatedFirst = AddressValidator.validatePagination(first, 1000, 'first')
            const validatedTimestampCursor =
              timestampCursor !== undefined
                ? AddressValidator.validateTimestamp(timestampCursor, 'timestampCursor')
                : undefined

            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(validatedChain)) {
              getLogger().debug('v4Transactions: Solana chain has no Uniswap pools', requestContext)
              // ✅ 缓存 Solana 的空结果（使用已验证的参数）
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'v4Transactions',
                chain: validatedChain,
                first: validatedFirst,
                timestampCursor: validatedTimestampCursor,
                orderBy,
                asc,
              } as Parameters<typeof context.cacheDataSource.CacheKeys.query>[0])
              setCachedWithTier(cacheKey, [], 'transactionData')
              return []
            }

            // Rate limiting: Check rate limit before processing
            const rateLimitKey = `${validatedChain}:v4Transactions`
            const rateLimitResult = checkRateLimit(rateLimitKey, 'transactions')
            if (!rateLimitResult.allowed) {
              const structuredError = createStructuredError(
                new Error(
                  `Rate limit exceeded. Retry after ${rateLimitResult.retryAfter} seconds.`,
                ),
                {
                  ...requestContext,
                  requestId: context.requestId || `req_${getCurrentTimestamp()}`,
                  rateLimitRemaining: rateLimitResult.remaining,
                  operation: 'v4Transactions',
                },
              )
              getLogger().warn('v4Transactions rate limit exceeded', structuredError)
              // Return empty array with graceful degradation instead of throwing
              return []
            }

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'v4Transactions',
              chain: validatedChain,
              first: validatedFirst,
              timestampCursor: validatedTimestampCursor,
              orderBy,
              asc,
            } as Parameters<typeof context.cacheDataSource.CacheKeys.query>[0])

            // Try tiered cache first
            const cachedResult = getCachedWithTier<PoolTransaction[]>(cacheKey, 'transactionData')
            if (cachedResult) {
              // Lightweight validation: only check critical fields (token0, token1) for performance
              // Full re-cleaning is expensive for large datasets, so we only validate essential fields
              const validatedCached = cachedResult.data.filter((tx) => validateTransactionCache(tx))

              if (validatedCached.length > 0) {
                // If some transactions were invalid, log but don't fail the entire cache
                if (validatedCached.length < cachedResult.data.length) {
                  getLogger().debug('v4Transactions cache: filtered invalid transactions', {
                    ...requestContext,
                    cacheKey,
                    originalCount: cachedResult.data.length,
                    validCount: validatedCached.length,
                    filteredCount: cachedResult.data.length - validatedCached.length,
                    tier: cachedResult.tier,
                  })
                }
                getLogger().debug('v4Transactions cache HIT', {
                  ...requestContext,
                  cacheKey,
                  count: validatedCached.length,
                  tier: cachedResult.tier,
                })
                // Prefetch fresh data in background if using stale cache
                if (cachedResult.tier === 'stale') {
                  prefetchRelated(
                    cacheKey,
                    async () => {
                      return await fetchV4Transactions(
                        validatedChain,
                        validatedFirst,
                        validatedTimestampCursor,
                        getChainApolloClientOptionsFromContext(context),
                      )
                    },
                    'transactionData',
                    { priority: 'low' },
                  ).catch(() => {
                    // Ignore prefetch errors
                  })
                }
                return validatedCached
              } else {
                // All cached data was invalid, clear cache and continue with fresh fetch
                getLogger().debug(
                  'v4Transactions cached data invalid, clearing cache and fetching fresh',
                  {
                    ...requestContext,
                    cacheKey,
                    originalCount: cachedResult.data.length,
                  },
                )
              }
            }

            getLogger().debug('v4Transactions cache MISS, trying local data source first', {
              ...requestContext,
              cacheKey,
              validatedFirst,
            })

            // Try to get transactions from local data source first
            const { getLocalTransactionsByChainAndVersion } = await import(
              '../services/localDataService.js'
            )
            const localTransactions = getLocalTransactionsByChainAndVersion(validatedChain, 'V4')

            if (localTransactions.length > 0) {
              getLogger().debug('v4Transactions found in local data source', {
                ...requestContext,
                localCount: localTransactions.length,
              })

              // Filter and sort local transactions
              let filteredTransactions = localTransactions

              // Filter by timestamp cursor if provided
              if (validatedTimestampCursor !== undefined) {
                filteredTransactions = filteredTransactions.filter((tx) => {
                  const txTimestamp =
                    tx.timestamp || (tx as { blockTimestamp?: number }).blockTimestamp || 0
                  return txTimestamp <= validatedTimestampCursor
                })
              }

              // Sort by orderBy (default TIMESTAMP desc)
              const sortedTransactions = sortPoolTransactionsByField(
                filteredTransactions,
                orderBy ?? 'TIMESTAMP',
                asc ?? false,
              )

              // Limit to requested count
              const limitedTransactions = sortedTransactions.slice(0, validatedFirst)

              if (limitedTransactions.length > 0) {
                // Clean and transform transaction data
                const cleanedTransactions = cleanArray(limitedTransactions, (tx) =>
                  cleanTransactionData(tx as TransactionDataInput, validatedChain),
                )

                // Cache the result
                setCachedWithTier(cacheKey, cleanedTransactions, 'transactionData')

                getLogger().debug('v4Transactions query completed from local data', {
                  ...requestContext,
                  requestedCount: validatedFirst,
                  resultCount: cleanedTransactions.length,
                })

                return cleanedTransactions
              }
            }

            getLogger().debug('v4Transactions not found in local data, fetching from subgraph', {
              ...requestContext,
              cacheKey,
              validatedFirst,
            })

            // Use graceful degradation: try primary source with fallback
            const transactions = await withGracefulDegradation(
              // Primary: Fetch from subgraph with retry
              async () => {
                return await retryWithBackoff(
                  async () => {
                    return await fetchV4Transactions(
                      validatedChain,
                      validatedFirst,
                      validatedTimestampCursor,
                      getChainApolloClientOptionsFromContext(context),
                    )
                  },
                  {
                    maxRetries: 2,
                    initialDelay: 1000,
                    context: {
                      ...requestContext,
                      requestId: context.requestId || `req_${getCurrentTimestamp()}`,
                      operation: 'v4Transactions',
                    },
                  },
                )
              },
              // Fallback: Try local data again (in case subgraph fails)
              async () => {
                getLogger().debug(
                  'v4Transactions: Subgraph failed, trying local data as final fallback',
                  {
                    ...requestContext,
                    note: 'Subgraph network error occurred, attempting to use local data source',
                  },
                )

                // Try local data again as final fallback
                const {
                  getLocalTransactionsByChainAndVersion: getLocalTransactionsFallback,
                  isLocalDataAvailable,
                } = await import('../services/localDataService.js')

                // Check if local data file exists
                const localDataAvailable = isLocalDataAvailable()
                if (!localDataAvailable) {
                  getLogger().debug(
                    'v4Transactions: Local transactions file (localTransactions.json) not found',
                    {
                      ...requestContext,
                      note: 'Consider running generateHistoricalTVLData script to populate local data',
                      filePath: 'backend/src/web/localTransactions.json',
                    },
                  )
                }

                const fallbackLocalTransactions = getLocalTransactionsFallback(validatedChain, 'V4')

                getLogger().debug('v4Transactions: Fallback local data check result', {
                  ...requestContext,
                  localDataAvailable,
                  fallbackLocalTransactionsCount: fallbackLocalTransactions.length,
                  note:
                    fallbackLocalTransactions.length === 0
                      ? 'No V4 transactions found in local data for this chain. Check that localTransactions.json contains transactions with chain matching the requested chain and protocolVersion="V4".'
                      : 'Found local transactions as fallback',
                })

                if (fallbackLocalTransactions.length > 0) {
                  // Filter and sort local transactions
                  let filteredTransactions = fallbackLocalTransactions

                  // Filter by timestamp cursor if provided
                  if (validatedTimestampCursor !== undefined) {
                    filteredTransactions = filteredTransactions.filter((tx) => {
                      const txTimestamp =
                        tx.timestamp || (tx as { blockTimestamp?: number }).blockTimestamp || 0
                      return txTimestamp <= validatedTimestampCursor
                    })
                  }

                  // Sort by orderBy (default TIMESTAMP desc)
                  const sortedTransactions = sortPoolTransactionsByField(
                    filteredTransactions,
                    orderBy ?? 'TIMESTAMP',
                    asc ?? false,
                  )

                  // Limit to requested count
                  const limitedTransactions = sortedTransactions.slice(0, validatedFirst)

                  if (limitedTransactions.length > 0) {
                    // Clean and transform transaction data
                    const cleanedTransactions = cleanArray(limitedTransactions, (tx) =>
                      cleanTransactionData(tx as TransactionDataInput, validatedChain),
                    )

                    // Cache the result
                    setCachedWithTier(cacheKey, cleanedTransactions, 'transactionData')

                    getLogger().debug('v4Transactions query completed from local data (fallback)', {
                      ...requestContext,
                      requestedCount: validatedFirst,
                      resultCount: cleanedTransactions.length,
                      source: 'local (fallback after subgraph failure)',
                    })

                    return cleanedTransactions
                  }
                }

                // If local data also fails, return empty array
                getLogger().warn(
                  'v4Transactions: Both subgraph and local data failed, returning empty array',
                  {
                    ...requestContext,
                    note: 'No transactions available from either subgraph or local data source',
                  },
                )
                return []
              },
              {
                ...requestContext,
                requestId: context.requestId || `req_${getCurrentTimestamp()}`,
                operation: 'v4Transactions',
              },
            )

            // Sort by orderBy (default TIMESTAMP desc) before caching and returning
            const sortedTransactions = sortPoolTransactionsByField(
              transactions,
              orderBy ?? 'TIMESTAMP',
              asc ?? false,
            )

            // Cache the result with tiered caching
            setCachedWithTier(cacheKey, sortedTransactions, 'transactionData')

            getLogger().debug('v4Transactions query completed', {
              ...requestContext,
              requestedCount: validatedFirst,
              resultCount: sortedTransactions.length,
              rateLimitRemaining: rateLimitResult.remaining,
            })

            return sortedTransactions
          } catch (error) {
            // Enhanced error handling with structured errors
            return handleErrorWithFallback(
              error,
              {
                ...requestContext,
                requestId: context.requestId || `req_${getCurrentTimestamp()}`,
                operation: 'v4Transactions',
              },
              [],
              { logLevel: 'error' },
            )
          }
        },
        requestContext,
      ).catch((error) => {
        return handleErrorWithFallback(
          error,
          {
            ...requestContext,
            requestId: context.requestId || `req_${getCurrentTimestamp()}`,
            operation: 'v4Transactions',
          },
          [],
          {
            logLevel: 'error',
          },
        )
      })
    },

    /**
     * Check if V3 subgraph is stale
     *
     * 优先：子图落后链上块数超过 N 才算 stale（blockService 取链上最新块与子图 _meta.block.number 比较）。
     * 回退：无法取链上块时，用子图块时间戳超过 5 分钟视为 stale。
     *
     * ## Staleness Criteria
     * - Primary: subgraph is stale if (chain block number - subgraph block number) > SUBGRAPH_STALE_BLOCK_LAG (50)
     * - Fallback: if chain block unavailable (RPC), subgraph is stale if last block timestamp is >5 minutes old
     * - If subgraph block info is unavailable, subgraph is considered stale
     *
     * ## Caching
     * - Cache TTL: 2 minutes (context.cacheDataSource.CACHE_TTL.SUBGRAPH_META)
     * - Frontend polls every 30 seconds, so 2-minute cache reduces subgraph queries
     * - Error results cached for 30 seconds (context.cacheDataSource.CACHE_TTL.ERROR)
     *
     * ## Chains without V3 subgraph (Solana, UNKNOWN_CHAIN)
     * Returns **null** — not applicable. Do not use `true` here (clients treat true as “subgraph stale”).
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to check
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns true = stale, false = fresh, null = not applicable for this chain
     *
     * @example
     * ```graphql
     * query {
     *   isV3SubgraphStale(chain: ETHEREUM)
     * }
     * ```
     */
    isV3SubgraphStale: async (
      _: ResolversParentTypes['Query'],
      args: QueryIsV3SubgraphStaleArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<boolean | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const argsFromInfo = extractFieldArguments(info, 'isV3SubgraphStale') ?? {}
      const params: QueryIsV3SubgraphStaleArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
      }
      const { chain } = params

      if (!AddressValidator.isChainApplicableForV3SubgraphStaleness(chain)) {
        getLogger().debug(
          'isV3SubgraphStale: chain has no Uniswap V3 subgraph semantics (returning null)',
          {
            chain,
            requestId: context.requestId,
          },
        )
        return null
      }

      const cached = getCachedForResolvedField<boolean | null>(info, context.cacheDataSource, _)
      if (cached !== null && cached !== undefined) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return true
      }
      const requestContext = createErrorContext(
        'isV3SubgraphStale',
        { chain },
        context.requestId || `req_${getCurrentTimestamp()}`,
      )

      return measurePerformance(
        'isV3SubgraphStale',
        async () => {
          // ✅ 生成缓存键（在 try 块外，确保 catch 块可以访问）
          const cacheKey = context.cacheDataSource.CacheKeys.query({
            field: 'isV3SubgraphStale',
            chain,
          })

          try {
            // ✅ 添加缓存检查 (Layer2 - 内存缓存，短期缓存)
            // 前端每30秒轮询一次，使用短期缓存（2分钟）减少 subgraph 查询
            const cached = context.cacheDataSource.getCached<boolean>(cacheKey)
            if (cached !== null && cached !== undefined) {
              getLogger().debug('isV3SubgraphStale cache HIT', {
                ...requestContext,
                chain,
                isStale: cached,
              })
              return cached
            }

            getLogger().debug('isV3SubgraphStale cache MISS, checking subgraph', {
              ...requestContext,
              chain,
            })

            // Get chain-specific Apollo Client using unified function
            const chainClient = createChainApolloClient(
              chain,
              ProtocolVersionEnum.V3,
              getChainApolloClientOptionsFromContext(context),
            )

            // Query the most recent block number from subgraph
            const result = await chainClient.query({
              query: GET_SUBGRAPH_META_QUERY,
              fetchPolicy: 'network-only',
            })

            const block = result.data?._meta?.block
            let isStale: boolean
            if (!block) {
              getLogger().warn(
                `Subgraph staleness check failed for chain ${chain}: no block info`,
                { ...requestContext, chain },
              )
              isStale = true // Consider stale if we can't get block info
            } else {
              const subgraphBlockNumber = parseInt(block.number?.toString() || '0', 10)
              const blockTimestamp = parseInt(block.timestamp?.toString() || '0', 10)
              const now = getCurrentUnixTimestamp()
              const ageInSeconds = now - blockTimestamp

              // 优先：子图落后链上块数超过 N 才算 stale（blockService 取链上最新块）
              const chainBlockNumber = await getCurrentBlockNumber(chain)
              /** 子图落后链上超过 N 块视为过期；无法取链上块时回退到时间戳判断 */
              const SUBGRAPH_STALE_BLOCK_LAG = 50
              if (chainBlockNumber != null && Number.isFinite(chainBlockNumber)) {
                const blockLag = chainBlockNumber - subgraphBlockNumber
                isStale = blockLag > SUBGRAPH_STALE_BLOCK_LAG
                if (isStale) {
                  getLogger().warn(
                    `Subgraph for chain ${chain} is stale: chain block ${chainBlockNumber}, subgraph block ${subgraphBlockNumber}, lag ${blockLag}`,
                    { ...requestContext, chain },
                  )
                }
              } else {
                // 回退：无法取链上块时，用子图块时间戳超过 5 分钟视为 stale
                isStale = ageInSeconds > 300
                if (isStale) {
                  getLogger().warn(
                    `Subgraph for chain ${chain} is stale: last block is ${ageInSeconds}s old (timestamp fallback)`,
                    { ...requestContext, chain },
                  )
                }
              }
            }

            // ✅ 缓存结果 (Layer2 - 内存缓存，短期缓存 2 分钟)
            // 前端每30秒轮询，使用2分钟缓存可以减少 subgraph 查询频率
            context.cacheDataSource.setCached(
              cacheKey,
              isStale,
              context.cacheDataSource.CACHE_TTL.SUBGRAPH_META,
            ) // 2 分钟缓存

            return isStale
          } catch (error) {
            getLogger().error(`Error checking subgraph staleness for chain ${chain}:`, error, {
              ...requestContext,
              chain,
            })
            // ✅ 缓存错误结果（短期缓存 30 秒，避免频繁错误查询）
            context.cacheDataSource.setCached(
              cacheKey,
              true,
              context.cacheDataSource.CACHE_TTL.ERROR,
            ) // 30 秒缓存错误结果
            return true // Assume stale on error
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('isV3SubgraphStale', error, requestContext)
        return true // Assume stale on error
      })
    },
    /**
     * Get portfolios for owner addresses
     *
     * Fetches portfolio data for one or more owner addresses across multiple chains.
     * Creates empty portfolio objects if no local data found, allowing PortfolioResolver
     * to fetch on-chain balances as fallback.
     *
     * ## Data Source Priority
     * 1. Local data source (localPortfolios.json) - pre-loaded portfolio data
     * 2. Empty portfolio creation - creates portfolio objects for on-chain fallback
     *
     * ## Portfolio Creation
     * If no local portfolios found, creates empty portfolio objects for each owner address
     * and chain combination. This allows PortfolioResolver.tokenBalances to fetch
     * on-chain balances as fallback.
     *
     * ## Caching
     * - Cache key includes ownerAddresses, chains, lookupTokens, fungibleIds, valueModifiers
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.PORTFOLIOS)
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.ownerAddresses - Array of owner addresses to query
     * @param args.chains - Array of chains to query (defaults to Ethereum if not provided)
     * @param args.lookupTokens - Optional array of tokens to include in lookup
     * @param args.fungibleIds - Optional array of fungible token IDs
     * @param args.valueModifiers - Optional array of value modifiers
     * @param context - Apollo Server context
     * @returns Array of Portfolio objects
     *
     * @example
     * ```graphql
     * query {
     *   portfolios(
     *     ownerAddresses: ["0x..."]
     *     chains: [ETHEREUM, POLYGON]
     *   ) {
     *     id
     *     ownerAddress
     *     tokenBalances { ... }
     *   }
     * }
     * ```
     */
    portfolios: async (
      _: ResolversParentTypes['Query'],
      args: QueryPortfoliosArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['Portfolio'] | null>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['Portfolio'] | null>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'portfolios') ?? {}
      const params: QueryPortfoliosArgs = {
        ownerAddresses:
          (argsFromInfo.ownerAddresses as string[] | undefined) ?? args.ownerAddresses,
        chains: (argsFromInfo.chains as Chain[] | undefined) ?? args.chains,
        lookupTokens:
          (argsFromInfo.lookupTokens as ContractInput[] | undefined) ?? args.lookupTokens,
        fungibleIds: (argsFromInfo.fungibleIds as string[] | undefined) ?? args.fungibleIds,
        valueModifiers:
          (argsFromInfo.valueModifiers as QueryPortfoliosArgs['valueModifiers']) ??
          args.valueModifiers,
      }
      const { ownerAddresses, chains, lookupTokens, fungibleIds, valueModifiers } = params
      const requestContext = createErrorContext(
        'portfolios',
        {
          ownerAddressCount: ownerAddresses?.length || 0,
          chainsCount: chains?.length || 0,
          lookupTokensCount: lookupTokens?.length || 0,
          fungibleIdsCount: fungibleIds?.length || 0,
          valueModifiersCount: valueModifiers?.length || 0,
        },
        context.requestId || (`req_${getCurrentTimestamp()}` as string),
      )

      return measurePerformance(
        'portfolios',
        async () => {
          try {
            // 统一用 contractService 规范化 lookupTokens，得到校验后的 { chain, address }
            const validatedLookupTokens =
              lookupTokens && lookupTokens.length > 0
                ? lookupTokens.map((token) => {
                    const shape = normalizeFromContractInput(token)
                    return { chain: shape.chain, address: shape.address ?? '' }
                  })
                : undefined

            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'portfolios',
              ownerAddresses: ownerAddresses || [],
              chains: chains || [],
              lookupTokens: validatedLookupTokens,
              fungibleIds: fungibleIds || [],
              valueModifiers: valueModifiers || [],
            })

            // Import localDataService dynamically to avoid circular dependencies
            const { getLocalPortfoliosByOwnerAddresses } = await import(
              '../services/localDataService.js'
            )

            // Get portfolios from local data
            let portfolios = getLocalPortfoliosByOwnerAddresses(
              ownerAddresses,
              chains && chains.length > 0 ? chains : undefined,
            )

            // If no local portfolios found, create empty per-chain shells then aggregate to one
            // Portfolio per owner (Data API parity — web clients always read portfolios[0]).
            const chainsToUse = chains && chains.length > 0 ? chains : [ChainEnum.Ethereum]
            if (
              (!portfolios || portfolios.length === 0) &&
              ownerAddresses &&
              ownerAddresses.length > 0
            ) {
              portfolios = ownerAddresses.flatMap((ownerAddress) => {
                return chainsToUse.map((chain: Chain) => {
                  const chainId = getChainId(chain)
                  return {
                    id: `portfolio_${ownerAddress.toLowerCase()}_${chainId}`,
                    ownerAddress: ownerAddress.toLowerCase(),
                    chain,
                    chainId,
                    tokenBalances: [], // Empty — native + curated ERC-20 Multicall3 when flagged below
                    allowOnChainNativeBalanceFallback: true,
                    __typename: GraphQLTypename.Portfolio as 'Portfolio',
                  } as LocalPortfolioDataSource
                })
              })

              getLogger().debug(
                'portfolios: Created empty portfolio objects for on-chain fallback',
                {
                  ...requestContext,
                  ownerAddressCount: ownerAddresses.length,
                  chainCount: chainsToUse.length,
                  portfolioCount: portfolios.length,
                },
              )
            }

            const { aggregatePortfoliosByOwner } = await import(
              '../utils/aggregatePortfoliosByOwner.js'
            )
            portfolios = aggregatePortfoliosByOwner(portfolios ?? [], chainsToUse)

            // Transform portfolios to include portfolioData for nested resolvers
            const result = portfolios?.map((portfolio: LocalPortfolioDataSource) => ({
              id: portfolio.id || `portfolio_${portfolio.ownerAddress || ('unknown' as string)}`,
              ownerAddress: portfolio.ownerAddress || ('unknown' as string),
              chain: portfolio.chain || ('unknown' as Chain),
              chainId: portfolio.chainId || 0,
              portfolioData: portfolio as LocalPortfolioDataSource & {
                tokenBalances?: PortfolioTokenBalance[]
              }, // Attach portfolio data for nested resolvers
              __typename: GraphQLTypename.Portfolio as 'Portfolio',
            }))

            // ✅ 缓存结果 (Layer2 - 内存缓存，使用 PORTFOLIOS TTL)
            context.cacheDataSource.setCached(
              cacheKey,
              result,
              context.cacheDataSource.CACHE_TTL.PORTFOLIOS,
            )

            getLogger().debug('portfolios: Fetched from local data and cached', {
              ...requestContext,
              cacheKey,
              count: result?.length ?? 0,
              ttl: context.cacheDataSource.CACHE_TTL.PORTFOLIOS,
            })
            return result
          } catch (error) {
            logErrorWithContext('portfolios', error, requestContext)
            return []
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('portfolios', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp()}` as string),
          operation: 'portfolios' as const,
        })
        return []
      })
    },
    /**
     * Convert：行情层纯价格解析（Data API 语义）
     *
     * 分层：Routing = 执行层；Convert = 行情层。本 resolver 为「纯价格解析器」：
     * 在当前行情价格下 fromAmount 等值于多少 toCurrency。不考虑滑点、路径、流动性，不走 Router、不查池。
     *
     * 核心公式（加密货币↔加密货币）：toAmount = fromAmount × (fromDerivedETH / toDerivedETH)；
     * 实现见 convertDataApiService.convertUsingDerivedETHAndBundle，仅依赖 derivedETH 比例。
     * 无 bundle 或价格缺失时返回 value=0（官方行为），不回退为原金额。
     *
     * Schema: convert(fromAmount: CurrencyAmountInput!, toCurrency: Currency!): Amount
     * args.fromAmount / args.toCurrency 即请求中的操作参数；缓存键与 resolveFieldCache / CacheKeys.convert 一致，使用实际查询货币。
     *
     * @returns Amount { id, currency, value }；currency 即 toCurrency。
     */
    convert: async (
      _: ResolversParentTypes['Query'],
      args: QueryConvertArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['Amount'] | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['Amount'] | null>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      const argsFromInfo = extractFieldArguments(info, 'convert') ?? {}
      const params: QueryConvertArgs = {
        fromAmount: (argsFromInfo.fromAmount as QueryConvertArgs['fromAmount']) ?? args.fromAmount,
        toCurrency: (argsFromInfo.toCurrency as Currency) ?? args.toCurrency,
      }
      const { fromAmount, toCurrency } = params
      const requestContext = createErrorContext(
        'convert',
        { fromAmount, toCurrency },
        context.requestId || (`req_${getCurrentTimestamp()}` as string),
      )

      return measurePerformance(
        'convert',
        async () => {
          try {
            if (!fromAmount || typeof fromAmount.value !== 'number' || !fromAmount.currency) {
              getLogger().warn('convert: Invalid fromAmount input', {
                ...requestContext,
                fromAmount,
                toCurrency,
              })
              return null
            }
            if (isNaN(fromAmount.value) || !isFinite(fromAmount.value)) {
              getLogger().warn('convert: Invalid fromAmount.value (NaN/Infinity)', {
                ...requestContext,
                fromAmount,
                toCurrency,
              })
              return null
            }

            const fromWith = fromAmount as {
              currency: Currency
              value: number
              chain?: Chain
              address?: string | null
            }
            const createConvertAmount = (
              value: number,
              currency: Currency,
              fromCurrency: Currency,
              fromValue: number,
            ): ResolversParentTypes['Amount'] | null => {
              if (isNaN(value) || !isFinite(value)) {
                return null
              }
              return {
                id: `convert_${fromCurrency}_${currency}_${fromValue}`,
                value,
                currency: currency as Currency | undefined,
                __typename: GraphQLTypename.Amount,
              } as ResolversParentTypes['Amount']
            }

            const {
              getDerivedETH,
              getDefaultChainAndAddressForCurrency,
              convertUsingDerivedETHAndBundle,
            } = await import('../services/convertDataApiService.js')
            const { getChainAddressInfo, getWrappedNativeAddressByChain } = await import(
              '../../constants/chainAddresses.js'
            )

            const fromDef = getDefaultChainAndAddressForCurrency(fromWith.currency)
            const toDef = getDefaultChainAndAddressForCurrency(toCurrency)
            const fromChain = fromWith.chain ?? fromDef?.chain ?? null
            const fromAddress = fromWith.address ?? fromDef?.address ?? null
            const toChain = toDef?.chain ?? null
            const toAddress = toDef?.address ?? null

            if (fromChain == null || toChain == null) {
              const result = await convertUsingDerivedETHAndBundle({
                fromAmount: {
                  currency: fromWith.currency,
                  value: fromWith.value,
                  chain: fromWith.chain ?? undefined,
                  address: fromWith.address ?? undefined,
                },
                toCurrency,
              })
              if (result == null || !Number.isFinite(result.value)) {
                throw new Error('PRICE_NOT_AVAILABLE')
              }
              const out = createConvertAmount(
                result.value,
                result.currency,
                fromWith.currency,
                fromWith.value,
              )
              if (!out) {
                throw new Error('PRICE_NOT_AVAILABLE')
              }
              return out
            }

            if (fromWith.chain != null) {
              try {
                ;(fromWith as { chain: Chain }).chain = AddressValidator.validateChainWithWarning(
                  fromWith.chain,
                  'convert',
                ) as Chain
              } catch {
                getLogger().warn('convert: Invalid chain in fromAmount', {
                  ...requestContext,
                  chain: fromWith.chain,
                })
                return null
              }
            }
            const effectiveFromChain = (fromWith.chain ?? fromChain) as Chain

            const fromChainInfo = getChainAddressInfo(effectiveFromChain)
            const toChainInfo = getChainAddressInfo(toChain)
            const fromIsNative = fromAddress == null || fromAddress === ''
            const toIsNative = toAddress == null || toAddress === ''
            const fromAddrNorm = (
              fromIsNative
                ? fromChainInfo?.wrappedAddress ??
                  getWrappedNativeAddressByChain(effectiveFromChain)
                : fromAddress ?? ''
            ).toLowerCase()
            const toAddrNorm = (
              toIsNative
                ? toChainInfo?.wrappedAddress ?? getWrappedNativeAddressByChain(toChain)
                : toAddress ?? ''
            ).toLowerCase()
            const fromChainId = getChainId(effectiveFromChain)
            const toChainId = getChainId(toChain)
            // 同币种：原生 → nativeCurrencyEquals(chainId)；代币 → tokenEquals(chainId, addr)。排序用 tokenSortsBefore（CacheKeyBuilder）
            const sameCurrency =
              fromIsNative && toIsNative
                ? AddressValidator.nativeCurrencyEquals(fromChainId, toChainId)
                : AddressValidator.tokenEquals(fromChainId, fromAddrNorm, toChainId, toAddrNorm)
            if (sameCurrency) {
              const same = createConvertAmount(
                fromWith.value,
                toCurrency,
                fromWith.currency,
                fromWith.value,
              )
              if (same) {
                return same
              }
            }

            // 与 schema / token.graphql、landing.graphql 查询一致：convert(fromAmount, toCurrency)；CacheKeys.query 内部 normalizeCurrencyForKey 统一货币键
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'convert',
              fromAmount,
              toCurrency,
            })
            const cached = context.cacheDataSource.getCached<ResolversParentTypes['Amount'] | null>(
              cacheKey,
            )
            if (
              cached &&
              typeof cached === 'object' &&
              'value' in cached &&
              typeof cached.value === 'number' &&
              !isNaN(cached.value) &&
              isFinite(cached.value)
            ) {
              return {
                ...cached,
                currency: (cached as { currency?: Currency }).currency ?? toCurrency,
                __typename: cached.__typename ?? GraphQLTypename.Amount,
              } as ResolversParentTypes['Amount']
            }

            // 仅此分支为「原生/包装货币」(chain+address)：getDerivedETH 内部已将 native 转为 wrapped 查价，此处任一方无价则不可换算
            const fromDerivedETH = await getDerivedETH(effectiveFromChain, fromAddress)
            const toDerivedETH = await getDerivedETH(toChain, toAddress)
            if (!fromDerivedETH || !toDerivedETH) {
              throw new Error('PRICE_NOT_AVAILABLE')
            }

            const rawAmount = fromWith.value
            const result = rawAmount * (fromDerivedETH / toDerivedETH)
            const convertedResult = createConvertAmount(
              result,
              toCurrency,
              fromWith.currency,
              fromWith.value,
            )
            if (!convertedResult) {
              throw new Error('PRICE_NOT_AVAILABLE')
            }

            context.cacheDataSource.setCached(
              cacheKey,
              convertedResult,
              context.cacheDataSource.CACHE_TTL.CONVERT,
            )
            return convertedResult
          } catch (error) {
            logErrorWithContext('convert', error, requestContext)
            if (error instanceof Error && error.message === 'PRICE_NOT_AVAILABLE') {
              throw error
            }
            return null
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('convert', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp()}` as string),
        })
        if (error instanceof Error && error.message === 'PRICE_NOT_AVAILABLE') {
          throw error
        }
        return null
      })
    },

    /**
     * Get token projects for given contracts
     *
     * Fetches token project data (logos, metadata) for multiple tokens.
     * Uses Redis caching (Layer3) for cross-server data sharing.
     *
     * ## Data Source Priority
     * 1. Redis cache (Layer3) - checked first for cross-server sharing
     * 2. Batch token query - uses `batchTokenProjectTokens` for optimized queries
     * 3. Token project service - fetches project data (logos, metadata)
     *
     * ## Caching Strategy
     * - **Redis-only caching** (Layer3) - no in-memory cache
     * - Cache TTL: 24 hours (context.cacheDataSource.CACHE_TTL.TOKEN_PROJECTS)
     * - Cache key includes sorted contracts array for consistency
     * - Supports cross-server cache sharing via Redis
     *
     * ## Fallback Behavior
     * - If contracts array is empty, returns popular token projects as fallback
     * - Helps frontend display token information when bridgingTokens is not yet loaded
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately (cached in Redis).
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.contracts - Array of ContractInput objects (chain and address)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns Array of TokenProject objects with logos and metadata
     *
     * @throws {ValidationError} If contract validation fails
     *
     * @example
     * ```graphql
     * query {
     *   tokenProjects(contracts: [
     *     { chain: ETHEREUM, address: "0x..." }
     *   ]) {
     *     id
     *     logo { url }
     *   }
     * }
     * ```
     */
    /**
     * Get token projects for multiple contracts
     *
     * Implementation moved to TokenProjectsQueryResolver.ts for better code organization.
     *
     * @see {@link ./TokenProjectsQueryResolver.ts} For implementation details
     */
    tokenProjects,

    /**
     * Get historical protocol volume
     *
     * Fetches historical protocol volume data for a specific chain and version.
     * Supports V2, V3, and V4 protocols.
     * Uses Promise.allSettled for graceful error handling - if one type fails, others still return.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localProtocolVolume.json) - aggregates volume from local data sources
     * 3. Subgraph query - fallback if local data returns no volume
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately.
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.version - Protocol version (V2, V3, or V4)
     * @param args.duration - Time duration (FiveMinute, Hour, Day, Week, Month, Year)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns Array of TimestampedAmount objects with timestamp and value
     *
     * @example
     * ```graphql
     * query {
     *   historicalProtocolVolume(chain: ETHEREUM, version: V3, duration: Week) {
     *     id
     *     timestamp
     *     value
     *     currency
     *   }
     * }
     * ```
     */

    historicalProtocolVolume: async (
      _: ResolversParentTypes['Query'],
      args: QueryHistoricalProtocolVolumeArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['TimestampedAmount']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['TimestampedAmount']>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'historicalProtocolVolume') ?? {}
      const params: QueryHistoricalProtocolVolumeArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        version: (argsFromInfo.version as ProtocolVersion) ?? args.version,
        duration: (argsFromInfo.duration as HistoryDuration) ?? args.duration,
      }
      const { chain, version, duration } = params
      const requestContext = createErrorContext(
        'historicalProtocolVolume',
        { chain, version, duration },
        context.requestId || (`req_${getCurrentTimestamp()}` as string),
      )

      return measurePerformance(
        'historicalProtocolVolume',
        async () => {
          try {
            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(chain)) {
              getLogger().debug(
                'historicalProtocolVolume: Solana chain has no Uniswap pools',
                requestContext,
              )
              // ✅ 缓存 Solana 的空结果
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'historicalProtocolVolume',
                chain,
                version,
                duration,
              })
              context.cacheDataSource.setCached(
                cacheKey,
                [],
                context.cacheDataSource.CACHE_TTL.SUBGRAPH_META,
              )
              return []
            }

            // ✅ 添加缓存检查 (Layer2 - 内存缓存)
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'historicalProtocolVolume',
              chain,
              version,
              duration,
            })

            const cached = context.cacheDataSource.getCached<Array<
              ResolversParentTypes['TimestampedAmount']
            > | null>(cacheKey)
            if (cached) {
              getLogger().debug('historicalProtocolVolume cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.length,
              })
              return cached
            }

            // ✅ 优先级 0: 从 GraphQLContext.unifiedDataSourceStructure 中获取数据
            // 使用 hasRequestedField 检查是否请求了 historicalProtocolVolume 字段，如果请求了，则从 GraphQLContext.unifiedDataSourceStructure 中获取数据
            if (
              hasRequestedField(info, ['historicalProtocolVolume']) &&
              context.unifiedDataSourceStructure?.historical?.protocolStats
            ) {
              const chainId = String(getChainId(chain))
              const protocolStats =
                context.unifiedDataSourceStructure.historical?.protocolStats?.[chainId]

              if (protocolStats && Array.isArray(protocolStats) && protocolStats.length > 0) {
                // 根据 version 提取对应的 volume 数据
                const versionKey = version.toLowerCase() as 'v2' | 'v3' | 'v4'
                const volumeDataPoints = protocolStats
                  .map((point) => {
                    if (
                      !point ||
                      typeof point !== 'object' ||
                      !('volume' in point) ||
                      !('timestamp' in point)
                    ) {
                      return null
                    }

                    const volumeObj = point.volume as { v2?: number; v3?: number; v4?: number }
                    const volumeValue = volumeObj?.[versionKey]

                    if (
                      volumeValue === undefined ||
                      volumeValue === null ||
                      isNaN(volumeValue) ||
                      !isFinite(volumeValue) ||
                      volumeValue < 0
                    ) {
                      return null
                    }

                    // 转换 timestamp（如果是毫秒，转换为秒）
                    let timestamp =
                      typeof point.timestamp === 'number'
                        ? point.timestamp
                        : parseInt(String(point.timestamp || 0), 10)
                    if (timestamp > 1e12) {
                      timestamp = Math.floor(timestamp / 1000) // 毫秒转秒
                    }

                    if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
                      return null
                    }

                    return {
                      timestamp,
                      value: volumeValue,
                      currency: (point.currency && typeof point.currency === 'string'
                        ? point.currency.toUpperCase()
                        : 'USD') as Currency,
                    }
                  })
                  .filter(
                    (item): item is { timestamp: number; value: number; currency: Currency } =>
                      item !== null,
                  )

                if (volumeDataPoints.length > 0) {
                  // 根据 duration 过滤数据点
                  const now = getCurrentUnixTimestamp()
                  const durationSeconds =
                    duration === HistoryDurationEnum.FiveMinute
                      ? 300
                      : duration === HistoryDurationEnum.Hour
                      ? 3600
                      : duration === HistoryDurationEnum.Day
                      ? 86400
                      : duration === HistoryDurationEnum.Week
                      ? 604800
                      : duration === HistoryDurationEnum.Month
                      ? 2592000
                      : duration === HistoryDurationEnum.Year
                      ? 31536000
                      : 31536000 // MAX

                  const filteredData = volumeDataPoints.filter(
                    (point) => point.timestamp >= now - durationSeconds,
                  )

                  if (filteredData.length > 0) {
                    // 按 timestamp 排序
                    filteredData.sort((a, b) => a.timestamp - b.timestamp)

                    // 转换为 TimestampedAmount 格式
                    const transformedResult = filteredData
                      .map((item, index) => {
                        const value =
                          typeof item.value === 'number'
                            ? item.value
                            : parseFloat(String(item.value || 0))
                        if (isNaN(value) || !isFinite(value) || value < 0) {
                          return null
                        }

                        const timestamp =
                          typeof item.timestamp === 'number'
                            ? Math.floor(item.timestamp)
                            : parseInt(String(item.timestamp || 0), 10)
                        if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
                          return null
                        }

                        return {
                          id: `protocol_volume_${chain}_${version}_${timestamp}_${index}`,
                          timestamp,
                          value,
                          currency: (item.currency || CurrencyEnum.Usd) as Currency,
                          __typename: GraphQLTypename.TimestampedAmount,
                        } as ResolversParentTypes['TimestampedAmount']
                      })
                      .filter(
                        (item): item is ResolversParentTypes['TimestampedAmount'] =>
                          item !== null &&
                          typeof item === 'object' &&
                          'timestamp' in item &&
                          'value' in item,
                      )

                    if (transformedResult.length > 0) {
                      getLogger().debug(
                        'historicalProtocolVolume: Using data from GraphQLContext.unifiedDataSourceStructure',
                        {
                          ...requestContext,
                          chainId,
                          version,
                          duration,
                          count: transformedResult.length,
                        },
                      )

                      // 缓存结果
                      context.cacheDataSource.setCached(
                        cacheKey,
                        transformedResult,
                        context.cacheDataSource.CACHE_TTL.SUBGRAPH_META,
                      )
                      return transformedResult
                    }
                  }
                }
              }
            }

            getLogger().debug('historicalProtocolVolume cache MISS, fetching volume data', {
              ...requestContext,
              cacheKey,
            })

            // ✅ 验证参数
            if (!chain || !version || !duration) {
              getLogger().warn('historicalProtocolVolume: Missing required parameters', context)
              return []
            }

            // ✅ 优先级 1: 从本地数据源获取（historicalProtocolStats.json 或 unifiedDataSource.json）
            let volumeData: Array<{ timestamp: number; value: number; currency: Currency }> = []
            try {
              const { getHistoricalProtocolStatsByChain } = await import(
                '../services/localDataService.js'
              )
              const protocolStats = getHistoricalProtocolStatsByChain(chain)

              if (protocolStats && Array.isArray(protocolStats) && protocolStats.length > 0) {
                // 根据 version 提取对应的 volume 数据
                const versionKey = version.toLowerCase() as 'v2' | 'v3' | 'v4'
                const volumeDataPoints = protocolStats
                  .map((point) => {
                    if (
                      !point ||
                      typeof point !== 'object' ||
                      !('volume' in point) ||
                      !('timestamp' in point)
                    ) {
                      return null
                    }

                    const volumeObj = point.volume as { v2?: number; v3?: number; v4?: number }
                    const volumeValue = volumeObj?.[versionKey]

                    if (
                      volumeValue === undefined ||
                      volumeValue === null ||
                      isNaN(volumeValue) ||
                      !isFinite(volumeValue) ||
                      volumeValue < 0
                    ) {
                      return null
                    }

                    // 转换 timestamp（如果是毫秒，转换为秒）
                    let timestamp =
                      typeof point.timestamp === 'number'
                        ? point.timestamp
                        : parseInt(String(point.timestamp || 0), 10)
                    if (timestamp > 1e12) {
                      timestamp = Math.floor(timestamp / 1000) // 毫秒转秒
                    }

                    if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
                      return null
                    }

                    return {
                      timestamp,
                      value: volumeValue,
                      currency: (point.currency && typeof point.currency === 'string'
                        ? point.currency.toUpperCase()
                        : 'USD') as Currency,
                    }
                  })
                  .filter(
                    (item): item is { timestamp: number; value: number; currency: Currency } =>
                      item !== null,
                  )

                if (volumeDataPoints.length > 0) {
                  // 根据 duration 过滤数据点
                  const now = getCurrentUnixTimestamp()
                  const durationSeconds =
                    duration === HistoryDurationEnum.FiveMinute
                      ? 300
                      : duration === HistoryDurationEnum.Hour
                      ? 3600
                      : duration === HistoryDurationEnum.Day
                      ? 86400
                      : duration === HistoryDurationEnum.Week
                      ? 604800
                      : duration === HistoryDurationEnum.Month
                      ? 2592000
                      : duration === HistoryDurationEnum.Year
                      ? 31536000
                      : 31536000 // MAX

                  const filteredData = volumeDataPoints.filter(
                    (point) => point.timestamp >= now - durationSeconds,
                  )

                  if (filteredData.length > 0) {
                    // 按 timestamp 排序
                    filteredData.sort((a, b) => a.timestamp - b.timestamp)
                    volumeData = filteredData

                    getLogger().debug(
                      'historicalProtocolVolume: Using data from local data source',
                      {
                        ...requestContext,
                        chain,
                        version,
                        duration,
                        count: volumeData.length,
                      },
                    )
                  }
                }
              }
            } catch (localError) {
              getLogger().debug(
                'historicalProtocolVolume: Local data source fetch failed, will try service',
                {
                  ...requestContext,
                  error: localError instanceof Error ? localError.message : String(localError),
                },
              )
            }

            // ✅ 优先级 2: 如果本地数据源没有数据，回退到服务层（服务层内部也会尝试本地数据源和 subgraph）
            if (volumeData.length === 0) {
              try {
                const { getHistoricalProtocolVolume } = await import(
                  '../services/protocolVolumeService.js'
                )
                volumeData = await getHistoricalProtocolVolume(
                  chain,
                  version as ProtocolVersion,
                  duration as HistoryDuration,
                  CurrencyEnum.Usd,
                  getChainApolloClientOptionsFromContext(context),
                )
              } catch (serviceError) {
                getLogger().error('historicalProtocolVolume: Service error', {
                  ...requestContext,
                  error:
                    serviceError instanceof Error ? serviceError.message : String(serviceError),
                  stack: serviceError instanceof Error ? serviceError.stack : undefined,
                })
                // 返回空数组而不是抛出错误，避免 GraphQL 错误
                return []
              }
            }

            // ✅ 验证返回数据
            if (!Array.isArray(volumeData)) {
              getLogger().warn('historicalProtocolVolume: Service returned non-array data', {
                ...requestContext,
                dataType: typeof volumeData,
              })
              return []
            }

            // Convert to TimestampedAmount format with IDs
            // ✅ 验证并过滤无效值（NaN/Infinity/负数）
            const transformedResult = volumeData
              .map((item, index) => {
                // 验证 value 不是 NaN/Infinity/负数
                const value =
                  typeof item.value === 'number' ? item.value : parseFloat(String(item.value || 0))
                if (isNaN(value) || !isFinite(value) || value < 0) {
                  getLogger().warn(
                    'historicalProtocolVolume: Invalid value detected, filtering out',
                    {
                      ...requestContext,
                      index,
                      timestamp: item.timestamp,
                      originalValue: item.value,
                    },
                  )
                  return null
                }

                // 验证 timestamp 是有效的整数
                const timestamp =
                  typeof item.timestamp === 'number'
                    ? Math.floor(item.timestamp)
                    : parseInt(String(item.timestamp || 0), 10)
                if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
                  getLogger().warn(
                    'historicalProtocolVolume: Invalid timestamp detected, filtering out',
                    {
                      ...requestContext,
                      index,
                      originalTimestamp: item.timestamp,
                    },
                  )
                  return null
                }

                return {
                  id: `protocol_volume_${chain}_${version}_${timestamp}_${index}`,
                  timestamp,
                  value,
                  currency: (item.currency || CurrencyEnum.Usd) as Currency,
                  __typename: GraphQLTypename.TimestampedAmount,
                } as ResolversParentTypes['TimestampedAmount']
              })
              .filter(
                (item): item is ResolversParentTypes['TimestampedAmount'] =>
                  item !== null &&
                  typeof item === 'object' &&
                  'id' in item &&
                  'timestamp' in item &&
                  'value' in item &&
                  'currency' in item &&
                  '__typename' in item &&
                  typeof item.id === 'string' &&
                  typeof item.timestamp === 'number' &&
                  typeof item.value === 'number' &&
                  !isNaN(item.value) &&
                  isFinite(item.value) &&
                  !isNaN(item.timestamp) &&
                  isFinite(item.timestamp) &&
                  item.timestamp > 0,
              )

            // ✅ 缓存结果 (Layer2 - 内存缓存)
            // ✅ 确保缓存的数据格式与 schema 一致：包含 id, timestamp, value, currency, __typename
            context.cacheDataSource.setCached(
              cacheKey,
              transformedResult,
              context.cacheDataSource.CACHE_TTL.SUBGRAPH_META,
            )

            return transformedResult
          } catch (error) {
            logErrorWithContext('historicalProtocolVolume', error, requestContext)
            return []
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('historicalProtocolVolume', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
        })
        return []
      })
    },

    /**
     * Get NFT collections
     *
     * Fetches NFT collections with pagination support using GraphQL connection pattern.
     * Currently returns empty connection as placeholder implementation.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. NFT service - fetches collections from data source (placeholder)
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS)
     * - Cache key includes chain, filter, after, and first
     * - Empty results cached for Solana chains
     *
     * ## Pagination
     * - Uses GraphQL connection pattern (edges, pageInfo)
     * - Supports cursor-based pagination (after parameter)
     * - Supports filtering by marketplace
     *
     * ## Solana Support
     * For Solana chains, returns empty connection immediately (cached).
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query (optional, defaults to Ethereum)
     * @param args.filter - Optional filter for collections (marketplace, etc.)
     * @param args.after - Optional cursor for pagination
     * @param args.first - Maximum number of collections to return
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns GraphQL connection with edges and pageInfo
     *
     * @example
     * ```graphql
     * query {
     *   nftCollections(chain: ETHEREUM, first: 20, after: "cursor") {
     *     edges {
     *       node {
     *         id
     *         name
     *       }
     *     }
     *     pageInfo {
     *       hasNextPage
     *       endCursor
     *     }
     *   }
     * }
     * ```
     */
    nftCollections: async (
      _: ResolversParentTypes['Query'],
      args: QueryNftCollectionsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftCollectionConnection']> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['NftCollectionConnection']>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return createEmptyConnection<ResolversParentTypes['NftCollection']>()
      }
      const argsFromInfo = extractFieldArguments(info, 'nftCollections') ?? {}
      const params: QueryNftCollectionsArgs = {
        chain: (argsFromInfo.chain as Chain | undefined) ?? args.chain,
        filter: (argsFromInfo.filter as QueryNftCollectionsArgs['filter']) ?? args.filter,
        after: (argsFromInfo.after as string | undefined) ?? args.after,
        first: (argsFromInfo.first as number | undefined) ?? args.first,
      }
      const { chain, filter, after, first } = params
      const requestContext = createErrorContext(
        'nftCollections',
        { chain, filter, after, first },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'nftCollections',
        async () => {
          try {
            // Solana doesn't use Uniswap pools
            if (chain && AddressValidator.isSolana(chain)) {
              getLogger().debug('nftCollections: Solana chain has no Uniswap pools', requestContext)
              const emptyResult = createEmptyConnection<ResolversParentTypes['NftCollection']>()
              // ✅ 缓存 Solana 的空结果（使用 NFT_COLLECTIONS TTL）
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'nftCollections',
                chain,
                filter,
                after,
                first,
              })
              context.cacheDataSource.setCached(
                cacheKey,
                emptyResult,
                context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
              )
              return emptyResult
            }

            // Validate chain
            // AddressValidator.validateChainWithWarning throws AddressValidator.ValidationError if chain is invalid, so we use try-catch or default
            let validatedChain: Chain = ChainEnum.Ethereum
            if (chain) {
              try {
                validatedChain = AddressValidator.validateChainWithWarning(chain, 'nftCollections')
              } catch (error) {
                // If validation fails, use Ethereum as default
                getLogger().warn('nftCollections: Invalid chain, using Ethereum as default', {
                  ...requestContext,
                  invalidChain: chain,
                  error: error instanceof Error ? error.message : String(error),
                })
                validatedChain = ChainEnum.Ethereum
              }
            }

            // Validate pagination using utility function
            const paginationArgs: PaginationArgs = { after, first }
            const validatedPagination = validatePaginationArgs(paginationArgs, 20)
            const validatedFirst = validatedPagination.first ?? 20
            const validatedAfter = validatedPagination.after ?? undefined

            // ✅ 添加缓存检查 (Layer2 - 内存缓存)
            // 缓存键格式完全匹配 GraphQL schema: nftCollections(chain: Chain, filter: NftCollectionsFilterInput, after: String, first: Int)
            const sortedAddresses = filter?.addresses ? [...filter.addresses].sort() : []
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'nftCollections',
              chain: validatedChain,
              filter: {
                addresses: sortedAddresses,
                nameQuery: filter?.nameQuery || '',
              },
              after: validatedAfter || '',
              first: validatedFirst,
            })

            // ✅ 缓存类型定义 - 完全匹配 GraphQL Schema: NftCollectionConnection
            // Schema: NftCollectionConnection { pageInfo: PageInfo!, edges: [NftCollectionEdge!]! }
            // Schema: PageInfo { hasPreviousPage: Boolean, hasNextPage: Boolean, startCursor: String, endCursor: String }
            // Schema: NftCollectionEdge { cursor: String!, node: NftCollection! }
            type CachedNftCollectionConnection = ResolversParentTypes['NftCollectionConnection']

            const cached =
              context.cacheDataSource.getCached<CachedNftCollectionConnection>(cacheKey)
            if (cached) {
              getLogger().debug('nftCollections cache HIT', {
                ...requestContext,
                cacheKey,
                edgeCount: cached.edges.length,
              })
              // ✅ 缓存格式已与 schema 完全一致，直接返回
              // 注意：缓存中的数据已经过 normalizePageInfoCursors 处理，cursor 为 undefined（不是 null）
              return cached
            }

            getLogger().debug('nftCollections cache MISS, fetching from service', {
              ...requestContext,
              cacheKey,
            })

            // Fetch NFT collections from service
            const { getNftCollections } = await import('../services/nftService.js')
            const result = await getNftCollections(
              validatedChain,
              filter,
              validatedAfter,
              validatedFirst,
            )

            // ✅ 规范化结果格式以匹配 GraphQL Schema
            // 确保 pageInfo.cursor 格式正确（null -> undefined，匹配 Maybe<String> 类型）
            // 确保 edges 格式正确（cursor: String!, node: NftCollection!）
            const normalizedResult: CachedNftCollectionConnection = {
              pageInfo: normalizePageInfoCursors(result.pageInfo),
              edges: result.edges.map((edge) => ({
                cursor: edge.cursor, // String! (required)
                node: edge.node, // NftCollection! (required)
              })),
            }

            // ✅ 缓存结果 (Layer2 - 内存缓存，使用 NFT_COLLECTIONS TTL)
            // 缓存策略：
            // 1. 如果有结果，缓存（即使还有下一页，也缓存当前页）
            // 2. 如果到达最后一页（hasNextPage === false），也缓存（包括空结果）
            // 3. 如果当前页为空但可能还有更多页，不缓存（避免缓存中间的空页）
            // ✅ 缓存格式与 schema 完全一致：NftCollectionConnection
            if (
              normalizedResult.edges.length > 0 ||
              normalizedResult.pageInfo.hasNextPage === false
            ) {
              context.cacheDataSource.setCached(
                cacheKey,
                normalizedResult,
                context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
              )
              getLogger().debug('nftCollections: Cached result', {
                ...requestContext,
                cacheKey,
                edgeCount: normalizedResult.edges.length,
                hasNextPage: normalizedResult.pageInfo.hasNextPage,
                ttl: context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
              })
            } else {
              getLogger().debug('nftCollections: Not caching empty result (may have more pages)', {
                ...requestContext,
                cacheKey,
              })
            }

            return normalizedResult
          } catch (error) {
            logErrorWithContext('nftCollections', error, requestContext)
            return createEmptyConnection<ResolversParentTypes['NftCollection']>()
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('nftCollections', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
        })
        return createEmptyConnection<ResolversParentTypes['NftCollection']>()
      })
    },

    /**
     * Get daily protocol TVL
     *
     * Fetches daily Total Value Locked (TVL) data for a specific chain and protocol version.
     * Aggregates TVL from pools/pairs over time.
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Protocol TVL service - aggregates TVL from local data sources
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.SUBGRAPH_META)
     * - Cache key includes chain and version
     * - Empty results cached for Solana chains
     *
     * ## Parameters
     * - **chain**: The blockchain to query
     * - **version**: Protocol version (V2, V3, or V4)
     *
     * ## Solana Support
     * For Solana chains, returns empty array immediately (cached).
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query
     * @param args.version - Protocol version (V2, V3, or V4)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns Array of TimestampedAmount objects with timestamp and value
     *
     * @example
     * ```graphql
     * query {
     *   dailyProtocolTvl(chain: ETHEREUM, version: V3) {
     *     timestamp
     *     value
     *   }
     * }
     * ```
     */
    dailyProtocolTvl: async (
      _: ResolversParentTypes['Query'],
      args: QueryDailyProtocolTvlArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['TimestampedAmount']>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['TimestampedAmount']>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'dailyProtocolTvl') ?? {}
      const params: QueryDailyProtocolTvlArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        version: (argsFromInfo.version as ProtocolVersion) ?? args.version,
      }
      const { chain, version } = params
      const requestContext = createErrorContext(
        'dailyProtocolTvl',
        { chain, version },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'dailyProtocolTvl',
        async () => {
          try {
            // Solana doesn't use Uniswap pools
            if (AddressValidator.isSolana(chain)) {
              getLogger().debug(
                'dailyProtocolTvl: Solana chain has no Uniswap pools',
                requestContext,
              )
              // ✅ 缓存 Solana 的空结果
              const cacheKey = context.cacheDataSource.CacheKeys.query({
                field: 'dailyProtocolTvl',
                chain,
                version,
              })
              context.cacheDataSource.setCached(
                cacheKey,
                [],
                context.cacheDataSource.CACHE_TTL.SUBGRAPH_META,
              )
              return []
            }

            // ✅ 添加缓存检查 (Layer2 - 内存缓存)
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'dailyProtocolTvl',
              chain,
              version,
            })

            const cached =
              context.cacheDataSource.getCached<Array<ResolversParentTypes['TimestampedAmount']>>(
                cacheKey,
              )
            if (cached) {
              getLogger().debug('dailyProtocolTvl cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.length,
              })
              return cached
            }

            getLogger().debug('dailyProtocolTvl cache MISS, fetching TVL data', {
              ...requestContext,
              cacheKey,
            })

            const { getProtocolStats } = await import('../../services/protocolStatsService.js')
            const chainId = getChainId(chain)

            // ✅ 验证参数
            if (!chain || !version) {
              getLogger().warn('dailyProtocolTvl: Missing required parameters', requestContext)
              return []
            }

            let protocolStats: {
              dailyProtocolTvl: {
                v2: Array<{ timestamp: number; value: number }>
                v3: Array<{ timestamp: number; value: number }>
                v4: Array<{ timestamp: number; value: number }>
              }
            }
            try {
              const { DEFAULT_PROTOCOL_STATS_CONFIG } = await import(
                '../../services/config/protocolStatsConfig.js'
              )
              protocolStats = await getProtocolStats(chainId.toString(), {
                ...DEFAULT_PROTOCOL_STATS_CONFIG,
                enableCache: true,
                enableDetailedLogging: process.env.VERBOSE_LOGS === 'true',
              })
            } catch (serviceError) {
              getLogger().error('dailyProtocolTvl: Service error', {
                ...requestContext,
                error: serviceError instanceof Error ? serviceError.message : String(serviceError),
                stack: serviceError instanceof Error ? serviceError.stack : undefined,
              })
              return []
            }

            // Extract TVL data for the requested version
            let tvlData: Array<{ timestamp: number; value: number }> = []
            if (version === ProtocolVersionEnum.V2) {
              tvlData = protocolStats.dailyProtocolTvl.v2
            } else if (version === ProtocolVersionEnum.V3) {
              tvlData = protocolStats.dailyProtocolTvl.v3
            } else if (version === ProtocolVersionEnum.V4) {
              tvlData = protocolStats.dailyProtocolTvl.v4
            }

            // Convert to TimestampedAmount format with IDs
            // ✅ 验证并过滤无效值（NaN/Infinity/负数）
            const transformedResult = tvlData
              .map((item, index) => {
                // 验证 value 不是 NaN/Infinity/负数
                const value =
                  typeof item.value === 'number' ? item.value : parseFloat(String(item.value || 0))
                if (isNaN(value) || !isFinite(value) || value < 0) {
                  getLogger().warn('dailyProtocolTvl: Invalid value detected, filtering out', {
                    ...requestContext,
                    index,
                    timestamp: item.timestamp,
                    originalValue: item.value,
                  })
                  return null
                }

                // 验证 timestamp 是有效的整数
                const timestamp =
                  typeof item.timestamp === 'number'
                    ? Math.floor(item.timestamp)
                    : parseInt(String(item.timestamp || 0), 10)
                if (isNaN(timestamp) || !isFinite(timestamp) || timestamp <= 0) {
                  getLogger().warn('dailyProtocolTvl: Invalid timestamp detected, filtering out', {
                    ...requestContext,
                    index,
                    originalTimestamp: item.timestamp,
                  })
                  return null
                }

                return {
                  id: `daily_protocol_tvl_${chain}_${version}_${timestamp}_${index}`,
                  timestamp,
                  value,
                  currency: CurrencyEnum.Usd as Currency,
                  __typename: GraphQLTypename.TimestampedAmount,
                } as ResolversParentTypes['TimestampedAmount']
              })
              .filter(
                (item): item is ResolversParentTypes['TimestampedAmount'] =>
                  item !== null &&
                  typeof item === 'object' &&
                  'id' in item &&
                  'timestamp' in item &&
                  'value' in item &&
                  typeof item.value === 'number' &&
                  !isNaN(item.value) &&
                  isFinite(item.value),
              )

            // ✅ 缓存结果 (Layer2 - 内存缓存)
            context.cacheDataSource.setCached(
              cacheKey,
              transformedResult,
              context.cacheDataSource.CACHE_TTL.SUBGRAPH_META,
            )

            return transformedResult
          } catch (error) {
            logErrorWithContext('dailyProtocolTvl', error, requestContext)
            return []
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('dailyProtocolTvl', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
        })
        return []
      })
    },

    /**
     * Search tokens by query string
     *
     * Searches for tokens by symbol, name, or address across multiple chains.
     * Uses searchTokensService for optimized token search with caching.
     *
     * ## Search Capabilities
     * - **Symbol search**: Matches token symbols (case-insensitive)
     * - **Name search**: Matches token names (case-insensitive)
     * - **Address search**: Exact address matching
     * - **Multi-chain**: Supports searching across multiple chains simultaneously
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Search tokens service - uses optimized search index
     *
     * ## Caching
     * - Cache TTL: Dynamic based on cache key (getTTLByKeySync)
     * - Cache key includes search query, chainIds, page, and size
     * - Empty results are cached to prevent repeated searches
     *
     * ## Chain Conversion
     * - Converts Chain enum to ChainId for service compatibility
     * - Maps ChainId back to Chain enum for response
     * - Falls back to Ethereum if chain mapping fails
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.searchQuery - Search query string (symbol, name, or address)
     * @param args.chains - Optional array of chains to search (searches all chains if not provided)
     * @param args.tokenSearchV2Enabled - Optional flag for V2 search features
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns Array of Token objects matching the search query
     *
     * @example
     * ```graphql
     * query {
     *   searchTokens(searchQuery: "USDC", chains: [ETHEREUM, POLYGON]) {
     *     id
     *     symbol
     *     name
     *     chain
     *   }
     * }
     * ```
     */
    searchTokens: async (
      _: ResolversParentTypes['Query'],
      args: QuerySearchTokensArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<Array<ResolversParentTypes['Token'] | null>> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<Array<ResolversParentTypes['Token'] | null>>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return []
      }
      const argsFromInfo = extractFieldArguments(info, 'searchTokens') ?? {}
      const params: QuerySearchTokensArgs = {
        searchQuery: (argsFromInfo.searchQuery as string) ?? args.searchQuery,
        chains: (argsFromInfo.chains as Chain[] | undefined) ?? args.chains,
        tokenSearchV2Enabled:
          (argsFromInfo.tokenSearchV2Enabled as boolean | undefined) ?? args.tokenSearchV2Enabled,
      }
      const { searchQuery, chains, tokenSearchV2Enabled } = params
      const requestContext = createErrorContext(
        'searchTokens',
        {
          searchQuery,
          chains: chains?.length || 0,
          tokenSearchV2Enabled,
        },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'searchTokens',
        async () => {
          try {
            if (!searchQuery || searchQuery.trim().length === 0) {
              getLogger().debug('searchTokens: Empty search query', requestContext)
              return []
            }

            // Convert chains to chainIds for the service
            const chainIds =
              chains && chains.length > 0 ? chains.map((chain) => getChainId(chain)) : undefined

            // Service pagination (page/size) is internal — not GraphQL args; use searchTokens key builder directly.
            const cacheKey = context.cacheDataSource.CacheKeys.searchTokens({
              searchQuery: searchQuery.trim(),
              chains,
              tokenSearchV2Enabled,
              chainIds,
              page: 1,
              size: 12,
            })

            const cached =
              context.cacheDataSource.getCached<Array<ResolversParentTypes['Token']>>(cacheKey)
            if (cached) {
              getLogger().debug('searchTokens cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.length,
              })
              return cached
            }

            getLogger().debug('searchTokens cache MISS, searching tokens', {
              ...requestContext,
              cacheKey,
            })

            const { getSearchTokens } = await import('../../services/searchTokensService.js')

            // Call search service with correct parameter name (searchQuery, not query)
            let searchResponse
            try {
              searchResponse = await getSearchTokens({
                searchQuery: searchQuery.trim(),
                chainIds,
                page: 1,
                size: 12,
              })
            } catch (serviceError) {
              getLogger().error('searchTokens: Service error', {
                ...requestContext,
                error: serviceError instanceof Error ? serviceError.message : String(serviceError),
                stack: serviceError instanceof Error ? serviceError.stack : undefined,
              })
              // Return empty result on service error
              return []
            }

            const searchResultTokens = searchResponse?.tokens ?? []
            if (searchResultTokens.length === 0) {
              const nativeOnly = ensureNativeTokensForSearchQuery(searchQuery.trim(), chains, [])
              if (nativeOnly.length === 0) {
                getLogger().debug('searchTokens: No tokens found', requestContext)
                context.cacheDataSource.setCached(
                  cacheKey,
                  [],
                  context.cacheDataSource.getTTLByKey(cacheKey),
                )
                return []
              }
              getLogger().debug('searchTokens: Injected native tokens for empty search result', {
                ...requestContext,
                count: nativeOnly.length,
              })
              context.cacheDataSource.setCached(
                cacheKey,
                nativeOnly,
                context.cacheDataSource.getTTLByKey(cacheKey),
              )
              return nativeOnly
            }

            // Transform SearchToken to GraphQL Token format
            const { isValidChainId } = await import('../client.js')

            const tokens = await Promise.all(
              searchResultTokens.map(
                async (searchToken): Promise<ResolversParentTypes['Token'] | null> => {
                  let chain: Chain = ChainEnum.Ethereum

                  if (searchToken.chainId) {
                    // Convert chainId to number if it's a string
                    const chainIdNum =
                      typeof searchToken.chainId === 'string'
                        ? parseInt(searchToken.chainId, 10)
                        : searchToken.chainId

                    // ✅ 使用 getBackendChainInfoFromChainId 来获取链信息并提取 Chain 枚举值
                    if (!isNaN(chainIdNum) && isValidChainId(chainIdNum)) {
                      try {
                        const { getBackendChainInfoFromChainId } = await import(
                          '../../types/chainInfo.types.js'
                        )
                        const chainInfo = getBackendChainInfoFromChainId(chainIdNum)
                        if (chainInfo && chainInfo.chain) {
                          chain = chainInfo.chain
                        } else {
                          getLogger().debug('searchTokens: ChainId not found in chain info', {
                            ...requestContext,
                            chainId: chainIdNum,
                            tokenAddress: searchToken.address,
                          })
                          chain = ChainEnum.Ethereum
                        }
                      } catch (error) {
                        getLogger().debug('searchTokens: Failed to get chain info from chainId', {
                          ...requestContext,
                          chainId: chainIdNum,
                          tokenAddress: searchToken.address,
                          error: error instanceof Error ? error.message : String(error),
                        })
                        chain = ChainEnum.Ethereum
                      }
                    } else {
                      getLogger().debug('searchTokens: Invalid ChainId value', {
                        ...requestContext,
                        chainId: chainIdNum,
                        tokenAddress: searchToken.address,
                      })
                      chain = ChainEnum.Ethereum
                    }
                  }

                  const isNativeSearchToken = resolveGraphQLNativeTokenInput(
                    chain,
                    searchToken.address ?? undefined,
                  )
                  const nativeDisplay = isNativeSearchToken
                    ? getGraphQLNativeTokenDisplay(chain)
                    : null

                  // Filter out tokens where address format does not match chain (e.g. Solana chain with 0x address).
                  // Native placeholders (0xeeee…, NATIVE, empty) bypass strict address validation.
                  if (
                    !isNativeSearchToken &&
                    (!searchToken.address || !AddressValidator.isValid(searchToken.address, chain))
                  ) {
                    getLogger().debug('searchTokens: Skipping token with invalid chain+address', {
                      chain,
                      address: searchToken.address,
                      symbol: searchToken.symbol,
                    })
                    return null
                  }

                  const resolvedSearchAddress =
                    nativeDisplay?.lookupAddress ?? searchToken.address ?? ''
                  const addressForIndex =
                    chain === ChainEnum.Solana
                      ? resolvedSearchAddress
                      : resolvedSearchAddress.toLowerCase()
                  const localData =
                    context.tokenIndex?.get(`${chain}:${addressForIndex}`) ??
                    context.tokenIndex?.get(`${chain}:${searchToken.address.toLowerCase()}`)

                  const tokenParent = attachLocalDataToGraphQLToken(
                    finalizeGraphQLTokenParent(chain, {
                      id: `${chain}:${resolvedSearchAddress}`,
                      chain,
                      address: toGraphQLTokenParentAddress(resolvedSearchAddress),
                      symbol: toGraphQLMaybeString(searchToken.symbol),
                      name: toGraphQLMaybeString(searchToken.name),
                      decimals: searchToken.decimals || undefined,
                      __typename: GraphQLTypename.Token,
                    }),
                    localData,
                  )

                  return tokenParent
                },
              ),
            )

            const validTokens = ensureNativeTokensForSearchQuery(searchQuery.trim(), chains, tokens)

            // ✅ 缓存结果
            context.cacheDataSource.setCached(
              cacheKey,
              validTokens,
              context.cacheDataSource.getTTLByKey(cacheKey),
            )

            return validTokens
          } catch (error) {
            logErrorWithContext('searchTokens', error, requestContext)
            return []
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('searchTokens', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
        })
        return []
      })
    },

    /**
     * Get top NFT collections
     *
     * Fetches top NFT collections sorted by volume or other criteria with pagination support.
     * Uses nftCollections query as base and applies sorting/filtering.
     *
     * ## Sorting Options
     * - **VOLUME**: Sorts by total volume (default)
     * - Other sorting options can be added based on market data
     *
     * ## Data Source Priority
     * 1. Uses `nftCollections` query internally for each chain
     * 2. Aggregates results from multiple chains
     * 3. Applies sorting and pagination on aggregated results
     *
     * ## Multi-chain Support
     * - Fetches collections from all requested chains
     * - Aggregates results before sorting
     * - Supports filtering by chain
     *
     * ## Pagination
     * - Uses cursor-based pagination (after parameter)
     * - Supports first/limit parameters
     * - Returns GraphQL connection format
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chains - Array of chains to query (defaults to Ethereum if not provided)
     * @param args.orderBy - Sort field (default: VOLUME)
     * @param args.duration - Optional time duration for volume calculation
     * @param args.after - Optional cursor for pagination
     * @param args.first - Maximum number of collections to return (default: 20)
     * @param args.limit - Alternative to first (default: 20)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns GraphQL connection with edges and pageInfo
     *
     * @example
     * ```graphql
     * query {
     *   topCollections(chains: [ETHEREUM], orderBy: VOLUME, first: 10) {
     *     edges {
     *       node {
     *         id
     *         name
     *       }
     *     }
     *     pageInfo {
     *       hasNextPage
     *       endCursor
     *     }
     *   }
     * }
     * ```
     */
    topCollections: async (
      _: ResolversParentTypes['Query'],
      args: QueryTopCollectionsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftCollectionConnection']> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['NftCollectionConnection']>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return createEmptyConnection<ResolversParentTypes['NftCollection']>()
      }
      const argsFromInfo = extractFieldArguments(info, 'topCollections') ?? {}
      const params: QueryTopCollectionsArgs = {
        chains: (argsFromInfo.chains as Chain[] | undefined) ?? args.chains,
        orderBy: (argsFromInfo.orderBy as QueryTopCollectionsArgs['orderBy']) ?? args.orderBy,
        duration: (argsFromInfo.duration as QueryTopCollectionsArgs['duration']) ?? args.duration,
        after: (argsFromInfo.after as string | undefined) ?? args.after,
        first: (argsFromInfo.first as number | undefined) ?? args.first,
        cursor: (argsFromInfo.cursor as string | undefined) ?? args.cursor,
        limit: (argsFromInfo.limit as number | undefined) ?? args.limit,
      }
      const { chains, orderBy, duration, after, first, cursor, limit } = params

      const requestContext = createErrorContext(
        'topCollections',
        {
          chains: chains?.length || 0,
          orderBy,
          duration,
          after,
          first,
          cursor,
          limit,
        },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'topCollections',
        async () => {
          try {
            // Use nftCollections query as base and apply sorting/filtering
            const validatedChains = chains && chains.length > 0 ? chains : [ChainEnum.Ethereum]
            // Validate pagination using utility function
            const inputPaginationArgs: PaginationArgs = {
              after,
              first: first ?? limit ?? undefined,
            }
            const validatedPagination = validatePaginationArgs(inputPaginationArgs, 20)
            const validatedFirst = validatedPagination.first ?? 20

            // Fetch collections from all requested chains using concurrent queries
            const queryOptions: MultiChainQueryOptions = {
              maxConcurrency: 3,
              continueOnError: true,
              operation: 'topCollections',
            }
            const chainResults = await queryMultipleChainsConcurrently(
              validatedChains,
              async (chain) => {
                const collectionsResult = await QueryResolvers.Query.nftCollections(
                  _,
                  {
                    chain,
                    filter: undefined,
                    after: undefined,
                    first: 100, // Fetch more to allow sorting
                  },
                  context,
                )
                return collectionsResult?.edges?.map((edge) => edge.node) || []
              },
              queryOptions,
            )

            // Flatten chain results — NFT edges carry optional totalVolumeValue from convertToNftCollection
            const allCollections: NftCollectionWithVolume[] =
              aggregateChainResults(chainResults).flat()

            // Apply sorting based on orderBy
            const sortedCollections = [...allCollections]
            if (orderBy === 'VOLUME') {
              // Sort by pre-computed totalVolumeValue field (added during conversion from data source)
              sortedCollections.sort((a, b) => {
                const volumeA = a.totalVolumeValue ?? 0
                const volumeB = b.totalVolumeValue ?? 0
                return volumeB - volumeA // Sort descending (highest volume first)
              })

              const collectionsWithVolume = sortedCollections.filter(
                (c) => c.totalVolumeValue !== undefined,
              )

              getLogger().debug('topCollections: Sorted by volume', {
                ...requestContext,
                collectionCount: sortedCollections.length,
                sortedCount: collectionsWithVolume.length,
              })
            }

            // Apply pagination using utility function
            // Note: sortedCollections is already Array<NftCollection>, not Array<Array<NftCollection>>
            const paginationArgs: PaginationArgs = { after, first: validatedFirst }
            return createConnection<ResolversParentTypes['NftCollection']>(
              sortedCollections,
              paginationArgs,
            )
          } catch (error) {
            logErrorWithContext('topCollections', error, requestContext)
            return createEmptyConnection<ResolversParentTypes['NftCollection']>()
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('topCollections', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
        })
        return createEmptyConnection<ResolversParentTypes['NftCollection']>()
      })
    },

    /**
     * Get NFT assets for a collection
     *
     * Fetches NFT assets for a specific collection with advanced filtering, sorting, and pagination.
     * Supports complex filtering by traits, price range, marketplace, and more.
     *
     * ## Filtering Options
     * - **Token IDs**: Filter by specific token IDs
     * - **Traits**: Filter by NFT traits (name and values)
     * - **Token Search**: Search by name or tokenId
     * - **Listed Status**: Filter by listed/unlisted status
     * - **Price Range**: Filter by min/max price
     * - **Marketplaces**: Filter by marketplace (OpenSea, LooksRare, etc.)
     *
     * ## Sorting Options
     * - **PRICE**: Sort by listing price (ascending/descending)
     * - **RARITY**: Sort by rarity score (ascending/descending)
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localNfts.json) - filters by collection address
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS)
     * - Cache key includes chain, address, orderBy, asc, filter, after, first
     *
     * ## Pagination
     * - Supports cursor-based pagination (after parameter)
     * - Supports forward/backward pagination (first/last)
     * - Returns GraphQL connection format
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query (defaults to Ethereum)
     * @param args.address - Collection contract address (required)
     * @param args.orderBy - Sort field (PRICE or RARITY)
     * @param args.asc - Sort ascending (default: false)
     * @param args.filter - Optional filter object (traits, price range, etc.)
     * @param args.after - Optional cursor for forward pagination
     * @param args.first - Maximum number of assets to return (forward pagination)
     * @param args.before - Optional cursor for backward pagination
     * @param args.last - Maximum number of assets to return (backward pagination)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns GraphQL connection with edges and pageInfo
     *
     * @example
     * ```graphql
     * query {
     *   nftAssets(
     *     chain: ETHEREUM
     *     address: "0x..."
     *     orderBy: PRICE
     *     first: 20
     *     filter: {
     *       traits: [{ name: "Color", values: ["Red", "Blue"] }]
     *       minPrice: "0.1"
     *       maxPrice: "10"
     *     }
     *   ) {
     *     edges {
     *       node {
     *         id
     *         tokenId
     *         name
     *       }
     *     }
     *   }
     * }
     * ```
     */
    nftAssets: async (
      _: ResolversParentTypes['Query'],
      args: QueryNftAssetsArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftAssetConnection']> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['NftAssetConnection']>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return createEmptyConnection<ResolversParentTypes['NftAsset']>()
      }
      const argsFromInfo = extractFieldArguments(info, 'nftAssets') ?? {}
      const params: QueryNftAssetsArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        address: (argsFromInfo.address as string) ?? args.address,
        orderBy: (argsFromInfo.orderBy as QueryNftAssetsArgs['orderBy']) ?? args.orderBy,
        asc: (argsFromInfo.asc as boolean | undefined) ?? args.asc,
        filter: (argsFromInfo.filter as QueryNftAssetsArgs['filter']) ?? args.filter,
        after: (argsFromInfo.after as string | undefined) ?? args.after,
        first: (argsFromInfo.first as number | undefined) ?? args.first,
        before: (argsFromInfo.before as string | undefined) ?? args.before,
        last: (argsFromInfo.last as number | undefined) ?? args.last,
      }
      const { chain, address, orderBy, asc, filter, after, first, before, last } = params

      const requestContext = createErrorContext(
        'nftAssets',
        {
          chain,
          address,
          orderBy,
          asc,
          filter,
          after,
          first,
          before,
          last,
        },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'nftAssets',
        async () => {
          try {
            // Validate chain（chain 走 chainService；未传时默认 Ethereum）
            const validatedChain = chain
              ? validateChainWithWarning(chain, 'nftAssets')
              : ChainEnum.Ethereum

            // Validate required parameters
            if (!address || address.trim().length === 0) {
              getLogger().warn('nftAssets: Missing or empty collection address', requestContext)
              return createEmptyConnection<ResolversParentTypes['NftAsset']>()
            }

            // Validate address format (basic check)
            const normalizedAddress = address.toLowerCase().trim()
            if (normalizedAddress.length < 2) {
              getLogger().warn('nftAssets: Invalid collection address format', {
                ...requestContext,
                address,
              })
              return createEmptyConnection<ResolversParentTypes['NftAsset']>()
            }

            // Validate filter if provided
            if (filter) {
              const filterValidation = validateNftFilter(filter, 'assets')
              if (!filterValidation.isValid) {
                getLogger().warn('nftAssets: Invalid filter', {
                  ...requestContext,
                  error: filterValidation.error,
                })
                return createEmptyConnection<ResolversParentTypes['NftAsset']>()
              }
            }

            // ✅ 添加缓存检查
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'nftAssets',
              chain: validatedChain,
              address: normalizedAddress,
              orderBy,
              asc,
              filter,
              after,
              first,
            })

            const cached = context.cacheDataSource.getCached<{
              pageInfo: {
                hasPreviousPage: boolean
                hasNextPage: boolean
                startCursor: string | null
                endCursor: string | null
              }
              edges: Array<{
                cursor: string
                node: ResolversParentTypes['NftAsset']
              }>
            }>(cacheKey)

            if (cached) {
              getLogger().debug('nftAssets cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.edges.length,
              })
              // Convert null cursors to undefined to match Maybe<string> type
              return cached as ResolversParentTypes['NftAssetConnection']
            }

            getLogger().debug('nftAssets cache MISS, fetching NFT assets', {
              ...requestContext,
              cacheKey,
            })

            // Fetch NFTs from local data source and create index for performance
            let allNfts: NFTAssetDataSourceStructure[] = []
            try {
              const { getLocalNftsByChain } = await import('../services/localDataService.js')
              allNfts = getLocalNftsByChain(validatedChain)

              // Limit result size to prevent memory issues
              allNfts = limitQueryResultSize(allNfts, 10000, 'nftAssets')
            } catch (error) {
              getLogger().error('nftAssets: Error fetching NFTs from local data source', {
                ...requestContext,
                error: error instanceof Error ? error.message : String(error),
              })
              return createEmptyConnection<ResolversParentTypes['NftAsset']>()
            }

            // Use index for faster collection lookup
            const nftIndex: NftIndex = createNftIndex(allNfts)
            const collectionNfts = getNftsByCollection(nftIndex, normalizedAddress)

            if (collectionNfts.length === 0) {
              getLogger().debug('nftAssets: No NFTs found for collection', {
                ...requestContext,
                address: normalizedAddress,
              })
            }

            // Apply filters using centralized filter function
            const nftAssetsFilter: NftAssetsFilter | null | undefined = filter
            const filteredNfts = applyNftAssetsFilter(collectionNfts, nftAssetsFilter, {
              ...requestContext,
              operation: 'nftAssets',
            })

            // Apply sorting
            if (orderBy === 'PRICE') {
              filteredNfts.sort((a, b) => {
                const priceA = a.listings?.[0]?.price?.value || 0
                const priceB = b.listings?.[0]?.price?.value || 0
                return asc ? priceA - priceB : priceB - priceA
              })
            } else if (orderBy === 'RARITY') {
              filteredNfts.sort((a, b) => {
                const rarityA =
                  a.rarity ||
                  (typeof a.rarities?.[0]?.value === 'number' ? a.rarities[0].value : 0) ||
                  0
                const rarityB =
                  b.rarity ||
                  (typeof b.rarities?.[0]?.value === 'number' ? b.rarities[0].value : 0) ||
                  0
                return asc ? rarityA - rarityB : rarityB - rarityA
              })
            }

            // Transform to NftAsset format before pagination
            // Note: Complex fields (image, thumbnail, traits, rarities, listings, protectionInfo)
            // are resolved by NftAssetResolvers, so we only set basic fields here
            const nftAssets = filteredNfts.map((nft, index: number) => {
              const assetId =
                nft.id || `${validatedChain}:${normalizedAddress}:${nft.tokenId || index}`

              // Build collection object if available
              const collection = nft.collection
                ? ({
                    id: nft.collection.id || `${validatedChain}:${normalizedAddress}`,
                    collectionId: nft.collection.id || normalizedAddress,
                    name: nft.collection.name || undefined,
                    imageUrl: nft.collection.imageUrl || undefined,
                    __typename: GraphQLTypename.NftCollection,
                  } as ResolversParentTypes['NftCollection'])
                : undefined

              // Build nftContract object if available
              const nftContract =
                nft.nftContract ||
                (nft.collection?.address
                  ? ({
                      id: `${validatedChain}:${nft.collection.address}`,
                      chain: validatedChain,
                      address: nft.collection.address,
                      __typename: GraphQLTypename.NftContract,
                    } as ResolversParentTypes['NftContract'])
                  : undefined)

              return {
                id: assetId,
                tokenId: nft.tokenId || String(index),
                name: nft.name || undefined,
                description: nft.description || undefined,
                // Deprecated fields - kept for backward compatibility
                imageUrl:
                  nft.imageUrl ||
                  (typeof nft.image === 'object' && nft.image !== null && 'url' in nft.image
                    ? nft.image.url
                    : undefined) ||
                  (typeof nft.image === 'string' ? nft.image : undefined) ||
                  undefined,
                thumbnailUrl:
                  nft.thumbnailUrl ||
                  (typeof nft.thumbnail === 'object' &&
                  nft.thumbnail !== null &&
                  'url' in nft.thumbnail
                    ? nft.thumbnail.url
                    : undefined) ||
                  (typeof nft.thumbnail === 'string' ? nft.thumbnail : undefined) ||
                  undefined,
                smallImageUrl: undefined, // Will be resolved by resolver
                // Image fields - will be resolved by NftAssetResolvers
                image: nft.image || (nft.imageUrl ? { url: nft.imageUrl } : undefined),
                thumbnail:
                  nft.thumbnail || (nft.thumbnailUrl ? { url: nft.thumbnailUrl } : undefined),
                smallImage: undefined, // Will be resolved by resolver
                originalImage: undefined, // Will be resolved by resolver
                animationUrl: nft.animationUrl || undefined,
                ownerAddress: nft.ownerAddress || nft.owner || undefined,
                collection,
                nftContract,
                // Traits and rarities - will be resolved by NftAssetResolvers
                traits: nft.traits || undefined,
                rarities: nft.rarities || undefined,
                // Listings - will be resolved by NftAssetResolvers (query field)
                listings: nft.listings || undefined,
                suspiciousFlag: false, // Default value
                flaggedBy: undefined,
                metadataUrl: undefined,
                creator: undefined,
                mediaType: undefined, // Will be resolved by resolver
                isSpam: nft.isSpam || false,
                protectionInfo: undefined, // Will be resolved by resolver
                chain: validatedChain,
                __typename: GraphQLTypename.NftAsset,
              } as ResolversParentTypes['NftAsset']
            })

            // Apply pagination using utility function
            const paginationArgs: PaginationArgs = { after, first, before, last }
            const result: Connection<ResolversParentTypes['NftAsset']> = createConnection(
              nftAssets,
              paginationArgs,
            )

            // ✅ 缓存结果
            context.cacheDataSource.setCached(
              cacheKey,
              result,
              context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
            )

            return result
          } catch (error) {
            logErrorWithContext('nftAssets', error, requestContext)
            return createEmptyConnection<ResolversParentTypes['NftAsset']>()
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('nftAssets', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
          operation: 'nftAssets' as const,
        })
        return createEmptyConnection<ResolversParentTypes['NftAsset']>()
      })
    },

    /**
     * Get NFT balances for an owner address
     *
     * Fetches NFT balances (owned assets) for a specific owner address across multiple chains.
     * Groups NFTs by collection and tokenId, showing quantity for each unique asset.
     *
     * ## Multi-chain Support
     * - Queries multiple chains simultaneously
     * - Aggregates results from all chains
     * - Supports filtering by specific chains
     *
     * ## Filtering Options
     * - **Collection Addresses**: Filter by specific collection addresses
     * - **Specific Assets**: Filter by collection address and tokenId
     * - **Spam Filter**: Filter out spam tokens
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localNfts.json) - filters by owner address
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS)
     * - Cache key includes ownerAddress, chains, filter, after, first
     *
     * ## Balance Aggregation
     * - Groups NFTs by collection address and tokenId
     * - Calculates quantity for each unique asset
     * - Handles both ERC721 (quantity = 1) and ERC1155 (quantity > 1)
     *
     * ## Pagination
     * - Supports cursor-based pagination (after parameter)
     * - Supports forward/backward pagination (first/last)
     * - Returns GraphQL connection format
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - Single chain to query (optional, use chains for multi-chain)
     * @param args.ownerAddress - Owner address to query (required)
     * @param args.chains - Array of chains to query (overrides chain if provided)
     * @param args.filter - Optional filter object (addresses, assets, filterSpam)
     * @param args.after - Optional cursor for forward pagination
     * @param args.first - Maximum number of balances to return (forward pagination)
     * @param args.before - Optional cursor for backward pagination
     * @param args.last - Maximum number of balances to return (backward pagination)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns GraphQL connection with edges and pageInfo
     *
     * @example
     * ```graphql
     * query {
     *   nftBalances(
     *     ownerAddress: "0x..."
     *     chains: [ETHEREUM, POLYGON]
     *     first: 20
     *     filter: {
     *       addresses: ["0x..."]
     *       filterSpam: true
     *     }
     *   ) {
     *     edges {
     *       node {
     *         ownedAsset {
     *           id
     *           tokenId
     *         }
     *         quantity
     *       }
     *     }
     *   }
     * }
     * ```
     */
    nftBalances: async (
      _: ResolversParentTypes['Query'],
      args: QueryNftBalancesArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftBalanceConnection']> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['NftBalanceConnection']>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return createEmptyConnection<ResolversParentTypes['NftBalance']>()
      }
      const argsFromInfo = extractFieldArguments(info, 'nftBalances') ?? {}
      const params: QueryNftBalancesArgs = {
        chain: (argsFromInfo.chain as Chain | undefined) ?? args.chain,
        ownerAddress: (argsFromInfo.ownerAddress as string) ?? args.ownerAddress,
        filter: (argsFromInfo.filter as QueryNftBalancesArgs['filter']) ?? args.filter,
        after: (argsFromInfo.after as string | undefined) ?? args.after,
        first: (argsFromInfo.first as number | undefined) ?? args.first,
        before: (argsFromInfo.before as string | undefined) ?? args.before,
        last: (argsFromInfo.last as number | undefined) ?? args.last,
        chains: (argsFromInfo.chains as Chain[] | undefined) ?? args.chains,
      }
      const { chain, ownerAddress, filter, after, first, before, last, chains } = params

      const requestContext = createErrorContext(
        'nftBalances',
        {
          chain,
          ownerAddress,
          filter,
          after,
          first,
          before,
          last,
          chains: chains?.length || 0,
        },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'nftBalances',
        async () => {
          try {
            // Validate required parameters
            if (!ownerAddress || ownerAddress.trim().length === 0) {
              getLogger().warn('nftBalances: Missing or empty owner address', requestContext)
              return createEmptyConnection<ResolversParentTypes['NftBalance']>()
            }

            // Validate address format (basic check)
            const normalizedOwnerAddress = ownerAddress.toLowerCase().trim()
            if (normalizedOwnerAddress.length < 2) {
              getLogger().warn('nftBalances: Invalid owner address format', {
                ...requestContext,
                ownerAddress,
              })
              return createEmptyConnection<ResolversParentTypes['NftBalance']>()
            }

            // Validate filter if provided
            if (filter) {
              const filterValidation = validateNftFilter(filter, 'balances')
              if (!filterValidation.isValid) {
                getLogger().warn('nftBalances: Invalid filter', {
                  ...requestContext,
                  error: filterValidation.error,
                })
                return createEmptyConnection<ResolversParentTypes['NftBalance']>()
              }
            }

            // Determine chains to query
            const chainsToQuery =
              chains && chains.length > 0
                ? chains
                : chain
                ? [AddressValidator.validateChainWithWarning(chain, 'nftBalances')]
                : [ChainEnum.Ethereum]

            // ✅ 添加缓存检查
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'nftBalances',
              ownerAddress: normalizedOwnerAddress,
              chains: chainsToQuery,
              filter,
              after,
              first,
            })

            const cached = context.cacheDataSource.getCached<{
              pageInfo: {
                hasPreviousPage: boolean
                hasNextPage: boolean
                startCursor: string | null
                endCursor: string | null
              }
              edges: Array<{
                cursor: string
                node: ResolversParentTypes['NftBalance']
              }>
            }>(cacheKey)

            if (cached) {
              getLogger().debug('nftBalances cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.edges.length,
              })
              // Convert null cursors to undefined to match Maybe<string> type
              return {
                ...cached,
                pageInfo: normalizePageInfoCursors(cached.pageInfo),
              } as ResolversParentTypes['NftBalanceConnection']
            }

            getLogger().debug('nftBalances cache MISS, fetching NFT balances', {
              ...requestContext,
              cacheKey,
            })

            // Fetch NFTs from all relevant chains using concurrent queries
            const { getLocalNftsByChain } = await import('../services/localDataService.js')

            const chainResults = await queryMultipleChainsConcurrently<
              NFTAssetDataSourceStructure[]
            >(
              chainsToQuery,
              async (queryChain): Promise<NFTAssetDataSourceStructure[]> => {
                const chainNfts = getLocalNftsByChain(queryChain)

                // Limit result size per chain
                const limitedNfts = limitQueryResultSize(
                  chainNfts,
                  5000,
                  `nftBalances-${queryChain}`,
                )

                // Create index for faster owner lookup
                const nftIndex: NftIndex = createNftIndex(limitedNfts)
                const ownerNfts = getNftsByOwner(nftIndex, normalizedOwnerAddress)

                if (ownerNfts.length > 0) {
                  getLogger().debug('nftBalances: Found NFTs for owner', {
                    ...requestContext,
                    chain: queryChain,
                    ownerAddress: normalizedOwnerAddress,
                    count: ownerNfts.length,
                  })
                }

                return ownerNfts
              },
              {
                maxConcurrency: 5,
                continueOnError: true,
                operation: 'nftBalances',
              } as MultiChainQueryOptions,
            )

            // aggregateChainResults returns NFTAssetDataSourceStructure[][], so we need to flatten
            const allNfts: NFTAssetDataSourceStructure[] =
              aggregateChainResults(chainResults).flat()

            if (allNfts.length === 0) {
              // Get total NFTs available for debugging (async import)
              let totalNftsAvailable = 0
              try {
                const { getLocalNfts } = await import('../services/localDataService.js')
                totalNftsAvailable = getLocalNfts().length
              } catch {
                // Ignore error
              }

              getLogger().debug('nftBalances: No NFTs found for owner', {
                ...requestContext,
                ownerAddress: normalizedOwnerAddress,
                chainsQueried: chainsToQuery,
                totalNftsAvailable,
              })
            } else {
              getLogger().debug('nftBalances: Found NFTs for owner', {
                ...requestContext,
                ownerAddress: normalizedOwnerAddress,
                totalCount: allNfts.length,
                chains: chainsToQuery,
              })
            }

            // Group NFTs by collection and tokenId to create balances
            const balanceMap = new Map<
              string,
              {
                id: string
                ownedAsset: ResolversParentTypes['NftAsset']
                quantity: number
              }
            >()

            for (const nft of allNfts) {
              const collectionAddress = nft.collection?.address || nft.collectionAddress || ''
              const tokenId = nft.tokenId || ''
              const balanceKey = `${collectionAddress}:${tokenId}`

              if (!balanceMap.has(balanceKey)) {
                const asset: ResolversParentTypes['NftAsset'] = {
                  id:
                    nft.id || `${nft.chain || ChainEnum.Ethereum}:${collectionAddress}:${tokenId}`,
                  tokenId: tokenId || '',
                  name: nft.name || undefined,
                  imageUrl:
                    nft.imageUrl ||
                    (typeof nft.image === 'object' && nft.image !== null && 'url' in nft.image
                      ? nft.image.url
                      : undefined) ||
                    (typeof nft.image === 'string' ? nft.image : undefined) ||
                    undefined,
                  ownerAddress,
                  collection: nft.collection
                    ? {
                        id:
                          nft.collection.id ||
                          `${nft.chain || ChainEnum.Ethereum}:${collectionAddress}`,
                        collectionId: nft.collection.id || collectionAddress,
                        name: nft.collection.name || undefined,
                        __typename: GraphQLTypename.NftCollection,
                      }
                    : undefined,
                  __typename: GraphQLTypename.NftAsset,
                } as ResolversParentTypes['NftAsset']

                balanceMap.set(balanceKey, {
                  id: `nftBalance:${ownerAddress}:${collectionAddress}:${tokenId}`,
                  ownedAsset: asset,
                  quantity: 1,
                })
              } else {
                const balance = balanceMap.get(balanceKey)!
                balance.quantity += 1
              }
            }

            // Convert to array and apply filters using centralized filter function
            let balances = Array.from(balanceMap.values())
            const nftBalancesFilter: NftBalancesFilter | null | undefined = filter
            balances = applyNftBalancesFilter(balances, nftBalancesFilter, {
              ...requestContext,
              operation: 'nftBalances',
            })

            // Transform to NftBalance format
            const nftBalances = balances.map((balance) => {
              return {
                id: balance.id,
                ownedAsset: balance.ownedAsset,
                quantity: balance.quantity,
                __typename: GraphQLTypename.NftBalance,
              } as ResolversParentTypes['NftBalance']
            })

            // Apply pagination using utility function
            const paginationArgs: PaginationArgs = { after, first, before, last }
            const result: Connection<ResolversParentTypes['NftBalance']> = createConnection(
              nftBalances,
              paginationArgs,
            )

            // ✅ 缓存结果
            context.cacheDataSource.setCached(
              cacheKey,
              result,
              context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
            )

            return result
          } catch (error) {
            logErrorWithContext('nftBalances', error, requestContext)
            return createEmptyConnection<ResolversParentTypes['NftBalance']>()
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('nftBalances', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
          operation: 'nftBalances' as const,
        })
        return createEmptyConnection<ResolversParentTypes['NftBalance']>()
      })
    },

    /**
     * Get NFT route for trading NFTs
     *
     * Generates a route for executing NFT trades, including calldata and token amounts.
     * Used for batch NFT purchases across multiple marketplaces.
     *
     * ## Route Generation
     * - Combines multiple NFT trades into a single route
     * - Calculates total token amount needed
     * - Generates calldata for transaction execution
     * - Supports multiple marketplaces (OpenSea, LooksRare, etc.)
     *
     * ## NFT Trade Types
     * - **ERC721**: Single token trades (amount = 1)
     * - **ERC1155**: Multi-token trades (amount > 1)
     * - **NONCOMPLIANT**: Non-standard NFT contracts
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Route generation service - generates route from trades
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS)
     * - Cache key includes chain, senderAddress, nftTrades, tokenTrades
     *
     * ## Token Amount Calculation
     * - Sums token amounts from all token trades
     * - Defaults to ETH currency
     * - Returns TokenAmount format
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query (defaults to Ethereum)
     * @param args.senderAddress - Address that will execute the route (required)
     * @param args.nftTrades - Array of NFT trades to include in route (required)
     * @param args.tokenTrades - Optional array of token trades for payment
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns NftRouteResponse with calldata, sendAmount, and route, or null on error
     *
     * @example
     * ```graphql
     * query {
     *   nftRoute(
     *     chain: ETHEREUM
     *     senderAddress: "0x..."
     *     nftTrades: [
     *       {
     *         contractAddress: "0x..."
     *         tokenId: "123"
     *         tokenType: ERC721
     *         marketplace: OPENSEA
     *       }
     *     ]
     *   ) {
     *     calldata
     *     sendAmount {
     *       value
     *       currency
     *     }
     *     route {
     *       contractAddress
     *       tokenId
     *     }
     *   }
     * }
     * ```
     */
    nftRoute: async (
      _: ResolversParentTypes['Query'],
      args: QueryNftRouteArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftRouteResponse'] | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['NftRouteResponse'] | null>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return null
      }
      const argsFromInfo = extractFieldArguments(info, 'nftRoute') ?? {}
      const params: QueryNftRouteArgs = {
        chain: (argsFromInfo.chain as Chain | undefined) ?? args.chain,
        senderAddress: (argsFromInfo.senderAddress as string) ?? args.senderAddress,
        nftTrades: (argsFromInfo.nftTrades as QueryNftRouteArgs['nftTrades']) ?? args.nftTrades,
        tokenTrades:
          (argsFromInfo.tokenTrades as QueryNftRouteArgs['tokenTrades']) ?? args.tokenTrades,
      }
      const { chain, senderAddress, nftTrades, tokenTrades } = params

      const requestContext = createErrorContext(
        'nftRoute',
        {
          chain,
          senderAddress,
          nftTradesCount: nftTrades?.length || 0,
          tokenTradesCount: tokenTrades?.length || 0,
        },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'nftRoute',
        async () => {
          try {
            if (!senderAddress) {
              getLogger().debug('nftRoute: Missing sender address', requestContext)
              return null
            }

            // Validate chain
            const validatedChain = chain
              ? AddressValidator.validateChainWithWarning(chain, 'nftRoute')
              : ChainEnum.Ethereum

            // ✅ 添加缓存检查
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'nftRoute',
              chain: validatedChain,
              senderAddress: senderAddress.toLowerCase(),
              nftTrades: nftTrades || [],
              tokenTrades: tokenTrades || [],
            })

            const cached =
              context.cacheDataSource.getCached<ResolversParentTypes['NftRouteResponse']>(cacheKey)
            if (cached) {
              getLogger().debug('nftRoute cache HIT', { ...requestContext, cacheKey })
              return cached
            }

            getLogger().debug('nftRoute cache MISS, generating NFT route', {
              ...requestContext,
              cacheKey,
            })

            // Validate inputs
            if (!nftTrades || nftTrades.length === 0) {
              getLogger().warn('nftRoute: No NFT trades provided', requestContext)
              return null
            }

            // Calculate total send amount from token trades
            let totalSendAmount = 0
            let sendCurrency: Currency = CurrencyEnum.Eth as Currency

            if (tokenTrades && tokenTrades.length > 0) {
              for (const trade of tokenTrades) {
                if (trade.tokenAmount) {
                  // TokenAmountInput has amount (string) and token (TokenInput)
                  const amountStr = trade.tokenAmount.amount || '0'
                  const amountValue = parseFloat(amountStr) || 0
                  if (!isNaN(amountValue) && isFinite(amountValue)) {
                    totalSendAmount += amountValue
                  }
                  // Currency is determined from token, default to ETH
                  sendCurrency = CurrencyEnum.Eth as Currency
                }
              }
            }

            // Build route array (NftTrade[]) according to schema
            const route: ResolversParentTypes['NftTrade'][] = nftTrades.map((trade, index) => {
              // Determine token type (ERC721 or ERC1155) - default to ERC721
              // NftStandard enum values: ERC721, ERC1155, NONCOMPLIANT
              const tokenType =
                trade.tokenType === 'ERC721' ||
                trade.tokenType === 'ERC1155' ||
                trade.tokenType === 'NONCOMPLIANT'
                  ? trade.tokenType
                  : 'ERC721'

              // NftMarketplace enum values: OPENSEA, LOOKSRARE, X2Y2, SUDOSWAP, FOUNDATION, NFTX, NFT20
              const marketplace =
                trade.marketplace && typeof trade.marketplace === 'string'
                  ? trade.marketplace.toUpperCase()
                  : 'OPENSEA'

              return {
                id: `nftTrade:${validatedChain}:${trade.contractAddress}:${trade.tokenId}:${index}`,
                contractAddress: trade.contractAddress,
                tokenId: trade.tokenId,
                tokenType: tokenType as NftStandard,
                marketplace: marketplace as NftMarketplace,
                amount: 1, // Default amount for ERC721, should be from trade if ERC1155
                __typename: GraphQLTypename.NftTrade,
              } as ResolversParentTypes['NftTrade']
            })

            // Build sendAmount (TokenAmount) according to schema
            // TokenAmount has id, value (string), and currency
            const sendAmount: ResolversParentTypes['TokenAmount'] = {
              id: `sendAmount:${validatedChain}:${senderAddress}:${getCurrentTimestamp()}`,
              value: totalSendAmount.toString(),
              currency: sendCurrency,
              __typename: GraphQLTypename.TokenAmount,
            } satisfies ResolversParentTypes['TokenAmount']

            // Calldata: 调用 Reservoir execute buy API 获取 NFT 购买 calldata；失败或未配置时使用占位 0x
            const reservoirResult = await getNftRouteCalldataFromReservoir(
              validatedChain,
              nftTrades.map((t) => ({
                contractAddress: t.contractAddress,
                tokenId: t.tokenId,
                amount: 1,
              })),
              senderAddress,
              totalSendAmount > 0 ? String(Math.floor(totalSendAmount * 1e18)) : undefined,
            )
            const calldata = reservoirResult?.calldata ?? '0x'
            const toAddress = reservoirResult?.toAddress ?? senderAddress

            const routeResponse: ResolversParentTypes['NftRouteResponse'] = {
              id: `nftRoute:${validatedChain}:${senderAddress}:${getCurrentTimestamp()}`,
              toAddress,
              calldata,
              sendAmount,
              route,
              __typename: GraphQLTypename.NftRouteResponse,
            } as ResolversParentTypes['NftRouteResponse']

            // ✅ 缓存结果
            context.cacheDataSource.setCached(
              cacheKey,
              routeResponse,
              context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
            )

            return routeResponse
          } catch (error) {
            logErrorWithContext('nftRoute', error, requestContext)
            return null
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('nftRoute', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
          operation: 'nftRoute' as const,
        })
        return null
      })
    },

    /**
     * Get NFT activity
     *
     * Fetches NFT activity events (transfers, sales, listings, etc.) for a specific chain.
     * Transforms NFT data into activity events with filtering and pagination support.
     *
     * ## Activity Types
     * - **TRANSFER**: NFT transfers between addresses
     * - **SALE**: NFT sales on marketplaces
     * - **LISTING**: NFT listings on marketplaces
     * - Other activity types based on NFT data
     *
     * ## Filtering Options
     * - **Address**: Filter by collection address
     * - **Token ID**: Filter by specific token ID
     * - **Activity Types**: Filter by activity type array
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localNfts.json) - transforms NFTs to activities
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS)
     * - Cache key includes chain, filter, after, first
     *
     * ## Activity Transformation
     * - Extracts transaction hash from NFT data
     * - Maps NFT fields to activity fields (fromAddress, toAddress, price, etc.)
     * - Sorts by timestamp descending (most recent first)
     *
     * ## Pagination
     * - Supports cursor-based pagination (after parameter)
     * - Returns GraphQL connection format
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query (defaults to Ethereum)
     * @param args.filter - Optional filter object (address, tokenId, activityTypes)
     * @param args.after - Optional cursor for pagination
     * @param args.first - Maximum number of activities to return (default: 20)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns GraphQL connection with edges and pageInfo
     *
     * @example
     * ```graphql
     * query {
     *   nftActivity(
     *     chain: ETHEREUM
     *     first: 50
     *     filter: {
     *       address: "0x..."
     *       activityTypes: [SALE, TRANSFER]
     *     }
     *   ) {
     *     edges {
     *       node {
     *         id
     *         type
     *         transactionHash
     *         price {
     *           value
     *           currency
     *         }
     *       }
     *     }
     *   }
     * }
     * ```
     */
    nftActivity: async (
      _: ResolversParentTypes['Query'],
      args: QueryNftActivityArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftActivityConnection']> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<ResolversParentTypes['NftActivityConnection']>(
        info,
        context.cacheDataSource,
        _,
      )
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return createEmptyConnection<ResolversParentTypes['NftActivity']>()
      }
      const argsFromInfo = extractFieldArguments(info, 'nftActivity') ?? {}
      const params: QueryNftActivityArgs = {
        chain: (argsFromInfo.chain as Chain | undefined) ?? args.chain,
        filter: (argsFromInfo.filter as QueryNftActivityArgs['filter']) ?? args.filter,
        after: (argsFromInfo.after as string | undefined) ?? args.after,
        first: (argsFromInfo.first as number | undefined) ?? args.first,
      }
      const { chain, filter, after, first } = params

      const requestContext = createErrorContext(
        'nftActivity',
        {
          chain,
          filter,
          after,
          first,
        },
        context.requestId || (`req_${getCurrentTimestamp()}` as string),
      )

      return measurePerformance(
        'nftActivity',
        async () => {
          try {
            // Validate chain
            const validatedChain = chain
              ? AddressValidator.validateChainWithWarning(chain, 'nftActivity')
              : ChainEnum.Ethereum

            // ✅ 添加缓存检查
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'nftActivity',
              chain: validatedChain,
              filter,
              after,
              first,
            })

            const cached = context.cacheDataSource.getCached<{
              pageInfo: {
                hasPreviousPage: boolean
                hasNextPage: boolean
                startCursor: string | null
                endCursor: string | null
              }
              edges: Array<{
                cursor: string
                node: ResolversParentTypes['NftActivity']
              }>
            }>(cacheKey)

            if (cached) {
              getLogger().debug('nftActivity cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.edges.length,
              })
              // Convert null cursors to undefined to match Maybe<string> type
              return {
                ...cached,
                pageInfo: normalizePageInfoCursors(cached.pageInfo),
              }
            }

            getLogger().debug('nftActivity cache MISS, fetching NFT activity', {
              ...requestContext,
              cacheKey,
            })

            // Fetch NFTs from local data source
            const { getLocalNftsByChain } = await import('../services/localDataService.js')
            const allNfts = getLocalNftsByChain(validatedChain)

            // Transform NFTs to activity events
            const activities: ResolversParentTypes['NftActivity'][] = []
            for (const nft of allNfts) {
              if (nft.transactionHash) {
                const activity: ResolversParentTypes['NftActivity'] = {
                  id: `nftActivity:${validatedChain}:${nft.transactionHash}:${nft.tokenId || ''}`,
                  address: nft.collection?.address || nft.collectionAddress || '',
                  tokenId: nft.tokenId || undefined,
                  asset: nft.id
                    ? {
                        id: nft.id,
                        tokenId: nft.tokenId || '',
                        name: nft.name || undefined,
                        imageUrl:
                          nft.imageUrl ||
                          (typeof nft.image === 'object' && nft.image !== null && 'url' in nft.image
                            ? nft.image.url
                            : undefined) ||
                          (typeof nft.image === 'string' ? nft.image : undefined) ||
                          undefined,
                        __typename: GraphQLTypename.NftAsset,
                      }
                    : undefined,
                  type: nft.activityType || 'TRANSFER',
                  marketplace: nft.marketplace || undefined,
                  fromAddress: nft.fromAddress || nft.owner || '',
                  toAddress: nft.ownerAddress || nft.owner || undefined,
                  transactionHash: nft.transactionHash || undefined,
                  price: nft.price
                    ? {
                        id: `price_${nft.id}_${getCurrentTimestamp()}`,
                        value:
                          typeof nft.price === 'number'
                            ? nft.price
                            : parseFloat(String(nft.price || 0)),
                        currency: CurrencyEnum.Eth as Currency,
                        __typename: GraphQLTypename.Amount,
                      }
                    : undefined,
                  quantity: nft.quantity || 1,
                  timestamp: nft.timestamp || getCurrentUnixTimestamp(),
                  __typename: GraphQLTypename.NftActivity,
                } as ResolversParentTypes['NftActivity']

                // Apply filters
                if (filter) {
                  if (
                    filter.address &&
                    activity.address.toLowerCase() !== filter.address.toLowerCase()
                  ) {
                    continue
                  }
                  if (filter.tokenId && activity.tokenId !== filter.tokenId) {
                    continue
                  }
                  if (
                    filter.activityTypes &&
                    filter.activityTypes.length > 0 &&
                    !filter.activityTypes.includes(activity.type)
                  ) {
                    continue
                  }
                }

                activities.push(activity)
              }
            }

            // Apply filters using centralized filter function
            const nftActivityFilter: NftActivityFilter | null | undefined = filter
            const filteredActivities = applyNftActivityFilter(activities, nftActivityFilter, {
              ...requestContext,
              operation: 'nftActivity',
            })

            // Sort by timestamp descending (most recent first)
            filteredActivities.sort((a, b) => b.timestamp - a.timestamp)

            // Limit result size and apply pagination using utility function
            const limitedActivities = limitQueryResultSize(filteredActivities, 5000, 'nftActivity')
            const paginationArgs: PaginationArgs = { after, first }
            const result: Connection<ResolversParentTypes['NftActivity']> = createConnection(
              limitedActivities,
              paginationArgs,
            )

            // ✅ 缓存结果
            context.cacheDataSource.setCached(
              cacheKey,
              result,
              context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
            )

            return result
          } catch (error) {
            logErrorWithContext('nftActivity', error, requestContext)
            return createEmptyConnection<ResolversParentTypes['NftActivity']>()
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('nftActivity', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp()}` as string),
          operation: 'nftActivity' as const,
        })
        return createEmptyConnection<ResolversParentTypes['NftActivity']>()
      })
    },

    /**
     * Get NFT collection balances for an owner
     *
     * Fetches NFT collection balances (count of NFTs per collection) for a specific owner address.
     * Groups NFTs by collection and calculates balance (count) for each collection.
     *
     * ## Balance Calculation
     * - Groups NFTs by collection ID/address
     * - Calculates count of NFTs per collection
     * - Returns collection metadata with balance count
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localNfts.json) - filters by owner address
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS)
     * - Cache key includes chain, ownerAddress, after, first
     *
     * ## Collection Grouping
     * - Uses collection ID or collectionAddress for grouping
     * - Increments balance for each NFT in the collection
     * - Handles missing collection data gracefully
     *
     * ## Pagination
     * - Supports cursor-based pagination (after parameter)
     * - Supports forward/backward pagination (first/last)
     * - Returns GraphQL connection format
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query (defaults to Ethereum)
     * @param args.ownerAddress - Owner address to query (required)
     * @param args.after - Optional cursor for forward pagination
     * @param args.first - Maximum number of balances to return (forward pagination)
     * @param args.before - Optional cursor for backward pagination
     * @param args.last - Maximum number of balances to return (backward pagination)
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns GraphQL connection with edges and pageInfo
     *
     * @example
     * ```graphql
     * query {
     *   nftCollectionBalances(
     *     chain: ETHEREUM
     *     ownerAddress: "0x..."
     *     first: 20
     *   ) {
     *     edges {
     *       node {
     *         collection {
     *           id
     *           name
     *         }
     *         balance
     *       }
     *     }
     *   }
     * }
     * ```
     */
    nftCollectionBalances: async (
      _: ResolversParentTypes['Query'],
      args: QueryNftCollectionBalancesArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftCollectionBalanceConnection']> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        ResolversParentTypes['NftCollectionBalanceConnection']
      >(info, context.cacheDataSource, _)
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return createEmptyConnection<ResolversParentTypes['NftCollectionBalance']>()
      }
      const argsFromInfo = extractFieldArguments(info, 'nftCollectionBalances') ?? {}
      const params: QueryNftCollectionBalancesArgs = {
        chain: (argsFromInfo.chain as Chain | undefined) ?? args.chain,
        ownerAddress: (argsFromInfo.ownerAddress as string) ?? args.ownerAddress,
        after: (argsFromInfo.after as string | undefined) ?? args.after,
        first: (argsFromInfo.first as number | undefined) ?? args.first,
        before: (argsFromInfo.before as string | undefined) ?? args.before,
        last: (argsFromInfo.last as number | undefined) ?? args.last,
      }
      const { chain, ownerAddress, after, first, before, last } = params

      const requestContext = createErrorContext(
        'nftCollectionBalances',
        {
          chain,
          ownerAddress,
          after,
          first,
          before,
          last,
        },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'nftCollectionBalances',
        async () => {
          try {
            if (!ownerAddress) {
              getLogger().debug('nftCollectionBalances: Missing owner address', requestContext)
              return createEmptyConnection<ResolversParentTypes['NftCollectionBalance']>()
            }

            // Validate chain
            const validatedChain = chain
              ? AddressValidator.validateChainWithWarning(chain, 'nftCollectionBalances')
              : ChainEnum.Ethereum

            // ✅ 添加缓存检查
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'nftCollectionBalances',
              chain: validatedChain,
              ownerAddress: ownerAddress.toLowerCase(),
              after,
              first,
            })

            const cached = context.cacheDataSource.getCached<{
              pageInfo: {
                hasPreviousPage: boolean
                hasNextPage: boolean
                startCursor: string | null
                endCursor: string | null
              }
              edges: Array<{
                cursor: string
                node: ResolversParentTypes['NftCollectionBalance']
              }>
            }>(cacheKey)

            if (cached) {
              getLogger().debug('nftCollectionBalances cache HIT', {
                ...requestContext,
                cacheKey,
                count: cached.edges.length,
              })
              return {
                ...cached,
                pageInfo: {
                  ...cached.pageInfo,
                  startCursor: cached.pageInfo.startCursor ?? undefined,
                  endCursor: cached.pageInfo.endCursor ?? undefined,
                },
              } as ResolversParentTypes['NftCollectionBalanceConnection']
            }

            getLogger().debug('nftCollectionBalances cache MISS, fetching collection balances', {
              ...requestContext,
              cacheKey,
            })

            // Fetch NFTs from local data source and create index for performance
            const { getLocalNftsByChain } = await import('../services/localDataService.js')
            let allNfts = getLocalNftsByChain(validatedChain)

            // Limit result size to prevent memory issues
            allNfts = limitQueryResultSize(allNfts, 10000, 'nftCollectionBalances')

            // Use index for faster owner lookup
            const nftIndex: NftIndex = createNftIndex(allNfts)
            const ownerNfts = getNftsByOwner(nftIndex, ownerAddress.toLowerCase())

            // Group by collection
            const collectionMap = new Map<
              string,
              {
                collection: ResolversParentTypes['NftCollection']
                balance: number
              }
            >()

            for (const nft of ownerNfts) {
              const collectionId = nft.collection?.id || nft.collectionAddress || ''
              if (!collectionMap.has(collectionId)) {
                collectionMap.set(collectionId, {
                  collection: {
                    id: nft.collection?.id || `${validatedChain}:${collectionId}`,
                    collectionId: nft.collection?.id || collectionId,
                    name: nft.collection?.name || undefined,
                    imageUrl: nft.collection?.imageUrl || undefined,
                    __typename: GraphQLTypename.NftCollection,
                  } as ResolversParentTypes['NftCollection'],
                  balance: 1,
                })
              } else {
                const entry = collectionMap.get(collectionId)!
                entry.balance += 1
              }
            }

            // Convert to array and transform to NftCollectionBalance format
            const balances = Array.from(collectionMap.values())
            const collectionBalances = balances.map((entry) => {
              const collectionId = entry.collection.collectionId || ''
              const collectionAddress = entry.collection.nftContracts?.[0]?.address || collectionId
              const collectionName = entry.collection.name || 'Unknown Collection'

              // Build logoImage (Image type) if available
              let logoImage: ResolversParentTypes['Image'] | undefined = undefined
              if (entry.collection.image) {
                logoImage = {
                  id: entry.collection.image.id || `image:${collectionId}`,
                  url: entry.collection.image.url || entry.collection.imageUrl || undefined,
                  __typename: GraphQLTypename.Image,
                } as ResolversParentTypes['Image']
              } else if (entry.collection.imageUrl) {
                logoImage = {
                  id: `image:${collectionId}`,
                  url: entry.collection.imageUrl,
                  __typename: GraphQLTypename.Image,
                } as ResolversParentTypes['Image']
              }

              // Validate balance is a valid number
              const balance =
                typeof entry.balance === 'number' &&
                !isNaN(entry.balance) &&
                isFinite(entry.balance)
                  ? entry.balance
                  : 0

              return {
                id: `nftCollectionBalance:${validatedChain}:${ownerAddress}:${collectionId}`,
                address: collectionAddress,
                name: collectionName,
                logoImage,
                balance,
                __typename: GraphQLTypename.NftCollectionBalance,
              } as ResolversParentTypes['NftCollectionBalance']
            })

            // Apply pagination using utility function
            const paginationArgs: PaginationArgs = { after, first, before, last }
            const result: Connection<ResolversParentTypes['NftCollectionBalance']> =
              createConnection(collectionBalances, paginationArgs)

            // ✅ 缓存结果
            context.cacheDataSource.setCached(
              cacheKey,
              result,
              context.cacheDataSource.CACHE_TTL.NFT_COLLECTIONS,
            )

            return result
          } catch (error) {
            logErrorWithContext('nftCollectionBalances', error, requestContext)
            return createEmptyConnection<ResolversParentTypes['NftCollectionBalance']>()
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('nftCollectionBalances', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
          operation: 'nftCollectionBalances' as const,
        })
        return createEmptyConnection<ResolversParentTypes['NftCollectionBalance']>()
      })
    },

    /**
     * Get transaction notification by hash
     *
     * Fetches transaction notification data for a specific transaction hash.
     * Used for tracking transaction status and sending push notifications.
     *
     * ## Notification Structure
     * - **Hash**: Transaction hash for identification
     * - **Push**: Array of push notification data (currently empty, placeholder)
     * - **Chain**: Blockchain where transaction occurred
     *
     * ## Data Source Priority
     * 1. Memory cache (Layer2) - checked first
     * 2. Local data source (localTransactions.json) - finds transaction by hash
     * 3. Basic notification structure - if transaction not found
     *
     * ## Caching
     * - Cache TTL: 1 hour (context.cacheDataSource.CACHE_TTL.TRANSACTIONS)
     * - Cache key includes chain, address, transactionHash, isBridging
     * - Both found and not-found results are cached
     *
     * ## Bridging Support
     * - Supports `isBridging` flag for cross-chain transactions
     * - Cache key includes bridging status
     *
     * @param _ - Query root (unused)
     * @param args - Query arguments
     * @param args.chain - The blockchain to query (required)
     * @param args.address - Optional address filter
     * @param args.transactionHash - Transaction hash to query (required)
     * @param args.isBridging - Optional flag for bridging transactions
     * @param context - Apollo Server context
     * @param info - GraphQL resolve info (optional)
     * @returns TransactionNotification object, or null if not found
     *
     * @example
     * ```graphql
     * query {
     *   transactionNotification(
     *     chain: ETHEREUM
     *     transactionHash: "0x..."
     *     isBridging: false
     *   ) {
     *     id
     *     hash
     *     push
     *   }
     * }
     * ```
     */
    transactionNotification: async (
      _: ResolversParentTypes['Query'],
      args: QueryTransactionNotificationArgs,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['TransactionNotification'] | null> => {
      if (!info) {
        throw new Error('GraphQLResolveInfo object is required')
      }
      const cached = getCachedForResolvedField<
        ResolversParentTypes['TransactionNotification'] | null
      >(info, context.cacheDataSource, _)
      if (cached != null) {
        return cached
      }
      if (shouldShortCircuitQueryField(info)) {
        return null
      }
      const argsFromInfo = extractFieldArguments(info, 'transactionNotification') ?? {}
      const params: QueryTransactionNotificationArgs = {
        chain: (argsFromInfo.chain as Chain) ?? args.chain,
        address: (argsFromInfo.address as string) ?? args.address,
        transactionHash: (argsFromInfo.transactionHash as string) ?? args.transactionHash,
        isBridging: (argsFromInfo.isBridging as boolean | undefined) ?? args.isBridging,
      }
      const { chain, address, transactionHash, isBridging } = params

      const requestContext = createErrorContext(
        'transactionNotification',
        {
          chain,
          address,
          transactionHash,
          isBridging,
        },
        context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
      )

      return measurePerformance(
        'transactionNotification',
        async () => {
          try {
            if (!transactionHash) {
              getLogger().debug('transactionNotification: Missing transaction hash', requestContext)
              return null
            }

            // Validate chain
            const validatedChain = AddressValidator.validateChainWithWarning(
              chain,
              'transactionNotification',
            )

            // ✅ 添加缓存检查
            const cacheKey = context.cacheDataSource.CacheKeys.query({
              field: 'transactionNotification',
              chain: validatedChain,
              address: address?.toLowerCase() || '',
              transactionHash: transactionHash.toLowerCase(),
              isBridging: isBridging || false,
            })

            const cached = context.cacheDataSource.getCached<{
              id: string
              hash: string
              push: Array<ResolversParentTypes['PushNotification']>
            }>(cacheKey)
            if (cached) {
              getLogger().debug('transactionNotification cache HIT', {
                ...requestContext,
                cacheKey,
              })
              return {
                ...cached,
                push: cached.push as Array<ResolversParentTypes['PushNotification']>,
              } as ResolversParentTypes['TransactionNotification']
            }

            getLogger().debug(
              'transactionNotification cache MISS, fetching transaction notification',
              { ...requestContext, cacheKey },
            )

            // Try to fetch transaction from local data source
            const { getLocalTransactionsByChain } = await import('../services/localDataService.js')
            const localTransactions = getLocalTransactionsByChain(validatedChain)

            const transaction = localTransactions.find((tx) => {
              const txHash = tx.hash || tx.transactionHash || ''
              return txHash.toLowerCase() === transactionHash.toLowerCase()
            })

            if (transaction) {
              // Schema: address is required — only return notification if transaction involves this address
              const normalizedAddress = (address ?? '').trim().toLowerCase()
              if (normalizedAddress) {
                const txAccount = (
                  transaction.account ??
                  transaction.sender ??
                  transaction.from ??
                  ''
                )
                  .toString()
                  .toLowerCase()
                if (txAccount && txAccount !== normalizedAddress) {
                  getLogger().debug(
                    'transactionNotification: transaction does not involve address',
                    { ...requestContext, address: normalizedAddress, txAccount },
                  )
                  return null
                }
              }

              // isBridging: only return notification when tx involves a token with bridgeInfo (tokenlist.json / bridgeNotificationService)
              if (isBridging === true) {
                const { isTransactionBridgingRelevant } = await import(
                  '../../services/bridgeNotificationService.js'
                )
                if (!(await isTransactionBridgingRelevant(validatedChain, transaction))) {
                  getLogger().debug(
                    'transactionNotification: isBridging true but tx not bridging-relevant',
                    requestContext,
                  )
                  return null
                }
              }

              const canonicalHash = (
                transaction.hash ??
                transaction.transactionHash ??
                transactionHash
              ).toString()
              const pushItem = buildTransactionNotificationPush(
                canonicalHash,
                (address ?? '').trim(),
                isBridging === true ? 'bridge' : 'transaction',
              )
              const notification: ResolversParentTypes['TransactionNotification'] = {
                id: `transactionNotification:${validatedChain}:${canonicalHash.toLowerCase()}`,
                hash: canonicalHash,
                push: [pushItem],
                __typename: GraphQLTypename.TransactionNotification,
              } as ResolversParentTypes['TransactionNotification']

              // ✅ 缓存结果
              context.cacheDataSource.setCached(
                cacheKey,
                notification,
                context.cacheDataSource.CACHE_TTL.TRANSACTIONS,
              )

              return notification
            }

            // Not in local data: when isBridging true we cannot verify bridging, return null; otherwise basic notification
            if (isBridging === true) {
              getLogger().debug(
                'transactionNotification: isBridging true but tx not in local data',
                requestContext,
              )
              return null
            }

            const pushItem = buildTransactionNotificationPush(
              transactionHash,
              (address ?? '').trim(),
              'transaction',
            )
            const notification: ResolversParentTypes['TransactionNotification'] = {
              id: `transactionNotification:${validatedChain}:${transactionHash.toLowerCase()}`,
              hash: transactionHash,
              push: [pushItem],
              __typename: GraphQLTypename.TransactionNotification,
            } as ResolversParentTypes['TransactionNotification']

            // ✅ 缓存结果
            context.cacheDataSource.setCached(
              cacheKey,
              notification,
              context.cacheDataSource.CACHE_TTL.TRANSACTIONS,
            )

            return notification
          } catch (error) {
            logErrorWithContext('transactionNotification', error, requestContext)
            return null
          }
        },
        requestContext,
      ).catch((error: unknown) => {
        logErrorWithContext('transactionNotification', error, {
          ...requestContext,
          requestId: context.requestId || (`req_${getCurrentTimestamp().toString()}` as string),
          operation: 'transactionNotification' as const,
        })
        return null
      })
    },

    /** 子图数据合并返回：volumeMainnetSubgraphData + crvusdMainnetSubgraphData（统一数据源） */
    subgraphDataSources: (
      _: unknown,
      __: unknown,
      context: GraphQLContext,
    ): Record<string, unknown> | null => {
      const u = context.unifiedDataSourceStructure
      if (!u?.volumeMainnetSubgraphData && !u?.crvusdMainnetSubgraphData) {
        return null
      }
      return {
        volumeMainnetSubgraphData: u.volumeMainnetSubgraphData ?? null,
        crvusdMainnetSubgraphData: u.crvusdMainnetSubgraphData ?? null,
      }
    },

    // Quote service pool queries (uses GET_POOLS_FOR_PAIR_QUERY and GET_V2_PAIRS_FOR_PAIR_QUERY)
  },
}

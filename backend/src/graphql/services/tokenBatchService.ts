/**
 * Token Batch Service
 *
 * 专门服务 token(chain: Chain!, address: String): Token 查询
 * 仅服务于 QueryResolver.token，返回类型与 token resolver 期望的 Token | null 一致
 *
 * ## 职责
 * - 完全匹配 GraphQL schema: token(chain: Chain!, address: String): Token
 * - 单 Token 或批量 Token 查询（batchQueryTokensSimple 返回 Token[]，供 token 取 [0]）
 * - 多层缓存支持（Memory + Redis）
 * - 类型安全：batchQueryTokensSimple 返回 Array<Token | null>，与调用方一致
 *
 * ## 类型一致性
 * - 输入：TokenQueryInput（chain + address）
 * - batchQueryTokensSimple 输出：Array<ResolversParentTypes['Token'] | null>
 * - token resolver 使用 tokenResults[0]，类型为 Token | null
 *
 * ## 调用方
 * - QueryResolver.token（主要）
 * - tokensService 内部复用 batchQueryTokensSimple 实现批量查询
 * - quoteService.blockchain、batchQuery.ts
 *
 * @module tokenBatchService
 * @see {@link ../schema.ts} GraphQL schema 定义
 * @see {@link ../resolvers/QueryResolver.ts} token resolver
 */

import type { Chain } from '../../types/chain.js'
import { GraphQLTypename, TokenStandard } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId } from '../client.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { CACHE_TTL, getCached, hasCached, setCached } from '../utils/graphQLcache.js'
import { AddressValidator, resolveGraphqlChainFromTokenFields } from '../utils/validation.js'
import { finalizeGraphQLTokenParent } from './graphqlNativeTokenDisplay.js'

/**
 * Token 查询输入参数（完全匹配 schema）
 */
export interface TokenQueryInput {
  /** Token 的链（必需，匹配 schema: chain: Chain!） */
  chain: Chain
  /** Token 的地址（可选，匹配 schema: address: String） */
  address?: string | null
  /** 请求上下文（用于日志） */
  context?: Record<string, unknown>
}

/**
 * Token 批量查询选项
 */
export interface TokenBatchQueryOptions {
  /** 是否启用缓存 */
  enableCache?: boolean
  /** 缓存 TTL（毫秒） */
  cacheTTL?: number
  /** 批处理大小 */
  batchSize?: number
  /** 并发数 */
  concurrency?: number
  /** 是否使用完整查询 */
  useFullQuery?: boolean
  /** 请求上下文（用于日志） */
  context?: Record<string, unknown>
}

/**
 * Token 批量查询结果
 */
export interface TokenBatchResult {
  /** Token 数据（如果查询成功） */
  token: ResolversParentTypes['Token'] | null
  /** 对应的查询输入 */
  input: TokenQueryInput
  /** 是否来自缓存 */
  fromCache?: boolean
  /** 错误信息（如果查询失败） */
  error?: string
}

/** Coalesce concurrent Query.token / batch lookups for the same chain+address (native variants share CacheKeys.token). */
const singleTokenInflight = new Map<string, Promise<TokenBatchResult>>()

/**
 * 批量查询多个 Token 数据
 *
 * ✅ 完全匹配 GraphQL schema 类型：
 * - 输入：TokenQueryInput[]（包含 chain + address）
 * - 输出：TokenBatchResult[]（与输入一一对应）
 * - 返回类型：Token | null（与 schema 完全一致）
 *
 * @param queries - Token 查询参数数组（完全匹配 schema 定义）
 * @param options - 查询选项
 * @returns Token 批量查询结果数组（与输入一一对应）
 */
export async function batchQueryTokens(
  queries: TokenQueryInput[],
  options: TokenBatchQueryOptions = {},
): Promise<TokenBatchResult[]> {
  const {
    enableCache = true,
    cacheTTL = CACHE_TTL.TOKEN,
    batchSize = 50,
    concurrency = 5,
    useFullQuery = true,
    context = {},
  } = options

  if (queries.length === 0) {
    getLogger().debug('batchQueryTokens: Empty queries array', context)
    return []
  }

  // ✅ 验证和规范化 queries
  const validatedQueries: TokenQueryInput[] = []
  for (const query of queries) {
    try {
      const validatedChain = AddressValidator.validateChain(query.chain, 'chain')

      // ✅ 处理原生代币。先解析为 Currency，再按 isNativeCurrency 精准分支。
      const currency = currencyFromChainAndAddress(validatedChain, query.address ?? undefined)
      const isNativeToken = !query.address || (currency !== null && isNativeCurrency(currency))

      // ✅ 规范化地址
      let validatedAddress: string | undefined = undefined
      if (!isNativeToken && query.address) {
        const normalizedAddress =
          AddressValidator.normalizeToken(validatedChain, query.address) ||
          AddressValidator.normalizeNative(validatedChain, query.address)
        if (normalizedAddress) {
          validatedAddress = AddressValidator.isSolana(validatedChain)
            ? normalizedAddress
            : normalizedAddress.toLowerCase()
        }
      }

      validatedQueries.push({
        ...query,
        chain: validatedChain,
        address: validatedAddress,
      })
    } catch (error) {
      getLogger().debug('batchQueryTokens: Validation error, skipping', {
        ...context,
        ...query.context,
        chain: query.chain,
        address: query.address,
        error: error instanceof Error ? error.message : String(error),
      })
      continue
    }
  }

  if (validatedQueries.length === 0) {
    getLogger().debug('batchQueryTokens: No valid queries after validation', {
      ...context,
      inputCount: queries.length,
    })
    return queries.map((query) => ({
      token: null,
      input: query,
      error: 'Invalid query input',
    }))
  }

  // ✅ 去重 queries：避免重复查询相同的 token
  const seenQueries = new Map<string, TokenQueryInput>()
  const uniqueQueries: TokenQueryInput[] = []

  for (const query of validatedQueries) {
    const addr = query.address ?? ''
    const key = `${query.chain}:${
      AddressValidator.isSolana(query.chain)
        ? addr
        : typeof addr === 'string'
        ? addr.toLowerCase()
        : addr
    }`
    if (!seenQueries.has(key)) {
      seenQueries.set(key, query)
      uniqueQueries.push(query)
    }
  }

  // ✅ 批量查询 Tokens（实现批处理和并发控制）
  // 1. 将 queries 分成多个批次（batchSize）
  const batches: Array<TokenQueryInput[]> = []
  for (let i = 0; i < uniqueQueries.length; i += batchSize) {
    batches.push(uniqueQueries.slice(i, i + batchSize))
  }

  // ✅ 只在有多个批次或查询数量较大时输出日志，减少日志噪音
  if (batches.length > 1 || uniqueQueries.length > 10) {
    getLogger().debug(
      'batchQueryTokens: Processing queries with batching and concurrency control',
      {
        ...context,
        totalQueries: uniqueQueries.length,
        batchSize,
        concurrency,
        totalBatches: batches.length,
      },
    )
  }

  // 2. 按并发数控制批次执行，保持结果顺序
  const resultArray: TokenBatchResult[] = []

  for (let i = 0; i < batches.length; i += concurrency) {
    const concurrentBatches = batches.slice(i, i + concurrency)

    // 并发执行多个批次
    const batchPromises = concurrentBatches.map(async (batch) => {
      const batchResults = await Promise.allSettled(
        batch.map(async (query) => {
          try {
            return await querySingleToken(query, {
              enableCache,
              cacheTTL,
              useFullQuery,
              context: { ...context, ...query.context },
            })
          } catch (error) {
            const tokenId = `${query.chain}:${query.address}`
            const errMsg = error instanceof Error ? error.message : String(error)
            getLogger().debug(`batchQueryTokens: Failed to query token: ${tokenId}`, {
              ...context,
              ...query.context,
              chain: query.chain,
              address: query.address,
              tokenId,
              error: errMsg,
            })
            return {
              token: null,
              input: query,
              error: error instanceof Error ? error.message : String(error),
            } as TokenBatchResult
          }
        }),
      )

      // 转换 PromiseSettledResult 为 TokenBatchResult
      return batchResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value
        } else {
          return {
            token: null,
            input: batch[index],
            error: result.reason instanceof Error ? result.reason.message : String(result.reason),
          } as TokenBatchResult
        }
      })
    })

    // 等待当前并发批次完成，并按顺序添加到结果数组
    const batchResults = await Promise.all(batchPromises)
    // 按批次顺序展平结果
    for (const batchResult of batchResults) {
      resultArray.push(...batchResult)
    }
  }

  // ✅ 构建结果映射（用于匹配原始输入顺序）
  const resultMap = new Map<string, TokenBatchResult>()
  resultArray.forEach((result) => {
    const query = result.input
    const addr = query.address ?? ''
    const key = `${query.chain}:${
      AddressValidator.isSolana(query.chain)
        ? addr
        : typeof addr === 'string'
        ? addr.toLowerCase()
        : addr
    }`
    resultMap.set(key, result)
  })

  // ✅ 返回结果，与原始输入顺序一致
  return validatedQueries.map((query) => {
    const addr = query.address ?? ''
    const key = `${query.chain}:${
      AddressValidator.isSolana(query.chain)
        ? addr
        : typeof addr === 'string'
        ? addr.toLowerCase()
        : addr
    }`
    const result = resultMap.get(key)
    if (result) {
      return result
    }
    return {
      token: null,
      input: query,
      error: 'Query failed',
    } as TokenBatchResult
  })
}

function finalizeTokenForGraphQL(
  chain: Chain,
  _address: string | null | undefined,
  token: ResolversParentTypes['Token'],
): ResolversParentTypes['Token'] {
  return finalizeGraphQLTokenParent(chain, token)
}

/**
 * 查询单个 Token 数据（同键并发合流）
 *
 * ✅ 完全匹配 token resolver 的逻辑：
 * - 优先级 1: 检查缓存（含负缓存，命中后继续尝试以应对数据源更新）
 * - 优先级 2: 从本地数据源获取并 cleanTokenData 后写入缓存
 *
 * @param query - Token 查询参数
 * @param options - 查询选项
 * @returns Token 查询结果
 */
async function querySingleToken(
  query: TokenQueryInput,
  options: {
    enableCache?: boolean
    cacheTTL?: number
    useFullQuery?: boolean
    context?: Record<string, unknown>
  },
): Promise<TokenBatchResult> {
  // 空地址 / 原生变体经 CacheKeys.token 收拢为同一键，保证 singleflight 与 Query 缓存一致
  const inflightKey = CacheKeys.token({ chain: query.chain, address: query.address ?? undefined })
  const inflight = singleTokenInflight.get(inflightKey)
  if (inflight) {
    return inflight
  }

  const promise = querySingleTokenImpl(query, options).finally(() => {
    singleTokenInflight.delete(inflightKey)
  })
  singleTokenInflight.set(inflightKey, promise)
  return promise
}

async function querySingleTokenImpl(
  query: TokenQueryInput,
  options: {
    enableCache?: boolean
    cacheTTL?: number
    useFullQuery?: boolean
    context?: Record<string, unknown>
  },
): Promise<TokenBatchResult> {
  const { enableCache = true, cacheTTL = CACHE_TTL.TOKEN, context = {} } = options
  const { chain, address } = query

  // ✅ 透传实际请求参数：前端传什么就用什么查、用什么做缓存键。先解析为 Currency，再按 isNativeCurrency 精准分支。
  const currency = currencyFromChainAndAddress(chain, address ?? undefined)
  const isNativeToken =
    !address ||
    (typeof address === 'string' && address.trim() === '') ||
    (currency !== null && isNativeCurrency(currency))
  // 原生（含空地址）与非原生一律用 CacheKeys.token；原生变体已对齐为 Token:CHAIN:
  const cacheKey = CacheKeys.token({ chain, address: address ?? undefined })
  if (isNativeToken && process.env.VERBOSE_LOGS === 'true') {
    getLogger().debug('batchQueryTokens: native token entity cache key', {
      ...context,
      chain,
      address,
      cacheKey,
      isNativeToken,
    })
  }

  // ✅ 检查缓存
  if (enableCache && hasCached(cacheKey)) {
    const cachedToken = getCached<ResolversParentTypes['Token'] | null>(cacheKey)
    if (cachedToken !== null && cachedToken !== undefined) {
      // ✅ 确保返回的 Token 始终包含 chain（与前端 TokenPromo 请求 token.chain 一致）
      const tokenWithChain = cachedToken.chain
        ? cachedToken
        : ({ ...cachedToken, chain } as ResolversParentTypes['Token'])
      // 缓存条目可能早于 _localData 引入：每次命中时挂上当前本地行，供 Token.feeData 读 buy/sell bps（避免长期命中旧结构无 FOT）
      let tokenOut = tokenWithChain
      try {
        const { getLocalTokenForLookup } = await import('./localDataService.js')
        const freshLocal = getLocalTokenForLookup(chain, address ?? undefined)
        if (freshLocal) {
          tokenOut = { ...tokenWithChain, _localData: freshLocal } as ResolversParentTypes['Token']
        }
      } catch {
        // 非关键：无本地行时仍返回缓存 Token
      }
      getLogger().debug('batchQueryTokens: cache HIT', {
        ...context,
        chain,
        address,
        cacheKey,
        tokenId: tokenOut.id,
      })
      return {
        token: finalizeTokenForGraphQL(chain, address, tokenOut),
        input: query,
        fromCache: true,
      }
    } else if (cachedToken === null) {
      // Negative cache: respect prior miss within TTL (production-aligned; backfill may update local data separately).
      getLogger().debug('batchQueryTokens: cache HIT (negative cache)', {
        ...context,
        chain,
        address,
        cacheKey,
      })
      return {
        token: null,
        input: query,
        fromCache: true,
      }
    }
  }

  // ✅ 直接使用本地数据源，不使用 subgraph
  // 注意：不再调用 batchQuery.ts 的 querySingleToken，因为它会调用 batchQueryTokensSimple，形成循环
  try {
    const { getLocalTokenForLookup } = await import('./localDataService.js')
    const { cleanTokenData } = await import('../utils/cleanup.js')

    const lowerAddress =
      address && typeof address === 'string'
        ? AddressValidator.isSolana(chain)
          ? address
          : address.toLowerCase()
        : address ?? ''

    const localToken = getLocalTokenForLookup(chain, address)

    if (!localToken) {
      // ✅ 添加详细的调试信息，帮助定位问题
      // 检查数据源中是否有该链的 token，以及地址是否匹配
      const { getLocalTokens } = await import('./localDataService.js')
      const allTokens = getLocalTokens()
      const chainId = Number(getChainId(chain)) // ✅ 确保转换为 number 类型，与 localDataService.ts 保持一致
      const tokensForChain = allTokens.filter((t) => {
        // Prefer chainId; otherwise coerce GraphQL/local chain field to enum then getChainId.
        // Dirty local rows (e.g. chain: "MONAD_TESTNET") must not throw and abort Query.token.
        if (t.chainId != null && Number.isFinite(Number(t.chainId))) {
          return Number(t.chainId) === chainId
        }
        try {
          const resolved = resolveGraphqlChainFromTokenFields(t.chain, t.chainId)
          return resolved != null && Number(getChainId(resolved)) === chainId
        } catch {
          return false
        }
      })

      // ✅ 检查是否有相似的地址（可能是地址格式问题），空地址时跳过
      const similarAddresses = lowerAddress
        ? tokensForChain
            .map((t) => t.address?.toLowerCase())
            .filter(
              (addr): addr is string =>
                !!addr &&
                (addr.includes(lowerAddress.slice(-8)) || lowerAddress.includes(addr.slice(-8))),
            )
            .slice(0, 3)
        : []

      // ✅ 输出详细调试信息（仅在详细日志模式或开发环境）
      if (process.env.VERBOSE_LOGS === 'true' || process.env.NODE_ENV === 'development') {
        getLogger().debug('batchQueryTokens: No token data found in local data source', {
          ...context,
          chain,
          address,
          lowerAddress,
          chainId,
          totalTokensInDataSource: allTokens.length,
          tokensForChain: tokensForChain.length,
          // 显示前 5 个该链的 token 地址，帮助调试
          sampleTokenAddresses: tokensForChain
            .slice(0, 5)
            .map((t) => ({
              address: t.address?.toLowerCase(),
              id: t.id,
              chain: t.chain,
              chainId: t.chainId,
            }))
            .filter((t) => t.address),
          // 显示相似的地址，可能是地址格式问题
          similarAddresses,
          isNative: (() => {
            const c = currencyFromChainAndAddress(chain, address)
            return c !== null && isNativeCurrency(c)
          })(),
        })
      }
      // ✅ 开发环境自动补齐：异步跑已有脚本 addTokenToLocalTokens（见 localDataBackfillOnMiss.ts）
      if (!isNativeToken) {
        const { scheduleLocalDataBackfillOnTokenMiss } = await import(
          '../../services/localDataBackfillOnMiss.js'
        )
        scheduleLocalDataBackfillOnTokenMiss(chain, address)
      }
      // ✅ 缓存 null 结果（负缓存，写前检查避免覆盖已有有效 token）
      if (enableCache && !hasCached(cacheKey)) {
        setCached(cacheKey, null, cacheTTL)
      }
      return {
        token: null,
        input: query,
        error: 'Token not found in local data source',
      }
    }

    // ✅ 转换为 TokenReference 格式用于 cleanTokenData
    const tokenRef = {
      id: localToken.id || `${chain}:${lowerAddress}`,
      address: localToken.address || lowerAddress,
      chain,
      symbol: localToken.symbol,
      name: localToken.name,
      decimals: localToken.decimals,
    }

    // ✅ 使用 cleanTokenData 清理和转换 token 数据
    const cleanedToken = cleanTokenData(localToken, chain, tokenRef)

    if (!cleanedToken) {
      getLogger().debug('batchQueryTokens: Failed to clean token data', {
        ...context,
        chain,
        address,
        lowerAddress,
      })
      if (enableCache && !hasCached(cacheKey)) {
        setCached(cacheKey, null, cacheTTL)
      }
      return {
        token: null,
        input: query,
        error: 'Failed to clean token data',
      }
    }

    // ✅ 转换为 GraphQL schema 格式（完全匹配 Token 类型）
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
    //   ...
    // }
    // ✅ 原生代币返回 TokenStandard.Native ('NATIVE')，与前端 token.address === TokenStandard.Native 一致；非原生用规范化地址
    // Native token returns TokenStandard.Native so frontend gqlTokenToCurrency works; Trading API 仍使用 0x0000
    const addressForSchema: string | undefined = isNativeToken
      ? TokenStandard.Native
      : cleanedToken.address || lowerAddress || undefined
    const token: ResolversParentTypes['Token'] = finalizeTokenForGraphQL(chain, address, {
      ...cleanedToken,
      __typename: GraphQLTypename.Token as const,
      id: cleanedToken.id || `${chain}:${lowerAddress}`,
      chain,
      address: addressForSchema, // ✅ Schema: address: String (可选)，原生为 TokenStandard.Native
      symbol: cleanedToken.symbol || undefined, // ✅ Schema: symbol: String (可选)
      name: cleanedToken.name || undefined, // ✅ Schema: name: String (可选)
      decimals: cleanedToken.decimals ?? 18, // ✅ Schema: decimals: Int (可选，默认 18)
      // standard 字段由 TokenResolver.standard 解析
      // project 和 market 字段由相应的 resolver 解析
      // Include _localData for resolver access
      _localData: localToken,
    } as ResolversParentTypes['Token'])

    // ✅ 缓存结果（写前检查，避免并发下重复写入/覆盖已有更完整的数据）
    if (enableCache && !hasCached(cacheKey)) {
      setCached(cacheKey, token, cacheTTL)
    }

    return {
      token,
      input: query,
      fromCache: false,
    }
  } catch (error) {
    getLogger().error('batchQueryTokens: Error fetching token data', {
      ...context,
      chain,
      address,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return {
      token: null,
      input: query,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

/**
 * 批量查询 Tokens（简化版本，只返回 Token 数组）
 *
 * @param queries - Token 查询参数数组
 * @param options - 查询选项
 * @returns Token 数组（与输入一一对应，失败则为 null）
 */
export async function batchQueryTokensSimple(
  queries: TokenQueryInput[],
  options: TokenBatchQueryOptions = {},
): Promise<Array<ResolversParentTypes['Token'] | null>> {
  const results = await batchQueryTokens(queries, options)
  return results.map((result) => result.token)
}

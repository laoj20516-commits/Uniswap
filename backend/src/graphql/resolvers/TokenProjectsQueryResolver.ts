/**
 * Token Projects Query Resolver
 *
 * 严格对应 schema: tokenProjects(contracts: [ContractInput!]!): [TokenProject]
 * - 参数: args.contracts 为 QueryTokenProjectsArgs['contracts']，即 [ContractInput!]!
 * - 返回: [TokenProject]，即 TokenProjectsResolverResult（数组元素可为 null）
 *
 * 职责：缓存（Layer2 + Layer3）、调用 tokenProjectsService、对结果 tokens 去重后返回。
 *
 * @module TokenProjectsQueryResolver
 * @see {@link ../services/tokenProjectsService.ts} 唯一数据源
 */

import logger from '../../utils/logger.js'
import { setCached, CACHE_TTL } from '../utils/graphQLcache.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { AddressValidator } from '../utils/validation.js'
import { extractFieldArguments, shouldShortCircuitQueryField } from '../utils/extractFieldsFromInfo.js'
import { getCachedForResolvedField } from '../utils/resolveFieldCache.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { QueryTokenProjectsArgs } from '../../types/graphql.queries.js'
import type { GraphQLContext } from '../server.js'
import type { GraphQLResolveInfo } from 'graphql'
import type { ContractInput } from '../../types/graphql.inputs.js'
import { generateTimestamp } from '../../services/time-helpers/index.js'

/** Schema 返回类型 [TokenProject]：与 tokenProjects(...): [TokenProject] 一致 */
type TokenProjectsResolverResult = Array<ResolversParentTypes['TokenProject'] | null>

/**
 * Helper function to create error context for logging
 */
function createErrorContext(
  operation: string,
  params: Record<string, unknown>,
  requestId?: string
): Record<string, unknown> {
  return {
    operation,
    ...params,
    timestamp: generateTimestamp('unix') as number,
    requestId,
  }
}

/**
 * Helper function to log error with full context
 */
function logErrorWithContext(
  operation: string,
  error: unknown,
  context: Record<string, unknown>
): void {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const isValidationError = error instanceof AddressValidator.ValidationError

  if (isValidationError) {
    logger.debug(`${operation}: Validation error`, {
      ...context,
      error: errorMessage,
    })
  } else {
    logger.error(`${operation}: Error`, {
      ...context,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
    })
  }
}

/**
 * Helper function to measure performance
 */
async function measurePerformance<T>(
  operation: string,
  fn: () => Promise<T>,
  context: Record<string, unknown>
): Promise<T> {
  const startTime = Number(generateTimestamp('ms'))
  try {
    const result = await fn()
    const duration = Number(generateTimestamp('ms')) - startTime
    if (duration > 1000) {
      logger.debug(`${operation}: Slow operation`, {
        ...context,
        duration: `${duration}ms`,
      })
    }
    return result
  } catch (error) {
    const duration = Number(generateTimestamp('ms')) - startTime
    logErrorWithContext(operation, error, {
      ...context,
      duration: duration,
      requestId: context.requestId || (`req_${Number(generateTimestamp('unix'))}` as string),
    })
    throw error
  }
}

/**
 * 统一的多层缓存读取：先读 Layer2（cacheDataSource 内存），再读 Layer3（Redis）。
 * 与 getCachedForResolvedField 配合使用：首读由 getCachedForResolvedField 完成，未命中时用此函数做第二层（含 Redis）读取。
 * 与 QueryResolver.topV3Pools 一致：内存读取统一走 context.cacheDataSource.getCached。
 */
/**
 * 按 (chain, address) 去重 tokenProjects 内 tokens，避免前端 TokenOptions 出现重复 key。
 * 输入/输出类型均为 [TokenProject]（TokenProjectsResolverResult）。
 */
function deduplicateTokenProjectsTokens(
  projects: TokenProjectsResolverResult
): TokenProjectsResolverResult {
  const seenTokenKey = new Set<string>()
  return projects.map((project) => {
    if (!project?.tokens?.length) return project
    const tokens = project.tokens as Array<{ chain: string; address?: string | null }>
    const dedupedTokens = tokens.filter((t) => {
      const addr = (t?.address ?? '').toString().toLowerCase()
      const key = `${t?.chain ?? ''}:${addr}`
      if (seenTokenKey.has(key)) return false
      seenTokenKey.add(key)
      return true
    })
    return { ...project, tokens: dedupedTokens } as ResolversParentTypes['TokenProject']
  })
}

async function getTokenProjectsFromMultiLayerCache(
  cacheKey: string,
  context: GraphQLContext,
  logContext: Record<string, unknown>
): Promise<TokenProjectsResolverResult | null> {
  const memoryCached = context.cacheDataSource.getCached<TokenProjectsResolverResult>(cacheKey)
  if (memoryCached != null) {
    logger.debug('tokenProjects cache HIT (Layer2 - Memory)', {
      ...logContext,
      cacheKey,
      count: memoryCached.length,
    })
    return memoryCached
  }
  const { cacheGet } = await import('../utils/redis.js')
  const redisCached = await cacheGet<TokenProjectsResolverResult>(cacheKey)
  if (redisCached != null && Array.isArray(redisCached)) {
    logger.debug('tokenProjects cache HIT (Layer3 - Redis)', {
      ...logContext,
      cacheKey,
      count: redisCached.length,
    })
    const { getTTLByKeySync } = await import('../utils/CacheTTL.js')
    const memoryTTL = getTTLByKeySync(cacheKey)
    setCached(cacheKey, redisCached, memoryTTL)
    return redisCached
  }
  return null
}

/**
 * Token Projects Query Resolver
 *
 * Fetches token project data for multiple contracts across multiple chains.
 * Implements multi-layer caching and batch querying for optimal performance.
 *
 * @param _ - Query root (unused)
 * @param args - Query arguments containing contracts array
 * @param context - Apollo Server context
 * @param info - GraphQL resolve info (optional)
 * @returns Array of TokenProject objects (null values are filtered out to match schema: [TokenProject])
 *
 * @example
 * ```graphql
 * query {
 *   tokenProjects(contracts: [
 *     { chain: ETHEREUM, address: "0x..." }
 *     { chain: POLYGON, address: "0x..." }
 *   ]) {
 *     id
 *     name
 *     logo {
 *       url
 *     }
 *     tokens {
 *       id
 *       chain
 *       address
 *     }
 *   }
 * }
 * ```
 */
export async function tokenProjects(
  _: ResolversParentTypes['Query'],
  args: QueryTokenProjectsArgs,
  context: GraphQLContext,
  info?: GraphQLResolveInfo
): Promise<TokenProjectsResolverResult> {
  if (!info) {
    throw new Error('GraphQLResolveInfo object is required')
  }
  const cached = getCachedForResolvedField<TokenProjectsResolverResult>(info, context.cacheDataSource, _)
  if (cached != null) return deduplicateTokenProjectsTokens(cached)
  if (shouldShortCircuitQueryField(info)) return []
  const argsFromInfo = extractFieldArguments(info, 'tokenProjects') ?? {}
  const params: QueryTokenProjectsArgs = {
    contracts: (argsFromInfo.contracts as ContractInput[] | undefined) ?? args.contracts,
  }
  const { contracts } = params
  const requestContext = createErrorContext(
    'tokenProjects',
    {
      contractCount: contracts?.length || 0,
    },
    context.requestId || (`req_${Number(generateTimestamp('unix'))}` as string)
  )

  /** contracts: [ContractInput!]!，缺省时用 [] 以便缓存键一致 */
  const rawContractsForCache: QueryTokenProjectsArgs['contracts'] = (contracts ?? []) as QueryTokenProjectsArgs['contracts']
  const buildCacheKey = (): string => CacheKeys.tokenProjects({ contracts: rawContractsForCache })

  return await measurePerformance<TokenProjectsResolverResult>(
    'tokenProjects',
    async (): Promise<TokenProjectsResolverResult> => {
      try {
        const writeToMultiLayerCache = async (
          cacheKey: string,
          data: TokenProjectsResolverResult,
          ctx: Record<string, unknown>
        ): Promise<void> => {
          const { getTTLByKeySync, msToSeconds } = await import('../utils/CacheTTL.js')
          const memoryTTL = getTTLByKeySync(cacheKey)
          setCached(cacheKey, data, memoryTTL)
          const redisTTLSeconds = msToSeconds(CACHE_TTL.TOKEN_PROJECTS)
          const { cacheSet } = await import('../utils/redis.js')
          await cacheSet(cacheKey, data, redisTTLSeconds).catch((error) => {
            logger.debug('tokenProjects: Failed to cache in Redis (non-critical)', {
              ...ctx,
              cacheKey,
              error: error instanceof Error ? error.message : String(error),
            })
          })
        }

        const cacheKey = buildCacheKey()
        const cached = await getTokenProjectsFromMultiLayerCache(
          cacheKey,
          context,
          requestContext
        )
        if (cached != null) return deduplicateTokenProjectsTokens(cached)

        logger.debug('tokenProjects cache MISS, fetching project data', {
          ...requestContext,
          cacheKey,
        })

        const { queryTokenProjects } = await import('../services/tokenProjectsService.js')
        const validProjects = await queryTokenProjects(rawContractsForCache, {
          fallbackPopularIfEmpty: true,
          enableCache: true,
          cacheTTL: CACHE_TTL.TOKEN_PROJECT,
          batchSize: 50,
          concurrency: 5,
          context: requestContext,
        })

        await writeToMultiLayerCache(cacheKey, validProjects, requestContext)
        logger.debug('tokenProjects: Returning projects', {
          ...requestContext,
          projectCount: validProjects.length,
          projectsWithLogo: validProjects.filter((p) => p?.logo).length,
        })
        return deduplicateTokenProjectsTokens(validProjects)
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('tokenProjects', error, requestContext)
          return []
        }
        try {
          const cacheKey = buildCacheKey()
          const staleMemoryCache = context.cacheDataSource.getCached<TokenProjectsResolverResult>(cacheKey)
          if (staleMemoryCache != null && staleMemoryCache.length > 0) {
            logger.debug('tokenProjects: Returning stale cache data due to error', {
              ...requestContext,
              cacheKey,
              count: staleMemoryCache.length,
              error: error instanceof Error ? error.message : String(error),
            })
            return deduplicateTokenProjectsTokens(staleMemoryCache)
          }
        } catch {
          // ignore
        }
        return []
      }
    },
    requestContext
  ).catch((error: unknown) => {
    // ✅ 最外层错误处理：确保所有错误都被捕获并记录
    // 但只记录一次，避免重复日志
    const errorMessage = error instanceof Error ? error.message : String(error)
    const isValidationError = error instanceof AddressValidator.ValidationError

    if (isValidationError) {
      logger.debug('tokenProjects: Validation error (caught in outer catch)', {
        ...requestContext,
        error: errorMessage,
      })
    } else {
      logger.error('tokenProjects: Unhandled error (caught in outer catch)', {
        ...requestContext,
        error: errorMessage,
        stack: error instanceof Error ? error.stack : undefined,
      })
    }

    // ✅ 始终返回空数组，确保 GraphQL 查询不会失败
    return []
  })
}


/**
 * TokenProject Batch Service
 *
 * 专门处理 Token.project 字段的批量查询服务
 * 用于批量查询多个 Token 的 project 数据，优化性能
 *
 * ## 功能特性
 * - 批量查询多个 Token 的 project 字段
 * - 完全匹配 GraphQL schema: Token.project: TokenProject
 * - 跨多链并行查询
 * - 多层缓存支持（Memory + Redis）
 * - 类型安全：确保与 TokenProject 类型完全一致
 *
 * ## 类型一致性
 * - 输入：Token 信息数组（chain + address）
 * - 输出：TokenProject[]（完全匹配 schema）
 * - 与 Token.project resolver 返回类型一致
 *
 * ## 使用场景
 * - 批量预取 Token.project 数据
 * - 优化 GraphQL 查询性能
 * - 减少重复查询
 *
 * @module tokenProjectBatchService
 * @see {@link ../schema.ts} GraphQL schema 定义
 * @see {@link ../resolvers/Token_implements_IContract_Resolver.ts} Token.project resolver
 * @see {@link ./tokenProjectService.ts} 单个 TokenProject 数据获取
 * @see {@link ./localDataService.ts} 列表合并 = 元数据为主；行情走 tokenMarketService
 */

import type { Chain } from '../../types/chain.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import { Currency, GraphQLTypename, type Maybe } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { resolveClientLogoUrl } from '../../utils/logoUrl.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync } from '../utils/CacheTTL.js'
import { CACHE_TTL, getCached, setCached } from '../utils/graphQLcache.js'
import { normalizeTokenProjectDataForGraphQL } from '../utils/resolverHelpers.js'
import {
  enrichTokenProjectWithResolvedLogo,
  synthesizeTokenProjectWithResolvedLogo,
} from '../utils/tokenProjectLogoFields.js'
import { AddressValidator } from '../utils/validation.js'

/** Coalesce concurrent project lookups for the same chain:address (Explore fan-out). */
const singleProjectInflight = new Map<string, Promise<TokenProjectBatchResult>>()

/**
 * Token 输入信息（用于批量查询）
 */
export interface TokenInput {
  /** Token 的链 */
  chain: Chain
  /** Token 的地址 */
  address: string
  /** Token 的 ID（可选，用于日志） */
  id?: string
  /** Token 的 symbol（可选，传递给 getTokenProjectData） */
  symbol?: string
  /** Token 的 name（可选，传递给 getTokenProjectData） */
  name?: string
  /** 市场数据（可选，传递给 getTokenProjectData） */
  totalValueLockedUSD?: string
  volumeUSD?: string
  /** 父对象中的 project（如果已解析，直接使用） */
  parentProject?: Maybe<ResolversParentTypes['TokenProject']>
  /** 本地数据源（如果可用） */
  localData?: LocalTokenDataSource
  /** Currency 参数（用于 TokenProject.tokens resolver） */
  currency?: Currency
  /** 请求上下文（可选，用于日志记录和调试） */
  context?: Record<string, unknown>
}

/**
 * TokenProject 批量查询选项
 */
export interface TokenProjectBatchQueryOptions {
  /** 是否启用缓存 */
  enableCache?: boolean
  /** 缓存 TTL（毫秒） */
  cacheTTL?: number
  /** 批处理大小 */
  batchSize?: number
  /** 并发数 */
  concurrency?: number
  /** 请求上下文（用于日志） */
  context?: Record<string, unknown>
}

/**
 * TokenProject 批量查询结果
 */
export interface TokenProjectBatchResult {
  /** TokenProject 数据（如果查询成功） */
  project: Maybe<ResolversParentTypes['TokenProject']>
  /** 对应的 Token 输入信息 */
  tokenInput: TokenInput
  /** 是否来自缓存 */
  fromCache?: boolean
  /** 错误信息（如果查询失败） */
  error?: string
}

/** 批量服务在 TokenProject 上附加的本地元数据（非 GraphQL schema 字段） */
export interface TokenProjectLocalData {
  id: string
  address: string
  currency: Currency
}

export type TokenProjectWithLocalData = ResolversParentTypes['TokenProject'] & {
  _localData?: TokenProjectLocalData
}

function readTokenProjectLocalData(
  project: ResolversParentTypes['TokenProject'],
): TokenProjectLocalData | undefined {
  return (project as TokenProjectWithLocalData)._localData
}

function attachTokenProjectLocalData(
  project: ResolversParentTypes['TokenProject'],
  localData: TokenProjectLocalData,
): TokenProjectWithLocalData {
  return { ...project, _localData: localData }
}

/**
 * 批量查询多个 Token 的 project 数据
 *
 * ✅ 完全匹配 GraphQL schema 类型：
 * - 输入：TokenInput[]（包含 chain + address）
 * - 输出：TokenProjectBatchResult[]（与输入一一对应）
 * - 返回类型：Maybe<TokenProject>（与 Token.project resolver 一致）
 *
 * @param tokens - Token 输入信息数组
 * @param options - 查询选项
 * @returns TokenProject 批量查询结果数组（与输入一一对应）
 */
export async function batchQueryTokenProjects(
  tokens: TokenInput[],
  options: TokenProjectBatchQueryOptions = {},
): Promise<TokenProjectBatchResult[]> {
  const {
    enableCache = true,
    cacheTTL = CACHE_TTL.TOKEN_PROJECT,
    batchSize = 50,
    concurrency = 5,
    context = {},
  } = options

  if (tokens.length === 0) {
    getLogger().debug('batchQueryTokenProjects: Empty tokens array', context)
    return []
  }

  // ✅ 验证和规范化 tokens
  const validatedTokens: TokenInput[] = []
  for (const token of tokens) {
    try {
      const validatedChain = AddressValidator.validateChain(token.chain, 'chain')

      // ✅ 透传请求参数：null/空 由 getTokenProjectData 在数据层解析；仅对非空地址做 format 校验
      let validatedAddress: string | undefined
      if (!token.address || (typeof token.address === 'string' && token.address.trim() === '')) {
        validatedAddress = ''
      } else {
        const normalized =
          AddressValidator.normalizeToken(validatedChain, token.address) ||
          AddressValidator.normalizeNative(validatedChain, token.address)
        if (!normalized) {
          getLogger().debug('batchQueryTokenProjects: Invalid address, skipping', {
            ...context,
            chain: token.chain,
            address: token.address,
          })
          continue
        }
        validatedAddress = AddressValidator.isSolana(validatedChain)
          ? normalized
          : normalized.toLowerCase()
      }

      validatedTokens.push({
        ...token,
        chain: validatedChain,
        address: validatedAddress,
      })
    } catch (error) {
      getLogger().debug('batchQueryTokenProjects: Validation error, skipping', {
        ...context,
        chain: token.chain,
        address: token.address,
        error: error instanceof Error ? error.message : String(error),
      })
      continue
    }
  }

  if (validatedTokens.length === 0) {
    getLogger().debug('batchQueryTokenProjects: No valid tokens after validation', {
      ...context,
      inputCount: tokens.length,
    })
    return tokens.map((token) => ({
      project: undefined,
      tokenInput: token,
      error: 'Invalid token input',
    }))
  }

  // ✅ 去重 tokens：避免重复查询相同的 token
  const seenTokens = new Map<string, TokenInput>()
  const uniqueTokens: TokenInput[] = []

  for (const token of validatedTokens) {
    const key = `${token.chain}:${token.address.toLowerCase()}`
    if (!seenTokens.has(key)) {
      seenTokens.set(key, token)
      uniqueTokens.push(token)
    }
  }

  // ✅ 批量查询 TokenProjects（实现批处理和并发控制）
  // Batch query TokenProjects (implement batch processing and concurrency control)
  // 1. 将 tokens 分成多个批次（batchSize）
  const batches: Array<TokenInput[]> = []
  for (let i = 0; i < uniqueTokens.length; i += batchSize) {
    batches.push(uniqueTokens.slice(i, i + batchSize))
  }

  // ✅ 只在有多个批次或查询数量较大时输出日志，减少日志噪音
  if (batches.length > 1 || uniqueTokens.length > 10) {
    getLogger().debug(
      'batchQueryTokenProjects: Processing queries with batching and concurrency control',
      {
        ...context,
        totalTokens: uniqueTokens.length,
        batchSize,
        concurrency,
        totalBatches: batches.length,
      },
    )
  }

  // 2. 按并发数控制批次执行，保持结果顺序
  const resultArray: TokenProjectBatchResult[] = []

  for (let i = 0; i < batches.length; i += concurrency) {
    const concurrentBatches = batches.slice(i, i + concurrency)

    // 并发执行多个批次
    const batchPromises = concurrentBatches.map(async (batch) => {
      const batchResults = await Promise.allSettled(
        batch.map(async (token) => {
          try {
            // ✅ 合并全局 context 和 token 级别的 context（token 级别的 context 优先）
            // Merge global context and token-level context (token-level context takes priority)
            const mergedContext = {
              ...context,
              ...(token.context || {}),
            }
            return await querySingleTokenProject(token, {
              enableCache,
              cacheTTL,
              context: mergedContext,
            })
          } catch (error) {
            // ✅ 使用合并后的 context 进行日志记录
            const mergedContext = {
              ...context,
              ...(token.context || {}),
            }
            getLogger().debug('batchQueryTokenProjects: Failed to query token project', {
              ...mergedContext,
              chain: token.chain,
              address: token.address,
              error: error instanceof Error ? error.message : String(error),
            })
            return {
              project: undefined,
              tokenInput: token,
              error: error instanceof Error ? error.message : String(error),
            } as TokenProjectBatchResult
          }
        }),
      )

      // 转换 PromiseSettledResult 为 TokenProjectBatchResult
      return batchResults.map((result, index) => {
        if (result.status === 'fulfilled') {
          return result.value
        } else {
          return {
            project: undefined,
            tokenInput: batch[index],
            error: result.reason instanceof Error ? result.reason.message : String(result.reason),
          } as TokenProjectBatchResult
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
  const resultMap = new Map<string, TokenProjectBatchResult>()
  resultArray.forEach((result, index) => {
    const token = uniqueTokens[index]
    if (token) {
      const key = `${token.chain}:${token.address.toLowerCase()}`
      resultMap.set(key, result)
    }
  })

  // ✅ 返回结果，与原始输入顺序一致
  return validatedTokens.map((token) => {
    const key = `${token.chain}:${token.address.toLowerCase()}`
    const result = resultMap.get(key)
    if (result) {
      return result
    }
    return {
      project: undefined,
      tokenInput: token,
      error: 'Query failed',
    } as TokenProjectBatchResult
  })
}

function buildProjectFromLocalProjectObject(
  token: TokenInput,
  localProject: NonNullable<LocalTokenDataSource['project']>,
  baseProjectId: string,
  currency: Currency,
): TokenProjectWithLocalData {
  const { address, name } = token
  const normalizedProjectId =
    localProject?.id && localProject?.id?.includes(':') ? localProject.id : baseProjectId

  const rawLogoUrl = localProject?.logoUrl || localProject?.logo?.url
  const logoUrl = resolveClientLogoUrl(rawLogoUrl) ?? undefined
  const logo: Maybe<ResolversParentTypes['Image']> = logoUrl
    ? ({
        url: logoUrl,
        __typename: GraphQLTypename.Image,
      } as ResolversParentTypes['Image'])
    : undefined

  const localMeta: TokenProjectLocalData = {
    id: normalizedProjectId,
    address,
    currency,
  }

  const built = attachTokenProjectLocalData(
    {
      id: normalizedProjectId,
      name: localProject?.name || name || undefined,
      safetyLevel: (localProject?.safetyLevel ||
        'VERIFIED') as ResolversParentTypes['TokenProject']['safetyLevel'],
      isSpam: localProject?.isSpam || false,
      spamCode: localProject?.spamCode ?? undefined,
      description: localProject?.description ?? undefined,
      descriptionTranslations: undefined,
      homepageUrl: localProject?.homepageUrl ?? undefined,
      twitterName: localProject?.twitterName ?? undefined,
      logo: logo || undefined,
      logoUrl: logoUrl || undefined,
      smallLogo: undefined,
      tokens: (localProject?.tokens ?? []) as ResolversParentTypes['TokenProject']['tokens'],
      markets: undefined as ResolversParentTypes['TokenProject']['markets'],
    },
    localMeta,
  )

  return (enrichTokenProjectWithResolvedLogo(built, {
    chain: token.chain,
    address,
    rawLogoUrl,
  }) ?? built) as TokenProjectWithLocalData
}

async function resolveProjectFromLocalSources(
  token: TokenInput,
  baseProjectId: string,
  currency: Currency,
): Promise<Maybe<ResolversParentTypes['TokenProject']>> {
  const { chain, address, localData, name } = token

  if (localData?.project) {
    return buildProjectFromLocalProjectObject(token, localData.project, baseProjectId, currency)
  }

  const { getLocalTokenForLookup } = await import('./localDataService.js')
  const lookedUp =
    localData ??
    (AddressValidator.isChainOnlyForLookup(address)
      ? getLocalTokenForLookup(chain)
      : getLocalTokenForLookup(chain, address))
  if (lookedUp?.project) {
    return buildProjectFromLocalProjectObject(token, lookedUp.project, baseProjectId, currency)
  }

  const { getTokenProjectData } = await import('./tokenProjectService.js')
  const projectData = await getTokenProjectData(chain, address)
  if (projectData) {
    const normalized = normalizeTokenProjectDataForGraphQL(
      projectData as Parameters<typeof normalizeTokenProjectDataForGraphQL>[0],
    )
    return (
      enrichTokenProjectWithResolvedLogo(normalized, {
        chain,
        address,
        rawLogoUrl: lookedUp?.project?.logoUrl ?? lookedUp?.project?.logo?.url,
      }) ?? normalized
    )
  }

  return (
    synthesizeTokenProjectWithResolvedLogo({
      chain,
      address,
      baseProjectId,
      name: name ?? token.name,
      symbol: token.symbol,
      rawLogoUrl: lookedUp?.project?.logoUrl ?? lookedUp?.project?.logo?.url,
    }) ?? undefined
  )
}

/**
 * 查询单个 Token 的 project 数据
 *
 * ✅ 完全匹配 Token.project resolver 的逻辑：
 * - 优先级 1: 从父对象中获取 project（如果已解析）
 * - 优先级 2: 从 _localData 中获取 project（从本地数据源）
 * - 优先级 3: 从服务层获取 project 数据
 *
 * @param token - Token 输入信息
 * @param options - 查询选项
 * @returns TokenProject 查询结果
 */
async function querySingleTokenProject(
  token: TokenInput,
  options: {
    enableCache?: boolean
    cacheTTL?: number
    context?: Record<string, unknown>
  },
): Promise<TokenProjectBatchResult> {
  const key = `${token.chain}:${String(token.address || '').toLowerCase()}`
  const inflight = singleProjectInflight.get(key)
  if (inflight) {
    return inflight
  }

  const promise = querySingleTokenProjectImpl(token, options).finally(() => {
    singleProjectInflight.delete(key)
  })
  singleProjectInflight.set(key, promise)
  return promise
}

async function querySingleTokenProjectImpl(
  token: TokenInput,
  options: {
    enableCache?: boolean
    cacheTTL?: number
    context?: Record<string, unknown>
  },
): Promise<TokenProjectBatchResult> {
  const { enableCache = true, cacheTTL = CACHE_TTL.TOKEN_PROJECT, context = {} } = options
  const { chain, address, parentProject, localData, currency, name } = token

  // ✅ 优先级 1: 从父对象中获取 project（如果已解析）
  if (parentProject !== null && parentProject !== undefined) {
    getLogger().debug('batchQueryTokenProjects: Found project in parent object', {
      ...context,
      chain,
      address,
    })
    return {
      project: parentProject as Maybe<ResolversParentTypes['TokenProject']>,
      tokenInput: token,
      fromCache: true,
    }
  }

  // ✅ 构建缓存键
  const baseProjectId = `${chain}:${address}`
  const cacheKey = CacheKeys.tokenProject({
    projectId: baseProjectId,
  })

  // ✅ 检查缓存
  if (enableCache) {
    const cached = getCached<ResolversParentTypes['TokenProject']>(cacheKey)
    if (cached) {
      getLogger().debug('batchQueryTokenProjects: cache HIT', {
        ...context,
        chain,
        address,
        cacheKey,
      })
      // ✅ 在返回的 TokenProject 对象中存储 currency、id 和 address 信息
      const cachedLocalData = readTokenProjectLocalData(cached)
      const validatedCurrency = currency ?? Currency.Usd
      const localMeta: TokenProjectLocalData = {
        id: cachedLocalData?.id || cached.id || baseProjectId,
        address: cachedLocalData?.address || address,
        currency: validatedCurrency,
      }
      return {
        project: attachTokenProjectLocalData(cached, localMeta),
        tokenInput: token,
        fromCache: true,
      }
    }
  }

  // ✅ 优先级 2: 本地 unified / localTokens / logo 管线（不访问官方 gateway）
  const validatedCurrency = currency ?? Currency.Usd
  const localProject = await resolveProjectFromLocalSources(token, baseProjectId, validatedCurrency)
  if (localProject) {
    getLogger().debug('batchQueryTokenProjects: Using local project data', {
      ...context,
      chain,
      address,
    })
    const projectResult = attachTokenProjectLocalData(localProject, {
      id: readTokenProjectLocalData(localProject)?.id || localProject.id || baseProjectId,
      address,
      currency: validatedCurrency,
    })
    if (enableCache) {
      const cacheTTLValue = getTTLByKeySync(cacheKey)
      setCached(cacheKey, projectResult, cacheTTLValue)
    }
    return {
      project: projectResult,
      tokenInput: token,
      fromCache: false,
    }
  }

  // ✅ 优先级 3: 官方 gateway（仅生产 / 非 USE_LOCAL_ONLY；本地档已在 tier env 关闭）
  const { shouldForwardTokenProjectsToOfficialGateway } = await import(
    './upstreamTokenProjectsGateway.js'
  )
  if (!shouldForwardTokenProjectsToOfficialGateway()) {
    getLogger().debug('batchQueryTokenProjects: Upstream disabled; no local project', {
      ...context,
      chain,
      address,
    })
    return {
      project: undefined,
      tokenInput: token,
      error: 'No local project data',
    }
  }

  getLogger().debug('batchQueryTokenProjects: Fetching project data from upstream service', {
    ...context,
    chain,
    address,
  })

  try {
    // ✅ 使用 tokenProjectsService.queryTokenProjects 批量查询（复用逻辑）
    // 注意：这里只查询单个 token，所以使用最小批次大小和并发数
    // Note: This only queries a single token, so use minimum batch size and concurrency
    const { queryTokenProjects } = await import('./tokenProjectsService.js')
    const projects = await queryTokenProjects([{ chain, address }], {
      enableCache,
      cacheTTL,
      batchSize: 1, // 单个查询，使用最小批次大小
      concurrency: 1, // 单个查询，使用最小并发数
      context,
    })

    const projectData = projects[0] // 获取第一个（也是唯一的）结果

    if (!projectData) {
      // ✅ 添加详细的调试信息，帮助定位问题
      // 检查数据源中是否有该 token 的 project 数据
      if (process.env.VERBOSE_LOGS === 'true' || process.env.NODE_ENV === 'development') {
        const { getLocalToken } = await import('./localDataService.js')
        const localToken = AddressValidator.isChainOnlyForLookup(address)
          ? getLocalToken(chain)
          : getLocalToken(chain, address)

        getLogger().debug('batchQueryTokenProjects: No project data found', {
          ...context,
          chain,
          address,
          hasLocalToken: !!localToken,
          hasProjectInToken: !!localToken?.project,
          tokenId: localToken?.id,
          tokenAddress: localToken?.address,
        })
      }

      const synthesized = synthesizeTokenProjectWithResolvedLogo({
        chain,
        address,
        baseProjectId,
        name: name ?? token.name,
        symbol: token.symbol,
        rawLogoUrl: localData?.project?.logoUrl ?? localData?.project?.logo?.url,
      })
      if (synthesized) {
        getLogger().debug('batchQueryTokenProjects: Synthesized project from logo pipeline', {
          ...context,
          chain,
          address,
          logoUrl: synthesized.logoUrl,
        })
        if (enableCache) {
          const cacheTTLValue = getTTLByKeySync(cacheKey)
          setCached(cacheKey, synthesized, cacheTTLValue)
        }
        return {
          project: synthesized,
          tokenInput: token,
          fromCache: false,
        }
      }

      return {
        project: undefined,
        tokenInput: token,
        error: 'No project data found',
      }
    }

    const validatedCurrency = currency ?? Currency.Usd
    const enrichedProject =
      enrichTokenProjectWithResolvedLogo(projectData, {
        chain,
        address,
        rawLogoUrl: localData?.project?.logoUrl ?? localData?.project?.logo?.url,
      }) ?? projectData
    const projectResult = attachTokenProjectLocalData(enrichedProject, {
      id: baseProjectId,
      address,
      currency: validatedCurrency,
    })

    // ✅ 缓存结果（queryTokenProjects 已经缓存了，但这里确保缓存键一致）
    if (enableCache) {
      const cacheTTLValue = getTTLByKeySync(cacheKey)
      setCached(cacheKey, projectResult, cacheTTLValue)
    }

    return {
      project: projectResult,
      tokenInput: token,
      fromCache: false,
    }
  } catch (error) {
    getLogger().error('batchQueryTokenProjects: Error fetching project data', {
      ...context,
      chain,
      address,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return {
      project: undefined,
      tokenInput: token,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

/**
 * 批量查询 TokenProjects（简化版本，只返回 TokenProject 数组）
 *
 * @param tokens - Token 输入信息数组
 * @param options - 查询选项
 * @returns TokenProject 数组（与输入一一对应，失败则为 undefined）
 */
export async function batchQueryTokenProjectsSimple(
  tokens: TokenInput[],
  options: TokenProjectBatchQueryOptions = {},
): Promise<Array<Maybe<ResolversParentTypes['TokenProject']>>> {
  const results = await batchQueryTokenProjects(tokens, options)
  return results.map((result) => result.project)
}

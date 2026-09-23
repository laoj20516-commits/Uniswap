/**
 * TokenProjects Service
 *
 * 专门为 GraphQL 查询 tokenProjects(contracts: [ContractInput!]!): [TokenProject] 服务，
 * 仅被 TokenProjectsQueryResolver 使用（tokenProjectBatchService 内部复用本服务的 queryTokenProjects）。
 *
 * ## Schema 对应
 * - 输入：contracts: [ContractInput!]!（与 schema 完全一致）
 * - 输出：[TokenProject]（数组元素可为 null，与 schema 一致）
 *
 * ## 功能
 * - 校验与去重 ContractInput
 * - contracts 为空且 fallbackPopularIfEmpty 时返回热门原生代币的 TokenProject
 * - 跨多链并行查询 tokens 与 project 数据
 * - 返回类型严格为 ResolversParentTypes['TokenProject'] | null 的数组
 *
 * @module tokenProjectsService
 * @see {@link ../schema.ts} type TokenProject, query tokenProjects
 * @see {@link ../resolvers/TokenProjectsQueryResolver.ts} 唯一调用方（含缓存）
 * @see {@link ./localDataService.ts} 列表合并 = 元数据为主；行情走 tokenMarketService
 */

import type { Chain } from '../../types/chain.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import type { IContract } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId } from '../client.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync, msToSeconds } from '../utils/CacheTTL.js'
import { normalizeTokenProjectDataForGraphQL } from '../utils/resolverHelpers.js'
import { AddressValidator, filterTokenProjectsWithValidChainAddress } from '../utils/validation.js'

/**
 * Schema: tokenProjects(contracts: [ContractInput!]!): [TokenProject]
 * - 输入 contracts: [ContractInput!]! → 必填数组，元素为 ContractInput
 */
export type TokenProjectsContractsInput = Array<ContractInput>

/**
 * Schema 返回类型 [TokenProject]：数组元素可为 null
 */
export type TokenProjectList = Array<ResolversParentTypes['TokenProject'] | null>

/**
 * TokenProjects 查询选项
 */
export interface TokenProjectsQueryOptions {
  /** 当 contracts 为空时是否返回热门原生代币的 TokenProject（供前端 fallback） */
  fallbackPopularIfEmpty?: boolean
  /** 是否启用缓存 */
  enableCache?: boolean
  /** 缓存 TTL（秒，用于 batch 内部） */
  cacheTTL?: number
  /** 批处理大小 */
  batchSize?: number
  /** 并发数 */
  concurrency?: number
  /** 请求上下文（用于日志） */
  context?: Record<string, unknown>
}

/**
 * 当 contracts 为空时，返回热门原生代币的 TokenProject 列表（与 schema [TokenProject] 一致）
 */
const FALLBACK_POPULAR_NATIVE_CHAINS: Chain[] = [
  'ETHEREUM',
  'POLYGON',
  'ARBITRUM',
  'BASE',
  'OPTIMISM',
  'BNB',
  'AVALANCHE',
  'CELO',
] as Chain[]

let cachedPopularFallbackProjects: TokenProjectList | null = null
let cachedPopularFallbackAtMs = 0
const POPULAR_FALLBACK_CACHE_MS = 30 * 60 * 1000

/** Test-only: reset module-level popular fallback cache. */
export function resetPopularTokenProjectsFallbackCacheForTests(): void {
  cachedPopularFallbackProjects = null
  cachedPopularFallbackAtMs = 0
}

async function getFallbackPopularTokenProjects(
  context: Record<string, unknown>,
): Promise<TokenProjectList> {
  const now = Date.now()
  if (
    cachedPopularFallbackProjects != null &&
    cachedPopularFallbackProjects.length > 0 &&
    now - cachedPopularFallbackAtMs < POPULAR_FALLBACK_CACHE_MS
  ) {
    return cachedPopularFallbackProjects
  }

  const { getTokenProjectData } = await import('./tokenProjectService.js')
  const projects = await Promise.all(
    FALLBACK_POPULAR_NATIVE_CHAINS.map(async (chain) => {
      try {
        return await getTokenProjectData(chain, '')
      } catch {
        return null
      }
    }),
  )
  const result: TokenProjectList = projects.map((projectData) => {
    if (projectData == null) {
      return null
    }
    try {
      return normalizeTokenProjectDataForGraphQL(
        projectData as Parameters<typeof normalizeTokenProjectDataForGraphQL>[0],
      )
    } catch (error) {
      getLogger().debug('queryTokenProjects: Failed to normalize fallback project', {
        ...context,
        error: error instanceof Error ? error.message : String(error),
      })
      return null
    }
  })
  if (result.some((p) => p != null)) {
    cachedPopularFallbackProjects = result
    cachedPopularFallbackAtMs = Date.now()
  }
  return result
}

/**
 * 查询 TokenProjects 数据
 *
 * 类型严格对应 schema: tokenProjects(contracts: [ContractInput!]!): [TokenProject]
 *
 * @param contracts - [ContractInput!]! 的 TypeScript 表示：ContractInput[]
 * @param options - 查询选项（fallbackPopularIfEmpty 在 contracts 为空时返回热门 TokenProject）
 * @returns [TokenProject] 的 TypeScript 表示：TokenProjectList
 */
export async function queryTokenProjects(
  contracts: TokenProjectsContractsInput,
  options: TokenProjectsQueryOptions = {},
): Promise<TokenProjectList> {
  const {
    fallbackPopularIfEmpty = false,
    enableCache = true,
    cacheTTL = msToSeconds(getTTLByKeySync(CacheKeys.tokenProjects({ contracts }))),
    batchSize = 50,
    concurrency = 5,
    context = {},
  } = options

  // contracts 为空：可选返回热门原生代币的 TokenProject（供 resolver 前端 fallback）
  if (!contracts?.length) {
    if (fallbackPopularIfEmpty) {
      const fallback = await getFallbackPopularTokenProjects(context)
      if (fallback.length > 0) {
        getLogger().debug(
          'queryTokenProjects: Returning fallback popular token projects for empty contracts',
          {
            ...context,
            fallbackProjectCount: fallback.length,
          },
        )
        return fallback
      }
    }
    return []
  }

  const validatedContracts = AddressValidator.validateContracts(contracts)

  if (validatedContracts.length === 0) {
    getLogger().debug('queryTokenProjects: No valid contracts after validation', {
      ...context,
      inputContractCount: contracts.length,
      validatedContractCount: 0,
    })
    return []
  }

  // ✅ 去重 contracts：避免重复查询相同的 contract
  const seenContracts = new Map<string, { chain: Chain; address: string }>()
  const uniqueContracts: Array<{ chain: Chain; address: string }> = []

  for (const contract of validatedContracts) {
    const key = `${contract.chain}:${contract.address?.toLowerCase() || ''}`
    if (!seenContracts.has(key)) {
      seenContracts.set(key, contract)
      uniqueContracts.push(contract)
    }
  }

  if (uniqueContracts.length === 0) {
    getLogger().debug('queryTokenProjects: No unique contracts after deduplication', context)
    return []
  }

  // ✅ Solana 不支持 Uniswap pools
  if (uniqueContracts.some((contract) => AddressValidator.isSolana(contract.chain))) {
    getLogger().debug('queryTokenProjects: Solana chain has no Uniswap pools', context)
    return []
  }

  try {
    const { shouldForwardTokenProjectsToOfficialGateway, fetchTokenProjectsFromOfficialGateway } =
      await import('./upstreamTokenProjectsGateway.js')

    if (shouldForwardTokenProjectsToOfficialGateway()) {
      const upstreamProjects = await fetchTokenProjectsFromOfficialGateway(uniqueContracts)
      if (upstreamProjects != null && upstreamProjects.length > 0) {
        getLogger().debug('queryTokenProjects: Returning official upstream tokenProjects', {
          ...context,
          projectCount: upstreamProjects.length,
        })
        return filterTokenProjectsWithValidChainAddress(upstreamProjects as TokenProjectList)
      }
      getLogger().debug(
        'queryTokenProjects: Official upstream unavailable, using local data',
        context,
      )
    }

    // ✅ 动态导入依赖（避免循环依赖）
    const { batchQueryTokensByChainsAndAddressesMultiChain } = await import(
      '../utils/batchQuery.js'
    )
    const { getTokenProjectData } = await import('./tokenProjectService.js')

    // ✅ 按链分组 contracts，构建 batchQueryTokensByChainsAndAddressesMultiChain 所需的格式
    // 类型转换：ContractInput -> IContract（两者结构相同，只是类型定义不同）
    const contractsByChain = uniqueContracts.reduce((acc, contract) => {
      const chainId = getChainId(contract.chain)
      if (!acc[chainId]) {
        acc[chainId] = []
      }
      // ✅ ContractInput 和 IContract 结构相同：{ chain: Chain; address: string }
      acc[chainId].push({
        chain: contract.chain,
        address: contract.address, // 验证函数确保 address 总是存在
      } as IContract)
      return acc
    }, {} as Record<number, IContract[]>)

    // ✅ 获取所有唯一的链
    const uniqueChains = [...new Set(uniqueContracts.map((c) => c.chain))]

    // ✅ 使用 batchQueryTokensByChainsAndAddressesMultiChain 并行查询所有链的 tokens
    // 这确保了类型一致性：uniqueChains 是 Chain[]，与函数签名匹配
    const batchOutcome = await batchQueryTokensByChainsAndAddressesMultiChain(
      uniqueChains, // Chain[] 类型，与函数签名 Chain[] | Chain | ContractInput 匹配
      contractsByChain,
      {
        batchSize,
        concurrency,
        enableCache,
        cacheTTL,
        useFullQuery: false,
      },
    )

    if (!batchOutcome.success) {
      getLogger().error(
        'queryTokenProjects: batchQueryTokensByChainsAndAddressesMultiChain failed',
        {
          ...context,
          failureKind: batchOutcome.failureKind,
          message: batchOutcome.message,
          chains: batchOutcome.chains,
        },
      )
      return []
    }

    const allBatchResults = batchOutcome.data

    // ✅ 使用 Promise.allSettled 获取 projects（更好的错误处理）
    // batchQueryTokensByChainsAndAddressesMultiChain 已经查询并缓存了 tokens
    // 现在需要为每个 contract 获取 project 数据
    const projectPromises = allBatchResults.flatMap(({ chain, contracts }) =>
      contracts.map(async (contract) => {
        try {
          const address = contract.address ?? ''
          const projectData = await getTokenProjectData(chain, address, {
            // Token 数据应该已经从 batchQueryTokensByChainsAndAddressesMultiChain 缓存中获取
            // Market data 应通过 Token.market resolver 访问
          })

          if (!projectData) {
            return null
          }

          if (!projectData.tokens?.length) {
            const { batchQueryTokens } = await import('./tokenBatchService.js')
            const [batchResult] = await batchQueryTokens(
              [{ chain, address: contract.address ?? null }],
              { enableCache: true, useFullQuery: false, context },
            )
            if (batchResult?.token) {
              return {
                ...projectData,
                tokens: [batchResult.token],
              }
            }
          }

          return projectData
        } catch (error) {
          // ✅ 单个项目获取失败不影响其他项目
          getLogger().debug('queryTokenProjects: Failed to fetch project data', {
            ...context,
            chain,
            address: contract.address,
            error: error instanceof Error ? error.message : String(error),
          })
          return null
        }
      }),
    )

    const projectResults = await Promise.allSettled(projectPromises)
    const projects = projectResults.map((result) => {
      if (result.status === 'fulfilled') {
        return result.value
      } else {
        getLogger().debug('queryTokenProjects: Project promise rejected', {
          ...context,
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        })
        return null
      }
    })

    // 规范化为 schema [TokenProject]（元素可为 null）
    const normalizedProjects: TokenProjectList = projects.map((projectData) => {
      if (projectData === null) {
        return null
      }
      try {
        return normalizeTokenProjectDataForGraphQL(
          projectData as Parameters<typeof normalizeTokenProjectDataForGraphQL>[0],
        )
      } catch (error) {
        getLogger().debug('queryTokenProjects: Failed to normalize project data', {
          ...context,
          error: error instanceof Error ? error.message : String(error),
        })
        return null
      }
    })

    // 按 (chain, address) 去重 tokens，避免前端 TokenOptions 重复 key
    const seenTokenKey = new Set<string>()
    const dedupedProjects: TokenProjectList = normalizedProjects.map((project) => {
      if (!project) {
        return null
      }
      if (!project.tokens?.length) {
        return project
      }
      const tokens = project.tokens as Array<{ chain: string; address?: string | null }>
      const dedupedTokens = tokens.filter((t) => {
        const addr = (t?.address ?? '').toString().toLowerCase()
        const key = `${t?.chain ?? ''}:${addr}`
        if (seenTokenKey.has(key)) {
          return false
        }
        seenTokenKey.add(key)
        return true
      })
      return { ...project, tokens: dedupedTokens } as ResolversParentTypes['TokenProject']
    })

    getLogger().debug('queryTokenProjects: Returning projects', {
      ...context,
      projectCount: dedupedProjects.length,
      validProjectCount: dedupedProjects.filter((p) => p !== null).length,
      projectsWithLogo: dedupedProjects.filter((p) => p?.logo).length,
    })

    return filterTokenProjectsWithValidChainAddress(dedupedProjects)
  } catch (error) {
    getLogger().error('queryTokenProjects: Error querying token projects', {
      ...context,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return []
  }
}

/**
 * 批量查询多组 TokenProjects（每组返回类型为 schema [TokenProject]）
 *
 * @param contractsArray - 多组 contracts: [ContractInput!]!
 * @param options - 查询选项
 * @returns 每组对应一个 TokenProjectList
 */
export async function batchQueryTokenProjects(
  contractsArray: TokenProjectsContractsInput[],
  options: TokenProjectsQueryOptions = {},
): Promise<TokenProjectList[]> {
  return Promise.all(contractsArray.map((contracts) => queryTokenProjects(contracts, options)))
}

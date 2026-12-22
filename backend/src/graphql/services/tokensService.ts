/**
 * Tokens Service
 *
 * 专门实现 tokens(contracts: [ContractInput!]!): [Token] 查询的服务层
 * 仅服务于 QueryResolver.tokens，不与 token 单查共用
 *
 * ## 职责
 * - 完全匹配 GraphQL schema: tokens(contracts: [ContractInput!]!): [Token]
 * - 跨多链并行批量查询 Token 数据
 * - 多层缓存支持（Memory + Redis）
 * - 类型安全：返回类型与 tokens resolver 期望的 Array<Token | null> 一致
 *
 * ## 类型一致性
 * - 输入：ContractInput[]（完全匹配 schema）
 * - 输出：Array<ResolversParentTypes['Token'] | null>（与 tokens resolver 一致）
 *
 * ## 调用方
 * - QueryResolver.tokens（主要）
 * - prefetch.ts、cacheWarmup.ts、batchQuery.ts（预取/批量工具）
 *
 * @module tokensService
 * @see {@link ../schema.ts} GraphQL schema 定义
 * @see {@link ../resolvers/QueryResolver.ts} tokens resolver
 * @see {@link ./localDataService.ts} getLocalTokenForLookup = 合并元数据；Token.market 另由 tokenMarketService
 */

import { getLogger } from '../../utils/logger.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { AddressValidator } from '../utils/validation.js'
import { CACHE_TTL } from '../utils/graphQLcache.js'
import { cleanTokenData } from '../utils/cleanup.js'
import type { Chain } from '../../types/chain.js'
import { TokenStandard } from '../../types/graphql.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import { normalizeFromContractInput } from './contractService.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { TokenReference } from '../../types/dataSource.types.js'

/**
 * Tokens 查询选项
 */
export interface TokensQueryOptions {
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
  /** 是否启用详细日志 */
  enableDetailedLogging?: boolean
}

/**
 * 查询 Tokens 数据
 *
 * ✅ 完全匹配 GraphQL schema 类型：
 * - 输入：contracts: [ContractInput!]!（与 schema 完全一致）
 * - 输出：Token[]（与 schema 完全一致）
 *
 * @param contracts - ContractInput 数组（完全匹配 schema 定义）
 * @param options - 查询选项
 * @returns Token 数组（完全匹配 schema 定义）
 */
export async function queryTokens(
  contracts: ContractInput[],
  options: TokensQueryOptions = {}
): Promise<Array<ResolversParentTypes['Token'] | null>> {
  const {
    enableCache = true,
    cacheTTL = CACHE_TTL.TOKEN,
    batchSize = 50,
    concurrency = 5,
    useFullQuery = true,
    context = {},
  } = options

  // ✅ 验证 contracts（确保类型与 ContractInput 一致）
  const validatedContracts = AddressValidator.validateContracts(contracts)

  if (validatedContracts.length === 0) {
    getLogger().debug('queryTokens: No valid contracts after validation', {
      ...context,
      inputContractCount: contracts.length,
      validatedContractCount: 0,
      inputContracts: contracts.slice(0, 5).map((c) => ({
        chain: c?.chain,
        address: c?.address,
        hasChain: !!c?.chain,
        hasAddress: !!c?.address,
      })),
      note: 'Check validation logs above for "Invalid contract at index" messages',
    })
    return []
  }

  // ✅ 统一用 contractService 规范化，得到校验后的 { chain, address }
  const normalizedShapes = validatedContracts.map((c) => normalizeFromContractInput(c))

  // ✅ 去重 contracts：避免重复查询相同的 contract（使用规范化 shape）
  const seenContracts = new Map<string, { chain: Chain; address: string }>()
  const uniqueContracts: Array<{ chain: Chain; address: string }> = []

  const buildContractKey = (c: { chain: Chain; address?: string | null }) =>
    `${c.chain}:${AddressValidator.isSolana(c.chain) ? (c.address ?? '') : (c.address?.toLowerCase() ?? '')}`

  for (const shape of normalizedShapes) {
    const entry = { chain: shape.chain, address: shape.address ?? '' }
    const key = buildContractKey(shape)
    if (!seenContracts.has(key)) {
      seenContracts.set(key, entry)
      uniqueContracts.push(entry)
    }
  }

  if (uniqueContracts.length === 0) {
    getLogger().debug('queryTokens: No unique contracts after deduplication', context)
    return []
  }

  // ✅ Solana 不支持 Uniswap pools（但可以查询 Solana tokens）
  // 注意：Solana tokens 使用不同的查询方式，这里先跳过，后续可以扩展
  const nonSolanaContracts = uniqueContracts.filter(
    (contract) => !AddressValidator.isSolana(contract.chain)
  )

  if (nonSolanaContracts.length === 0) {
    getLogger().debug('queryTokens: Only Solana contracts, skipping (Solana uses different query method)', context)
    return []
  }

  try {
    // ✅ 直接使用 tokenBatchService，避免循环依赖
    const { batchQueryTokensSimple } = await import('./tokenBatchService.js')
    const { getLocalTokenForLookup } = await import('./localDataService.js')

    // ✅ 按链分组 contracts，并行查询所有链的 tokens
    const uniqueChains = [...new Set(nonSolanaContracts.map((c) => c.chain))]
    const queriesByChain = uniqueChains.map((chain) => {
      const chainContracts = nonSolanaContracts.filter((c) => c.chain === chain)
      return chainContracts.map((contract) => ({
        chain,
        address: contract.address,
        context: {},
      }))
    })

    // ✅ 输出批处理信息（统一在上层输出，避免重复日志）
    // 仅在查询数量较多或启用详细日志时输出，减少日志噪音
    if (nonSolanaContracts.length > 10 || process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('queryTokens: Processing queries with batching and concurrency control', {
        ...context,
        totalContracts: nonSolanaContracts.length,
        uniqueChains: uniqueChains.length,
        batchSize,
        concurrency,
        chains: uniqueChains,
      })
    }

    // ✅ 并行查询所有链的 tokens（使用批处理和并发控制）
    // Parallel query tokens across all chains (using batch processing and concurrency control)
    // 注意：这里已经按链分组，每个链的查询会使用 batchSize 和 concurrency 参数
    // Note: Already grouped by chain, each chain's query will use batchSize and concurrency parameters

    // ✅ 如果链数量较多，使用并发控制来限制同时查询的链数量
    // If there are many chains, use concurrency control to limit the number of chains queried simultaneously
    const allBatchResults: Array<Array<ResolversParentTypes['Token'] | null>> = []

    if (queriesByChain.length <= concurrency) {
      // 如果链数量 <= 并发数，直接并行查询所有链
      // If chain count <= concurrency, query all chains in parallel
      const results = await Promise.all(
        queriesByChain.map((queries) =>
          batchQueryTokensSimple(queries, {
            enableCache,
            cacheTTL,
            useFullQuery,
            batchSize,
            concurrency,
            context: {},
          })
        )
      )
      allBatchResults.push(...results)
    } else {
      // 如果链数量 > 并发数，分批查询链（使用 concurrency 控制）
      // If chain count > concurrency, query chains in batches (using concurrency control)
      for (let i = 0; i < queriesByChain.length; i += concurrency) {
        const concurrentChains = queriesByChain.slice(i, i + concurrency)
        const chainResults = await Promise.all(
          concurrentChains.map((queries) =>
            batchQueryTokensSimple(queries, {
              enableCache,
              cacheTTL,
              useFullQuery,
              batchSize,
              concurrency,
              context: {},
            })
          )
        )
        allBatchResults.push(...chainResults)
      }
    }

    // ✅ 构建 contracts 到 tokens 的映射（用于匹配原始输入顺序）
    const contractToTokenMap = new Map<string, ResolversParentTypes['Token'] | null>()

    // ✅ 处理批量查询结果
    for (let chainIndex = 0; chainIndex < uniqueChains.length; chainIndex++) {
      const chain = uniqueChains[chainIndex]
      const tokens = allBatchResults[chainIndex]
      const chainContracts = nonSolanaContracts.filter((c) => c.chain === chain)

      for (let i = 0; i < chainContracts.length; i++) {
        const contract = chainContracts[i]
        const token = tokens[i]

        // ✅ 支持原生 token（address 为空字符串），不跳过
        const contractKey = buildContractKey(contract)

        if (token) {
          contractToTokenMap.set(contractKey, token)
        } else {
          // ✅ 如果 tokenBatchService 返回 null，尝试从本地数据源获取
          try {
            // 仅 chain 时只传 chain，否则传 (chain, address)
            const localToken = getLocalTokenForLookup(chain, contract.address)

            if (localToken) {
              // ✅ 转换为 TokenReference 格式用于 cleanTokenData
              const tokenRef: TokenReference = {
                id: localToken.id || '',
                address: localToken.address || '',
                chain: localToken.chain || chain,
                symbol: localToken.symbol,
                name: localToken.name,
                decimals: localToken.decimals,
              }

              // ✅ 使用 cleanTokenData 清理和转换 token 数据
              const cleanedToken = cleanTokenData(localToken, chain, tokenRef)
              if (cleanedToken) {
                const currency = currencyFromChainAndAddress(chain, contract.address)
                const isNative = currency !== null && isNativeCurrency(currency)
                contractToTokenMap.set(contractKey, {
                  ...cleanedToken,
                  id: cleanedToken.id || `${chain}:${contract.address}`,
                  chain: cleanedToken.chain || chain,
                  address: isNative ? TokenStandard.Native : (cleanedToken.address || undefined),
                  decimals: cleanedToken.decimals ?? undefined,
                  _localData: localToken,
                } as ResolversParentTypes['Token'])
              } else {
                contractToTokenMap.set(contractKey, null)
              }
            } else {
              contractToTokenMap.set(contractKey, null)
            }
          } catch (error) {
            getLogger().debug('queryTokens: Failed to process token', {
              ...context,
              chain,
              address: contract.address,
              error: error instanceof Error ? error.message : String(error),
            })
            contractToTokenMap.set(contractKey, null)
          }
        }
      }
    }

    // ✅ 按原始输入顺序返回结果
    const tokens = uniqueContracts.map((contract) => {
      const key = buildContractKey(contract)
      return contractToTokenMap.get(key) ?? null
    })

    getLogger().debug('queryTokens: Returning tokens', {
      ...context,
      requestedCount: uniqueContracts.length,
      resultCount: tokens.filter((t) => t !== null).length,
    })

    return tokens
  } catch (error) {
    getLogger().error('queryTokens: Error querying tokens', {
      ...context,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return []
  }
}

/**
 * 批量查询 Tokens（支持多个 contracts 数组）
 *
 * 用于需要同时查询多组 contracts 的场景
 *
 * @param contractsArray - ContractInput 数组的数组
 * @param options - 查询选项
 * @returns Token 数组的数组（与输入一一对应）
 */
export async function batchQueryTokens(
  contractsArray: ContractInput[][],
  options: TokensQueryOptions = {}
): Promise<Array<Array<ResolversParentTypes['Token'] | null>>> {
  const results = await Promise.all(
    contractsArray.map((contracts) => queryTokens(contracts, options))
  )
  return results
}


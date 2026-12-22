/**
 * Quote Service Blockchain Utilities
 *
 * Blockchain-related utilities for quote service.
 * Block number and gas price: 仅从本地数据/配置获取，不调用外部 RPC。
 * Token USD price: getTokenPriceUSDForQuote 与 convert 同源（getPriceInUsdFromChainAndAddress），
 * 本地缺失时回退官方 interface TokenSpotPrice / TokenPrice（与 apps/web useTokenSpotPriceQuery 一致）。
 * Token info (decimals/symbol): 优先本地，缺失时仍可回退 RPC。
 *
 * ✅ 原生/0x0000 实现：先解析为 Currency，再按 isNativeCurrency / isToken 精准分支（与 getLogoUrlForToken、convert 一致）
 */

import { BigNumber } from '@ethersproject/bignumber'
import { defaultAbiCoder } from '@ethersproject/abi'
import { getLogger } from '../utils/logger.js'
import { currencyFromChainIdAndAddress, isNativeCurrency, isToken } from '../graphql/utils/currencyResolver.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import type { V3PoolInRoute, V2PoolInRoute, V4PoolInRoute } from './quoteService.types.js'
import type { V4PoolKey } from './quoteService.types.js'
import { loadQuoteServiceConfig } from './config/quoteServiceConfig.js'
import { getErrorMessage } from './error-helpers.js'
import {
  UNKNOWN_TOKEN_SYMBOL,
  getNativeDisplayByChainId,
  getWrappedNativeTokenInfoForRoute,
  getWeth9ForChainId,
  WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID,
} from '../constants/chainAddresses.js'
import { getCached, setCached, hasCached } from '../graphql/utils/graphQLcache.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { fetchUsdSpotPriceFromUpstreamGateway } from '../graphql/services/upstreamTokenSpotPriceGateway.js'
import { getCachedBlockNumberForChain } from './quoteService.multihop.js'
import {
  getQuoteBlockTTLMs,
  getQuoteGasPriceTTLMs,
  getTTLMsByKey,
  msToSeconds,
} from './routeCacheTTL.js'
import { getTokenInfoFromRpcFile } from './tokenInfoFromRpcLoader.js'
import { getChainFromChainId, getErc20SymbolByChainAndAddress } from '../constants/chainAddresses.js'
import type { Chain } from '../types/chain.js'
import { Chain as ChainEnum } from '../types/chain.js'
import { Currency } from '../types/graphql.js'
import { getTokenInfoOnChain } from '../routes/tradingApi/services/onChainAnalysis.js'
import { getGasPriceFromInfuraGasApi } from './infuraGasService.js'
import { isLocalRpcPreferred } from '../utils/rpcConfig.js'
import { withRpcOperationTimeout } from '../utils/rpcOperationTimeout.js'

/** Bound for provider.getGasPrice — Infura Gas API uses 8s; keep RPC under frontend quote SLA. */
const GET_GAS_PRICE_RPC_TIMEOUT_MS = 5_000

/** 配置缺省为 0 时仍须返回可解析的正整数区块串（routing-api E2E 等用 `block - 10` 做 fork，见 packages/routing-api/test/mocha/e2e/quote.full.ts） */
export function fallbackBlockNumberStringForChain(chainId: number): string {
  const n = loadQuoteServiceConfig().defaultBlockNumbers[chainId] ?? 0
  if (n > 0) {
    return String(n)
  }
  if (chainId === 1) {
    return '19000000'
  }
  return '0'
}

function isPositiveBlockNumberString(s: string | undefined): boolean {
  if (s == null || s === '') {
    return false
  }
  const n = Number.parseInt(s, 10)
  return Number.isFinite(n) && n > 0
}

/**
 * 获取当前区块号
 * ✅ 优化为本地数据优先：优先从本地 pools 数据获取，如果不可用则从 RPC 获取或使用默认值
 * ✅ 添加缓存层：区块号变化频繁，使用短 TTL（5秒）
 */
export async function getCurrentBlockNumber(chainId: number): Promise<string> {
  // ✅ blockInfo = 区块信息缓存（区块号/时间戳），非 tokenInfo；键格式 blockInfo:chainId，见 CacheKeyBuilder.blockInfo
  const cacheKey = CacheKeys.blockInfo(chainId)

  if (hasCached(cacheKey)) {
    const cached = getCached<string>(cacheKey)
    if (isPositiveBlockNumberString(cached ?? undefined)) {
      getLogger().debug('quoteService.blockchain: Block number cache HIT', { chainId, blockNumber: cached })
      return cached as string
    }
  }

  // ✅ 优先使用 multihop 的 graphPoolCache：命中则不再调用 getLocalPoolsByChainId（有区块号用缓存值，无则用 config 默认）
  const cached = getCachedBlockNumberForChain(chainId)
  if (cached.hit) {
    const blockNumberStr = isPositiveBlockNumberString(cached.blockNumber)
      ? cached.blockNumber!
      : fallbackBlockNumberStringForChain(chainId)
    setCached(cacheKey, blockNumberStr, getQuoteBlockTTLMs())
    return blockNumberStr
  }

  // Graph may still be warming (generateQuote parallel loadGraphPoolsForChain); use configured fallback.
  const fallbackBlockNumber = fallbackBlockNumberStringForChain(chainId)
  setCached(cacheKey, fallbackBlockNumber, getQuoteBlockTTLMs())
  return fallbackBlockNumber
}

/**
 *  计算链上交易预计 gas 使用量（用于链上交易预计 gas 成本计算，链上交易预计 gas 成本 = 链上交易预计 gas 使用量 * 链上 gas 价格，单位：wei，返回值单位：wei）
 */
export function estimateGasUsage(route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>, chainId: number): BigNumber {
  const config = loadQuoteServiceConfig()

  // 基础 gas 使用量（单跳交易预计 gas 使用量恒定）
  const baseGas = BigNumber.from(config.baseGasUsage)

  // 根据路由跳数增加预计 gas 使用量
  const totalHops = route.reduce((sum, path) => sum + path.length, 0)
  const additionalGasPerHop = BigNumber.from(config.additionalGasPerHop)
  const hopsGas = additionalGasPerHop.mul(totalHops - 1) // 第一跳已包含在 baseGas 中视为恒定不计入

  // 根据链 ID 调整预计 gas 使用量（L2 链通常 gas 使用量不同）
  const multiplier = config.gasPriceMultipliers[chainId] || 1
  const chainMultiplier = BigNumber.from(Math.floor(multiplier * 100)).div(100)

  const totalGas = baseGas.add(hopsGas).mul(chainMultiplier)
  return totalGas
}

/**
 * 桥接操作（源链发起）的预估 gas 使用量
 * 使用配置的 bridgeGasUsage 并按链的 gasPriceMultipliers 调整
 */
export function getBridgeGasEstimate(chainId: number): BigNumber {
  const config = loadQuoteServiceConfig()
  const baseBridgeGas = BigNumber.from(config.bridgeGasUsage)
  const multiplier = config.gasPriceMultipliers[chainId] ?? 1
  const chainMultiplier = BigNumber.from(Math.floor(multiplier * 100)).div(100)
  return baseBridgeGas.mul(chainMultiplier)
}

/**
 * 获取当前链上最高 gas 价格（wei）
 * 用于链上交易预计 gas 成本计算，链上交易预计 gas 成本 = 链上交易预计 gas 使用量 * 链上最高 gas 价格（最大值），单位：wei，返回值单位：wei
 * ✅ 优化为本地数据优先：优先使用默认 gas 价格（本地配置），如果不可用则从 RPC 获取
 * ✅ 添加缓存层：gas 价格变化频繁，使用短 TTL（10秒）
 *
 * IMPORTANT: 返回值是 BigNumber，使用时需要调用 .toString() 转换为字符串格式（wei 单位）
 * 以匹配前端期望的 gasPriceWei?: string 格式
 */
export async function getGasPrice(chainId: number): Promise<BigNumber> {
  // ✅ 检查缓存（gas 价格变化频繁，使用短 TTL）
  const cacheKey = CacheKeys.gasPrice(chainId)
  if (hasCached(cacheKey)) {
    const cached = getCached<string>(cacheKey)
    if (cached) {
      getLogger().debug('quoteService.blockchain: Gas price cache HIT', { chainId, gasPrice: cached })
      return BigNumber.from(cached)
    }
  }

  try {
    // Local Anvil exclusive: skip Infura Gas API (same policy as skip eth_estimateGas /
    // skip provider.getGasPrice). Cache-miss Infura HTTP (~8s) caused create_swap Slow Request.
    const preferLocalRpc = isLocalRpcPreferred()

    // ✅ 优先级 0: Infura Gas API（生产 / 非本地 fork）
    if (!preferLocalRpc) {
      const fromInfura = await getGasPriceFromInfuraGasApi(chainId)
      if (fromInfura && fromInfura.gt(0)) {
        setCached(cacheKey, fromInfura.toString(), getQuoteGasPriceTTLMs())
        return fromInfura
      }
    }

    // ✅ 优先级 1: 使用默认 gas 价格（本地配置）
    const config = loadQuoteServiceConfig()
    const defaultGasPrice = config.defaultGasPrices[chainId]
    if (defaultGasPrice) {
      const gasPrice = BigNumber.from(defaultGasPrice)
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.blockchain: Gas price from local config (priority 1)', { chainId, gasPrice: defaultGasPrice })
      }
      setCached(cacheKey, gasPrice.toString(), getQuoteGasPriceTTLMs())
      return gasPrice
    }

    // ✅ 优先级 2: RPC provider.getGasPrice()（本地 Anvil 时跳过，避免 fork RPC 阻塞）
    if (process.env.USE_LOCAL_ONLY !== 'true' && !preferLocalRpc) {
      try {
        const { getRpcProviderByChainIdForQuote } = await import('../utils/rpc.js')
        const provider = getRpcProviderByChainIdForQuote(chainId, true)
        if (provider) {
          const gasPrice = await withRpcOperationTimeout(
            provider.getGasPrice(),
            GET_GAS_PRICE_RPC_TIMEOUT_MS,
            'provider.getGasPrice',
          )
          if (gasPrice && gasPrice.gt(0)) {
            setCached(cacheKey, gasPrice.toString(), getQuoteGasPriceTTLMs())
            return gasPrice
          }
        }
      } catch (_) {
        // 忽略超时/传输错误，继续回退
      }
    }

    // ✅ 优先级 3: 全局默认值 20 gwei
    const fallbackGasPrice = BigNumber.from('20000000000') // 默认 20 gwei
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.blockchain: Using fallback gas price', { chainId, gasPrice: fallbackGasPrice.toString() })
    }
    setCached(cacheKey, fallbackGasPrice.toString(), getQuoteGasPriceTTLMs())
    return fallbackGasPrice
  } catch (error) {
    getLogger().warn('quoteService.blockchain', 'getGasPrice', 'Failed to get gas price, using fallback value', {
      error: getErrorMessage(error),
      chainId,
    })
    const fallbackGasPrice = BigNumber.from('20000000000') // 20 gwei 作为最终回退值
    setCached(cacheKey, fallbackGasPrice.toString(), getQuoteGasPriceTTLMs())
    return fallbackGasPrice
  }
}

/**
 * Token 查询输入参数（用于批量查询）
 */
export interface TokenInfoQueryInput {
  /** Token 地址 */
  tokenAddress: string
  /** 链 ID */
  chainId: number
  /** 请求上下文（可选，用于日志记录和调试） */
  context?: Record<string, unknown>
}

/**
 * Token 信息查询结果
 */
export interface TokenInfoResult {
  /** Token 地址 */
  tokenAddress: string
  /** 链 ID */
  chainId: number
  /** Token 信息（如果查询成功） */
  tokenInfo: { decimals: number; symbol: string; name: string } | null
  /** 是否来自缓存 */
  fromCache?: boolean
  /** 错误信息（如果查询失败） */
  error?: string
  /** 市场数据（可选，如果启用 useMarketData） */
  marketData?: {
    price?: number
    priceChange24h?: number
    volume24h?: number
    totalValueLocked?: number
  } | null
  /** 项目数据（可选，如果启用 useProjectData） */
  projectData?: {
    id?: string
    name?: string
    logoUrl?: string
    safetyLevel?: string
  } | null
}

/**
 * 批量查询 Token 信息选项
 */
export interface TokenInfoBatchQueryOptions {
  /** 是否启用缓存 */
  enableCache?: boolean
  /** 缓存 TTL（秒） */
  cacheTTL?: number
  /** 批处理大小 */
  batchSize?: number
  /** 并发数 */
  concurrency?: number
  /** 是否使用批量查询服务（tokenBatchService） */
  useBatchService?: boolean
  /** 是否获取市场数据（集成 tokenMarketService） */
  useMarketData?: boolean
  /** 是否获取项目数据（集成 tokenProjectBatchService） */
  useProjectData?: boolean
  /** 请求上下文（用于日志） */
  context?: Record<string, unknown>
}

/**
 * 批量查询多个 Token 信息
 *
 * ✅ 集成批量查询服务，优化性能：
 * - 使用 tokenBatchService 进行批量查询
 * - 自动去重和缓存
 * - 支持并发控制和批处理
 * - 完全匹配 GraphQL Token 类型
 *
 * @param queries - Token 查询参数数组
 * @param options - 查询选项
 * @returns Token 信息查询结果数组（与输入一一对应）
 */
export async function getTokenInfoBatch(
  queries: TokenInfoQueryInput[],
  options: TokenInfoBatchQueryOptions = {}
): Promise<TokenInfoResult[]> {
  const {
    enableCache = true,
    cacheTTL = msToSeconds(getTTLMsByKey(CacheKeys.token({ chain: AddressValidator.validateChainFromChainIdSafe(queries[0].chainId, 'chainId') as Chain, address: queries[0].tokenAddress || '' }))),
    batchSize = 50,
    concurrency = 5,
    useBatchService = true,
    useMarketData = true, // ✅ 默认启用，按需禁用
    useProjectData = true, // ✅ 默认启用，按需禁用
    context = {},
  } = options

  if (queries.length === 0) {
    throw new Error('No queries provided to getTokenInfoBatch; empty queries array is not allowed')
  }

  // ✅ 如果启用批量查询服务且查询数量 > 1，使用 tokenBatchService
  if (useBatchService && queries.length > 1) {
    try {
      // ✅ 转换查询格式：TokenInfoQueryInput[] -> TokenQueryInput[]
      const tokenQueries = queries.map((query) => {
        try {
          const chain = AddressValidator.validateChainFromChainIdSafe(query.chainId, 'chainId')
          if (!chain) {
            return null
          }

          // ✅ 与 validation 统一：用 parseCurrency 得到规范化 address
          const parsed = AddressValidator.parseCurrency(chain, query.tokenAddress)
          const address = parsed.address || undefined

          return {
            chain,
            address,
            context: { ...context, originalChainId: query.chainId, originalAddress: query.tokenAddress },
          }
        } catch {
          throw new Error(`Invalid query input: ${query.tokenAddress} on chain ${query.chainId} in getTokenInfoBatch`)
        }
      }).filter((q): q is NonNullable<typeof q> => q !== null)

      if (tokenQueries.length === 0) {
        throw new Error('All queries are invalid; empty tokenQueries array is not allowed in getTokenInfoBatch')
      }

      // ✅ 使用 tokenBatchService 批量查询
      const { batchQueryTokens } = await import('../graphql/services/tokenBatchService.js')
      const batchResults = await batchQueryTokens(tokenQueries, {
        enableCache,
        cacheTTL,
        batchSize,
        concurrency,
        useFullQuery: options.useMarketData || options.useProjectData, // 如果需要市场或项目数据，使用完整查询
        context,
      })

      // ✅ 如果需要市场数据，批量查询市场数据（集成 tokenMarketService）
      const marketDataMap = new Map<string, TokenInfoResult['marketData']>()
      if (options.useMarketData) {
        try {
          const { getTokenMarketData } = await import('../graphql/services/tokenMarketService.js')
          const marketPromises = tokenQueries.map(async (query, index) => {
            try {
              // ✅ 确保 address 不为 undefined
              if (!query.address) {
                throw new Error(`Missing address for query: ${query.chain}:${query.address?.toLowerCase() ?? 'undefined'} in getTokenInfoBatch`)
              }
              const { Currency } = await import('../types/graphql.js')
              const market = await getTokenMarketData(query.chain, query.address, Currency.Usd)
              if (market && market.price?.value) {
                const queryKey = `${queries[index]?.chainId}:${queries[index]?.tokenAddress.toLowerCase()}`
                return {
                  key: queryKey,
                  data: {
                    price: market.price.value,
                    // ✅ TokenMarketData 只包含 price 和 totalValueLocked，不包含 priceChange24h 和 volume24h
                    // TokenMarketData only contains price and totalValueLocked, not priceChange24h and volume24h
                    priceChange24h: undefined, // 如果需要，可以从其他数据源获取
                    volume24h: undefined, // 如果需要，可以从其他数据源获取
                    totalValueLocked: market.totalValueLocked?.value ?? undefined,
                  },
                }
              }
            } catch {
              // 忽略单个市场数据查询失败
            }
            throw new Error(`Failed to fetch market data for query: ${query.chain}:${query.address?.toLowerCase() ?? 'undefined'} in getTokenInfoBatch`)
          })
          const marketResults = await Promise.allSettled(marketPromises)
          marketResults.forEach((result) => {
            if (result.status === 'fulfilled' && result.value) {
              marketDataMap.set(result.value.key, result.value.data)
            }
          })
        } catch (error) {
          getLogger().debug('quoteService.blockchain', 'getTokenInfoBatch', 'Failed to fetch market data', {
            error: getErrorMessage(error),
          })
          throw new Error(`Failed to fetch market data in getTokenInfoBatch: ${getErrorMessage(error)}`)
        }
      }

      // ✅ 如果需要项目数据，批量查询项目数据（集成 tokenProjectBatchService）
      const projectDataMap = new Map<string, TokenInfoResult['projectData']>()
      if (options.useProjectData) {
        try {
          const { batchQueryTokenProjectsSimple } = await import('../graphql/services/tokenProjectBatchService.js')
          const projectInputs = tokenQueries.map((query, index) => ({
            chain: query.chain,
            address: query.address || '',
            // ✅ 传递 context（合并全局 context 和查询级别的 context）
            // Pass context (merge global context and query-level context)
            context: {
              ...context,
              ...(queries[index]?.context || {}),
            },
          }))
          const projectResults = await batchQueryTokenProjectsSimple(projectInputs, {
            enableCache,
            cacheTTL,
            batchSize,
            concurrency,
            context,
          })
          projectResults.forEach((project, index) => {
            if (project) {
              const queryKey = `${queries[index]?.chainId}:${queries[index]?.tokenAddress.toLowerCase()}`
              projectDataMap.set(queryKey, {
                id: project.id,
                name: project.name ?? undefined,
                logoUrl: project.logoUrl ?? project.logo?.url ?? undefined,
                safetyLevel: project.safetyLevel ?? undefined,
              })
            }
          })
        } catch (error) {
          getLogger().debug('quoteService.blockchain', 'getTokenInfoBatch', 'Failed to fetch project data', {
            error: getErrorMessage(error),
          })
          throw new Error(`Failed to fetch project data in getTokenInfoBatch: ${getErrorMessage(error)}`)
        }
      }

      // ✅ 构建结果映射
      const resultMap = new Map<string, TokenInfoResult>()
      batchResults.forEach((result, index) => {
        const query = queries[index]
        if (!query) {
          throw new Error(`Invalid query result: ${index} in getTokenInfoBatch`)
        }

        const queryKey = `${query.chainId}:${query.tokenAddress.toLowerCase()}`
        const token = result.token
        if (token) {
          resultMap.set(queryKey, {
            tokenAddress: query.tokenAddress,
            chainId: query.chainId,
            tokenInfo: {
              decimals: token.decimals ?? 18,
              symbol: token.symbol || UNKNOWN_TOKEN_SYMBOL,
              name: token.name || 'Unknown Token',
            },
            fromCache: result.fromCache,
            marketData: options.useMarketData ? (marketDataMap.get(queryKey) ?? null) : undefined,
            projectData: options.useProjectData ? (projectDataMap.get(queryKey) ?? null) : undefined,
          })
        } else {
          resultMap.set(queryKey, {
            tokenAddress: query.tokenAddress,
            chainId: query.chainId,
            tokenInfo: null,
            error: result.error || 'Token not found',
            marketData: options.useMarketData ? null : undefined,
            projectData: options.useProjectData ? null : undefined,
          })
        }
      })

      // ✅ 返回结果，与原始输入顺序一致
      return queries.map((query) => {
        const key = `${query.chainId}:${query.tokenAddress.toLowerCase()}`
        const result = resultMap.get(key)
        if (result) {
          return result
        }
        // 如果批量查询中没有结果，回退到单个查询
        return {
          tokenAddress: query.tokenAddress,
          chainId: query.chainId,
          tokenInfo: null,
          error: 'Query not found in batch results',
        }
      })
    } catch (error) {
      getLogger().debug('quoteService.blockchain', 'getTokenInfoBatch', 'Batch service failed, falling back to individual queries', {
        error: getErrorMessage(error),
        queryCount: queries.length,
      })
      // 批量查询失败，回退到单个查询
      throw new Error(`Batch service failed in getTokenInfoBatch: ${getErrorMessage(error)}`)
    }
  }

  // ✅ 回退到单个查询（并行执行）
  // Fallback to individual queries (parallel execution)
  const results = await Promise.allSettled(
    queries.map((query) => getTokenInfo(query.tokenAddress, query.chainId))
  )

  // ✅ 如果需要市场数据或项目数据，在单个查询模式下也获取
  // If market data or project data is needed, fetch them in individual query mode as well
  const marketDataMap = new Map<string, TokenInfoResult['marketData']>()
  const projectDataMap = new Map<string, TokenInfoResult['projectData']>()

  if (useMarketData || useProjectData) {
    const enrichedPromises = queries.map(async (query, index) => {
      try {
        const chain = AddressValidator.validateChainFromChainIdSafe(query.chainId, 'chainId')
        if (!chain) {
          throw new Error(`Invalid chain for query: ${query.chainId} in getTokenInfoBatch; chain not found`)
        }

        // ✅ 先解析为 Currency，再按类型取 address（与 getLogoUrlForToken、quote 一致）
        const currency = currencyFromChainIdAndAddress(query.chainId, query.tokenAddress)
        let address: string | undefined
        if (currency && isNativeCurrency(currency)) {
          address = AddressValidator.getNativeAddress(chain)
        } else if (currency && isToken(currency)) {
          address = currency.address
        } else {
          address = AddressValidator.normalizeToken(chain, query.tokenAddress) ||
                    AddressValidator.normalizeNative(chain, query.tokenAddress) ||
                    query.tokenAddress
        }

        const queryKey = `${query.chainId}:${query.tokenAddress.toLowerCase()}`
        let marketData: TokenInfoResult['marketData'] = undefined
        let projectData: TokenInfoResult['projectData'] = undefined

        // ✅ 获取市场数据
        if (useMarketData && address) {
          try {
            const { getTokenMarketData } = await import('../graphql/services/tokenMarketService.js')
            const { Currency } = await import('../types/graphql.js')
            const market = await getTokenMarketData(chain, address, Currency.Usd)
            if (market && market.price?.value) {
              marketData = {
                price: market.price.value,
                priceChange24h: undefined,
                volume24h: undefined,
                totalValueLocked: market.totalValueLocked?.value ?? undefined,
              }
            } else {
              throw new Error(`No market data found for query: ${chain}:${address?.toLowerCase() ?? 'undefined'} in getTokenInfoBatch`)
            }
          } catch (error) {
            throw new Error(`Failed to fetch market data in getTokenInfoBatch: ${chain}:${address?.toLowerCase() ?? 'undefined'}: ${getErrorMessage(error)}`)
          }
        }

        // ✅ 获取项目数据
        if (useProjectData && address) {
          try {
            const { batchQueryTokenProjectsSimple } = await import('../graphql/services/tokenProjectBatchService.js')
            const projectResults = await batchQueryTokenProjectsSimple(
              [{ chain, address: address || '', context: {} }],
              {
                enableCache,
                cacheTTL,
                batchSize: 1,
                concurrency: 1,
                context,
              }
            )
            const project = projectResults[0]
            if (project) {
              projectData = {
                id: project.id,
                name: project.name ?? undefined,
                logoUrl: project.logoUrl ?? project.logo?.url ?? undefined,
                safetyLevel: project.safetyLevel ?? undefined,
              }
            } else {
              throw new Error(`No project data found for query: ${chain}:${address?.toLowerCase() ?? 'undefined'} in getTokenInfoBatch`)
            }
          } catch (error) {
            throw new Error(`Failed to fetch project data in getTokenInfoBatch: ${chain}:${address?.toLowerCase() ?? 'undefined'}: ${getErrorMessage(error)}`)
          }
        }

        return { index, queryKey, marketData, projectData }
      } catch (error) {
        throw new Error(`Failed to fetch market or project data in getTokenInfoBatch: ${query.chainId}:${query.tokenAddress.toLowerCase()}: ${getErrorMessage(error as Error)}`)
      }
    })

    const enrichedResults = await Promise.allSettled(enrichedPromises)
    enrichedResults.forEach((result) => {
      if (result.status === 'fulfilled' && result.value && result.value.queryKey) {
        if (result.value.marketData !== undefined) {
          marketDataMap.set(result.value.queryKey, result.value.marketData)
        }
        if (result.value.projectData !== undefined) {
          projectDataMap.set(result.value.queryKey, result.value.projectData)
        }
      }
    })
  }

  return results.map((result, index) => {
    const query = queries[index]
    const queryKey = `${query.chainId}:${query.tokenAddress.toLowerCase()}`

    if (result.status === 'fulfilled') {
      return {
        tokenAddress: query.tokenAddress,
        chainId: query.chainId,
        tokenInfo: result.value,
        fromCache: false,
        marketData: useMarketData ? (marketDataMap.get(queryKey) ?? null) : undefined,
        projectData: useProjectData ? (projectDataMap.get(queryKey) ?? null) : undefined,
      }
    } else {
      throw new Error(`Failed to fetch token info in getTokenInfoBatch: ${query.chainId}:${query.tokenAddress.toLowerCase()}: ${getErrorMessage(result.reason as Error)}`)
    }
  })
}

/**
 * 获取代币信息（decimals, symbol, name）
 *
 * ✅ 优先级顺序：缓存与本地数据优先，避免无谓 RPC 超时；有本地数据时不再调链上
 * 0. Quote 专用缓存（命中则直接返回）
 * 1. tokenInfoFromRpc.json（脚本预拉取的链上数据）
 * 2. chainified list（tokenlist.json）/ quoteDataService
 * 3. GraphQL token 缓存 + tokenBatchService
 * 4. chainAddresses（ERC20_ADDRESSES）
 * 5. 实时 RPC/合约（仅当本地无数据时）；USE_LOCAL_ONLY 时跳过
 * 6. RPC 再试（若步骤 5 未执行）
 * 7. 原生代币回退 / 默认值
 *
 * ✅ 原生/0x0000 不调合约，直接走 getNativeDisplayByChainId
 * ✅ decimals 必须来自实际数据源（链上 / token list，与前端 chainInfo、token-lists、sdk-core Token 一致）；
 *    ERC20 的 decimals 为 0 视为无效，不采用该结果，继续下一优先级或最终 fallback（18），不猜测“稳定币改 6”。
 *    链上来源：onChainAnalysis.getTokenInfoOnChain 在链返回 0 时已返回 null，由本函数尝试 quoteDataService / token list 等。
 */
export async function getTokenInfo(tokenAddress: string, chainId: number): Promise<{ decimals: number; symbol: string; name: string }> {
  const cacheKey = `quote:tokenInfo:${chainId}:${tokenAddress ?? ''}`
  let rpcTried = false

  /** ERC20 的 decimals 为 0 视为无效（链/list 实际不会返回 0），不采用该结果，返回 null 以尝试下一数据源 */
  const acceptDecimals = (info: { decimals: number }, isNative: boolean): boolean =>
    isNative || info.decimals > 0

  // ✅ 优先级 0：tokenInfoFromRpc.json（不依赖 chain 校验，任意 chainId 均可命中，避免未支持链直接抛错）
  if (tokenAddress && /^0x[a-f0-9]{40}$/i.test(tokenAddress)) {
    const fromFile = getTokenInfoFromRpcFile(chainId, tokenAddress)
    if (
      fromFile &&
      fromFile.symbol !== UNKNOWN_TOKEN_SYMBOL &&
      fromFile.name !== 'Unknown Token' &&
      acceptDecimals(fromFile, false)
    ) {
      setCached(cacheKey, fromFile, getTTLMsByKey(cacheKey))
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.blockchain: Token info from tokenInfoFromRpc file (priority 0, before chain validation)', {
          chainId,
          tokenAddress,
          symbol: fromFile.symbol,
        })
      }
      return fromFile
    }
  }

  const chain = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId')
  if (!chain) {throw new Error(`Failed to validate chain for getTokenInfo: ${chainId}`)}

  // ✅ 判断是否原生：原生不调合约，直接走 getNativeDisplayByChainId（与函数头注释一致）。
  // 不得先 await quoteDataService / GraphQL batch / RPC — 全量负载下那些路径可挂起整条 LIMIT_ORDER。
  const isNativeRequest = AddressValidator.parseCurrency(chain, tokenAddress).isNative
  if (isNativeRequest) {
    const nativeDisplay = getNativeDisplayByChainId(chainId)
    const nativeTokenInfo = {
      decimals: nativeDisplay.decimals,
      symbol: nativeDisplay.symbol,
      name: nativeDisplay.name,
    }
    setCached(cacheKey, nativeTokenInfo, getTTLMsByKey(cacheKey))
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.blockchain: Token info from native display (early return)', {
        chainId,
        tokenAddress,
        symbol: nativeDisplay.symbol,
      })
    }
    return nativeTokenInfo
  }

  // ✅ 优先级 1: Quote 专用缓存（命中则直接返回）
  // Soft-heal: invented decimals=18 for exotic tokens (e.g. ASTER 9) can live for days in this cache.
  // Prefer GraphQL token cache when it has an explicit non-18 decimals for the same address.
  if (hasCached(cacheKey)) {
    const cached = getCached<{ decimals: number; symbol: string; name: string }>(cacheKey)
    if (
      cached &&
      cached.symbol !== UNKNOWN_TOKEN_SYMBOL &&
      cached.name !== 'Unknown Token' &&
      acceptDecimals(cached, false)
    ) {
      if (cached.decimals === 18 && tokenAddress) {
        try {
          const gqlKey = CacheKeys.token({ chain, address: tokenAddress })
          if (hasCached(gqlKey)) {
            const gqlToken = getCached<{ decimals?: number | string; symbol?: string; name?: string }>(gqlKey)
            const rawDec = gqlToken?.decimals
            const hasExplicitDecimals =
              (typeof rawDec === 'number' && Number.isFinite(rawDec)) ||
              (typeof rawDec === 'string' && rawDec.trim() !== '' && Number.isFinite(Number(rawDec)))
            if (hasExplicitDecimals) {
              const gqlDecimals = typeof rawDec === 'number' ? rawDec : Number.parseInt(String(rawDec), 10)
              if (
                gqlDecimals !== 18 &&
                acceptDecimals({ decimals: gqlDecimals }, false)
              ) {
                const healed = {
                  decimals: gqlDecimals,
                  symbol: gqlToken?.symbol && gqlToken.symbol !== UNKNOWN_TOKEN_SYMBOL ? gqlToken.symbol : cached.symbol,
                  name: gqlToken?.name && gqlToken.name !== 'Unknown Token' ? gqlToken.name : cached.name,
                }
                setCached(cacheKey, healed, getTTLMsByKey(cacheKey))
                getLogger().debug('quoteService.blockchain: Healed quote tokenInfo cache from GraphQL decimals', {
                  chainId,
                  tokenAddress,
                  previousDecimals: cached.decimals,
                  decimals: healed.decimals,
                  symbol: healed.symbol,
                })
                return healed
              }
            }
          }
        } catch {
          /* keep cached */
        }
      }
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.blockchain: Token info cache HIT (priority 1)', { chainId, tokenAddress, symbol: cached.symbol })
      }
      return cached
    }
  }

  // ✅ 优先级 2（文件已在优先级 0 处理，此处再查一次以兼容旧缓存键）: 脚本预生成的 RPC 数据文件
  {
    const fromFile = getTokenInfoFromRpcFile(chainId, tokenAddress)
    if (
      fromFile &&
      fromFile.symbol !== UNKNOWN_TOKEN_SYMBOL &&
      fromFile.name !== 'Unknown Token' &&
      acceptDecimals(fromFile, false)
    ) {
      setCached(cacheKey, fromFile, getTTLMsByKey(cacheKey))
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.blockchain: Token info from tokenInfoFromRpc file (priority 2)', {
          chainId,
          tokenAddress,
          symbol: fromFile.symbol,
        })
      }
      return fromFile
    }
  }

  // ✅ 优先级 3: 从 chainified list（tokenlist.json）获取，有本地数据时不再调 RPC，避免超时刷屏
  try {
    const { getTokenInfoForQuote } = await import('./quoteDataService.js')
    const fromQuoteData = await getTokenInfoForQuote(chainId, tokenAddress)
    if (fromQuoteData) {
      const tokenInfo = fromQuoteData
      if (!acceptDecimals(tokenInfo, false)) {
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug('quoteService.blockchain: quoteDataService returned decimals 0 for ERC20, skipping', {
            chainId,
            tokenAddress,
          })
        }
      } else {
        setCached(cacheKey, tokenInfo, getTTLMsByKey(cacheKey))
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug('quoteService.blockchain: Token info from quoteDataService (chainified list, priority 2)', {
            chainId,
            tokenAddress,
            symbol: tokenInfo.symbol,
          })
        }
        return tokenInfo
      }
    }
  } catch (quoteDataError) {
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.blockchain: quoteDataService check failed', {
        chainId,
        tokenAddress,
        error: getErrorMessage(quoteDataError),
      })
    }
  }

  // ✅ 优先级 3: 检查 GraphQL token 缓存（复用 GraphQL 的 token 缓存，集成 tokenBatchService）
  // Priority 3: Check GraphQL token cache (reuse GraphQL's token cache, integrated with tokenBatchService)
  try {
    const chain = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId')
    if (chain) {
      // 构建 GraphQL token 缓存键（透传实际参数）
      const graphQLCacheKey = CacheKeys.token({ chain, address: tokenAddress ?? undefined })

      if (hasCached(graphQLCacheKey)) {
        const cachedToken = getCached<any>(graphQLCacheKey)
        if (cachedToken && typeof cachedToken === 'object') {
          // 从缓存的 Token 对象中提取 decimals、symbol、name。
          // 缺省 decimals 不得发明 18 并写入 quote 缓存（会把 8-dec 资产当 18 算穿报价）；跳过本层继续 tokenlist/RPC。
          const rawDec = cachedToken.decimals
          const hasExplicitDecimals =
            (typeof rawDec === 'number' && Number.isFinite(rawDec)) ||
            (typeof rawDec === 'string' && rawDec.trim() !== '' && Number.isFinite(Number(rawDec)))
          if (!hasExplicitDecimals) {
            // fall through to next data source
          } else {
          const decimals = typeof rawDec === 'number' ? rawDec : Number.parseInt(String(rawDec), 10)
          const symbol = cachedToken.symbol ?? UNKNOWN_TOKEN_SYMBOL
          const name = cachedToken.name ?? 'Unknown Token'

          // ✅ 如果缓存中有有效数据，使用缓存（但跳过 UNKNOWN 值，继续查找）；decimals 0 视为无效，不采用
          // If cache has valid data, use cache (but skip UNKNOWN values, continue searching); reject decimals 0 for ERC20
          if (
            symbol !== UNKNOWN_TOKEN_SYMBOL &&
            name !== 'Unknown Token' &&
            acceptDecimals({ decimals }, false)
          ) {
            const tokenInfo = { decimals, symbol, name }
            setCached(cacheKey, tokenInfo, getTTLMsByKey(cacheKey))

            if (process.env.VERBOSE_LOGS === 'true') {
              getLogger().debug('quoteService.blockchain: Token info from GraphQL cache (priority 3)', {
                chainId,
                tokenAddress,
                symbol,
                cacheKey: graphQLCacheKey,
              })
            }
            return tokenInfo
          }
          }
        }
      }

      // ✅ 如果缓存未命中，尝试使用 tokenBatchService 查询（集成批量查询服务）
      // If cache miss, try using tokenBatchService (integrated batch query service)
      try {
        const { batchQueryTokensSimple } = await import('../graphql/services/tokenBatchService.js')

        const batchResults = await batchQueryTokensSimple(
          [{ chain, address: tokenAddress || undefined, context: {} }],
          {
            enableCache: true,
            cacheTTL: msToSeconds(getTTLMsByKey(CacheKeys.token({ chain, address: tokenAddress ?? undefined }))),
            useFullQuery: false, // 只查询基本信息
            batchSize: 1,
            concurrency: 1,
            context: {},
          }
        )

        if (batchResults.length > 0 && batchResults[0]) {
          const token = batchResults[0]
          // Align with GraphQL-cache branch: never invent decimals=18 and write quote cache
          // (exotic 9-dec tokens would inflate EXACT_OUTPUT quote raw by ~10^9).
          const rawDec = token.decimals
          const hasExplicitDecimals =
            (typeof rawDec === 'number' && Number.isFinite(rawDec)) ||
            (typeof rawDec === 'string' && String(rawDec).trim() !== '' && Number.isFinite(Number(rawDec)))
          if (!hasExplicitDecimals) {
            // fall through to tokenlist / RPC
          } else {
          const decimals = typeof rawDec === 'number' ? rawDec : Number.parseInt(String(rawDec), 10)
          const symbol = token.symbol || UNKNOWN_TOKEN_SYMBOL
          const name = token.name || 'Unknown Token'

          if (
            symbol !== UNKNOWN_TOKEN_SYMBOL &&
            name !== 'Unknown Token' &&
            acceptDecimals({ decimals }, false)
          ) {
            const tokenInfo = { decimals, symbol, name }
            setCached(cacheKey, tokenInfo, getTTLMsByKey(cacheKey))

            if (process.env.VERBOSE_LOGS === 'true') {
              getLogger().debug('quoteService.blockchain: Token info from tokenBatchService (priority 3)', {
                chainId,
                tokenAddress,
                symbol,
              })
            }
            return tokenInfo
          }
          }
        }
      } catch (batchServiceError) {
        // tokenBatchService 查询失败，继续使用原有逻辑（RPC / 最终 fallback），保证任意 token/链 都有合法 decimals
        if (process.env.VERBOSE_LOGS === 'true') {
          getLogger().debug('quoteService.blockchain: tokenBatchService query failed, using fallback', {
            chainId,
            tokenAddress,
            error: getErrorMessage(batchServiceError),
          })
        }
      }
    }
  } catch (graphQLCacheError) {
    // GraphQL 缓存检查失败，继续使用原有逻辑（RPC / 最终 fallback），保证任意 token/链 都有合法 decimals
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.blockchain: GraphQL cache check failed, using fallback', {
        chainId,
        tokenAddress,
        error: getErrorMessage(graphQLCacheError),
      })
    }
  }

  // ✅ 优先级 3b: 再次检查 quote 专用缓存（向后兼容）
  if (hasCached(cacheKey)) {
    const cached = getCached<{ decimals: number; symbol: string; name: string }>(cacheKey)
    if (
      cached &&
      cached.symbol !== UNKNOWN_TOKEN_SYMBOL &&
      cached.name !== 'Unknown Token' &&
      acceptDecimals(cached, false)
    ) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.blockchain: Token info cache HIT (priority 3b)', { chainId, tokenAddress, symbol: cached.symbol })
      }
      return cached
    }
  }

  // ✅ 优先级 4a: 扩展链包装原生（Linea WETH 等）— WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID / WETH9
  if (tokenAddress) {
    const wrappedAddr = WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID[chainId]
    if (wrappedAddr && wrappedAddr.toLowerCase() === tokenAddress.toLowerCase()) {
      const wrapped = getWrappedNativeTokenInfoForRoute(chainId)
      const weth9 = getWeth9ForChainId(chainId)
      const tokenInfo = {
        decimals: wrapped.decimals,
        symbol: wrapped.symbol,
        name: weth9?.name ?? `Wrapped ${wrapped.symbol}`,
      }
      setCached(cacheKey, tokenInfo, getTTLMsByKey(cacheKey))
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.blockchain: Token info from wrapped native metadata (priority 4a)', {
          chainId,
          tokenAddress,
          symbol: tokenInfo.symbol,
        })
      }
      return tokenInfo
    }
  }

  // ✅ 优先级 4: 从 chainAddresses 获取（仅 ERC20_ADDRESSES 中配置的 token，如 MNW）
  const chainForErc20 = getChainFromChainId(chainId)
  if (chainForErc20) {
    const addressForErc20 = (tokenAddress || '').toLowerCase()
    const erc20Symbol = getErc20SymbolByChainAndAddress(chainForErc20, addressForErc20)
    if (erc20Symbol) {
      const tokenInfoFromChainAddresses = { decimals: 18, symbol: erc20Symbol, name: erc20Symbol }
      setCached(cacheKey, tokenInfoFromChainAddresses, getTTLMsByKey(cacheKey))
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.blockchain: Token info from chainAddresses (priority 4)', {
          chainId,
          tokenAddress,
          symbol: erc20Symbol,
        })
      }
      return tokenInfoFromChainAddresses
    }
  }

  // ✅ 优先级 5: 实时 RPC/合约（仅当本地无数据时）；USE_LOCAL_ONLY 时跳过；链上返回 decimals 0 视为无效，不采用
  if (process.env.USE_LOCAL_ONLY !== 'true') {
    rpcTried = true
    const fromChain = await getTokenInfoOnChain(tokenAddress, chainId)
    if (
      fromChain &&
      fromChain.symbol !== UNKNOWN_TOKEN_SYMBOL &&
      fromChain.name !== 'Unknown Token' &&
      acceptDecimals(fromChain, false)
    ) {
      setCached(cacheKey, fromChain, getTTLMsByKey(cacheKey))
      getLogger().debug('quoteService.blockchain: Token info from RPC (priority 5, onChainAnalysis)', {
        chainId,
        tokenAddress,
        symbol: fromChain.symbol,
        name: fromChain.name,
      })
      return fromChain
    }
    if (fromChain === null && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.blockchain: RPC (priority 5) failed, falling back', { chainId, tokenAddress })
    }
  }

  // ✅ 优先级 6: 若未在优先级 5 尝试过 RPC，此处再试；失败则落入最终 fallback；链上返回 decimals 0 视为无效，不采用
  if (!rpcTried && process.env.USE_LOCAL_ONLY !== 'true') {
    const fromChain = await getTokenInfoOnChain(tokenAddress, chainId)
    if (fromChain && acceptDecimals(fromChain, false)) {
      const tokenInfo = {
        decimals: fromChain.decimals,
        symbol: fromChain.symbol || UNKNOWN_TOKEN_SYMBOL,
        name: fromChain.name || 'Unknown Token',
      }
      setCached(cacheKey, tokenInfo, getTTLMsByKey(cacheKey))
      getLogger().debug('quoteService.blockchain: Token info from RPC (priority 6 fallback, onChainAnalysis)', {
        chainId,
        tokenAddress,
        symbol: tokenInfo.symbol,
      })
      return tokenInfo
    }
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.blockchain: RPC (priority 6) returned null, using defaults', { chainId, tokenAddress })
    }
  }

  // 如果所有方法都失败，返回默认值（保证任意 token/链 都有合法 decimals，不抛错）。
  // 不缓存发明的 decimals:18 — 否则会污染后续 hop 计算；下一请求仍可走 tokenlist/RPC。
  getLogger().warn('quoteService.blockchain', 'getTokenInfo', 'Failed to fetch token info from both local data and RPC, using defaults', {
    tokenAddress,
    chainId,
  })
  return { decimals: 18, symbol: UNKNOWN_TOKEN_SYMBOL, name: 'Unknown Token' }
}

/**
 * 获取代币 USD 价格（derivedETH 锚定，与 convert 同源）
 *
 * 用于报价中的 USD 估价（如 gas 成本以输出代币/USD 计价），与 convert 的 resolveDerivedETH + bundle 使用同一数据源：
 * 1) getPriceInUsdFromChainAndAddress（含稳定币 $1 锚定、原生 CoinGecko 回退）
 * 2) resolveDerivedETH × bundle.ethPriceUSD（原生无 WETH 价时 derivedETH≈1）
 *
 * @param chainId - 链 ID
 * @param tokenAddress - 代币地址或原生占位符（DEFAULT_NATIVE_ADDRESS/0x0000/ETH 等）
 * @returns USD 单价（per token），失败或缺失时返回 null
 */
function nativeCurrencyForChain(chain: Chain): Currency {
  return chain === ChainEnum.Polygon ? Currency.Matic : Currency.Eth
}

export async function resolveDerivedETHForQuoteToken(
  chainId: number,
  tokenAddress: string,
  ethPriceUSD: number,
): Promise<number> {
  const { resolveDerivedETH } = await import('../graphql/services/convertDataApiService.js')
  const { resolveQuoteTokenRef } = await import('./quoteDataService.js')
  const chain = getChainFromChainId(chainId)
  if (!chain || !(ethPriceUSD > 0)) {
    return 0
  }
  const ref = await resolveQuoteTokenRef(chainId, tokenAddress)
  const nativeCurrency = nativeCurrencyForChain(chain)
  if (ref.type === 'native') {
    return resolveDerivedETH(nativeCurrency, ethPriceUSD, chain, null)
  }
  if (ref.type === 'erc20') {
    return resolveDerivedETH(nativeCurrency, ethPriceUSD, chain, ref.address)
  }
  return 0
}

export async function getTokenPriceUSDForQuote(chainId: number, tokenAddress: string): Promise<number | null> {
  try {
    const { getPriceInUsdFromChainAndAddress, getBundle } = await import('../graphql/services/currencyService.js')
    const { resolveQuoteTokenRef } = await import('./quoteDataService.js')
    const chain = getChainFromChainId(chainId)
    if (!chain) {return null}

    const ref = await resolveQuoteTokenRef(chainId, tokenAddress)
    const directPrice =
      ref.type === 'native'
        ? await getPriceInUsdFromChainAndAddress(chain)
        : ref.type === 'erc20'
          ? await getPriceInUsdFromChainAndAddress(chain, ref.address)
          : null
    if (directPrice != null && Number.isFinite(directPrice) && directPrice > 0) {
      return directPrice
    }

    const bundle = await getBundle()
    if (!bundle?.ethPriceUSD) {return null}
    const ethPriceUSD = Number(bundle.ethPriceUSD)
    if (!(ethPriceUSD > 0)) {return null}

    const derivedETH = await resolveDerivedETHForQuoteToken(chainId, tokenAddress, ethPriceUSD)
    if (derivedETH > 0) {
      return derivedETH * ethPriceUSD
    }

    const lookupAddress =
      ref.type === 'native'
        ? tokenAddress
        : ref.type === 'erc20'
          ? ref.address
          : tokenAddress
    const upstreamUsd = await fetchUsdSpotPriceFromUpstreamGateway(chain, lookupAddress)
    if (upstreamUsd != null && Number.isFinite(upstreamUsd) && upstreamUsd > 0) {
      getLogger().debug('quoteService.blockchain', 'getTokenPriceUSDForQuote', 'Using upstream TokenSpotPrice USD', {
        chainId,
        tokenAddress,
        priceUsd: upstreamUsd,
      })
      return upstreamUsd
    }

    return null
  } catch (error) {
    getLogger().debug('quoteService.blockchain', 'getTokenPriceUSDForQuote', 'Failed to get token price', {
      chainId,
      tokenAddress,
      error: getErrorMessage(error),
    })
    return null
  }
}

/**
 * V4 Quoter returns quote amounts via revert data; decode selector + uint256 and nested WrappedError payloads.
 */
function decodeV4QuoterAmountFromRevert(revertData: string): string | null {
  if (!revertData.startsWith('0x') || revertData.length < 74) {
    return null
  }
  try {
    const afterSelector = revertData.slice(10)
    if (afterSelector.length >= 64) {
      try {
        const decoded = defaultAbiCoder.decode(['uint256'], `0x${afterSelector.slice(0, 64)}`)
        if (decoded?.[0] != null) {
          return decoded[0].toString()
        }
      } catch {
        // try nested payload
      }
    }
    if (revertData.length > 138) {
      const decoded = defaultAbiCoder.decode(['uint256'], `0x${revertData.slice(138)}`)
      if (decoded?.[0] != null) {
        return decoded[0].toString()
      }
    }
  } catch {
    // ignore decode error
  }
  return null
}

/**
 * v4 单池精确输入报价：eth_call V4Quoter.quoteExactInputSingle。
 * 无 RPC、未配置 Quoter、调用失败或无法解码时返回 null（无占位 1:1）。
 */
export async function quoteV4ExactInputSingle(
  chainId: number,
  poolKey: V4PoolKey,
  zeroForOne: boolean,
  amountIn: string
): Promise<{ amountOut: string } | null> {
  const { getV4QuoterAddress } = await import('./quoteService.addresses.js')
  const quoterAddress = getV4QuoterAddress(chainId)
  const { withQuoteRpcFallback } = await import('../utils/rpc.js')
  if (!quoterAddress) {
    return null
  }

  try {
    const { Interface } = await import('@ethersproject/abi')
    // Must be a single QuoteExactInputSingleParams tuple (nested PoolKey) — matches mainnet V4Quoter.
    const iface = new Interface([
      'function quoteExactInputSingle(((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) poolKey,bool zeroForOne,uint128 exactAmount,bytes hookData) params) returns (uint256 amountOut, uint256 gasEstimate)',
    ])
    const params = [
      {
        poolKey: {
          currency0: poolKey.currency0,
          currency1: poolKey.currency1,
          fee: poolKey.fee,
          tickSpacing: poolKey.tickSpacing,
          hooks: poolKey.hooks,
        },
        zeroForOne,
        exactAmount: amountIn,
        hookData: '0x',
      },
    ]
    const calldata = iface.encodeFunctionData('quoteExactInputSingle', params)

    return await withQuoteRpcFallback(chainId, async (provider) => {
      try {
        const result = await provider.call({
          to: quoterAddress,
          data: calldata,
        })
        if (result && result !== '0x') {
          const decoded = iface.decodeFunctionResult('quoteExactInputSingle', result)
          const amountOut = decoded?.amountOut?.toString() ?? decoded?.[0]?.toString()
          if (amountOut) {
            return { amountOut }
          }
        }
        throw new Error('V4Quoter quoteExactInputSingle returned empty')
      } catch (err: unknown) {
        const revertData = err && typeof err === 'object' && 'data' in err ? (err as { data?: string }).data : undefined
        if (revertData && typeof revertData === 'string') {
          const amountOut = decodeV4QuoterAmountFromRevert(revertData)
          if (amountOut != null) {
            return { amountOut }
          }
        }
        throw err
      }
    })
  } catch (err: unknown) {
    getLogger().debug('quoteService.blockchain', 'quoteV4ExactInputSingle', 'V4Quoter call failed', {
      chainId,
      error: getErrorMessage(err),
    })
  }

  return null
}

/**
 * v4 单池精确输出报价：eth_call V4Quoter.quoteExactOutputSingle。
 * 无 RPC、未配置 Quoter、调用失败或无法解码时返回 null（无占位 1:1）。
 */
export async function quoteV4ExactOutputSingle(
  chainId: number,
  poolKey: V4PoolKey,
  zeroForOne: boolean,
  amountOut: string
): Promise<{ amountIn: string } | null> {
  const { getV4QuoterAddress } = await import('./quoteService.addresses.js')
  const quoterAddress = getV4QuoterAddress(chainId)
  const { withQuoteRpcFallback } = await import('../utils/rpc.js')
  if (!quoterAddress) {
    return null
  }

  try {
    const { Interface } = await import('@ethersproject/abi')
    const iface = new Interface([
      'function quoteExactOutputSingle(((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) poolKey,bool zeroForOne,uint128 exactAmount,bytes hookData) params) returns (uint256 amountIn, uint256 gasEstimate)',
    ])
    const params = [
      {
        poolKey: {
          currency0: poolKey.currency0,
          currency1: poolKey.currency1,
          fee: poolKey.fee,
          tickSpacing: poolKey.tickSpacing,
          hooks: poolKey.hooks,
        },
        zeroForOne,
        exactAmount: amountOut,
        hookData: '0x',
      },
    ]
    const calldata = iface.encodeFunctionData('quoteExactOutputSingle', params)

    return await withQuoteRpcFallback(chainId, async (provider) => {
      try {
        const result = await provider.call({
          to: quoterAddress,
          data: calldata,
        })
        if (result && result !== '0x') {
          const decoded = iface.decodeFunctionResult('quoteExactOutputSingle', result)
          const amountIn = decoded?.amountIn?.toString() ?? decoded?.[0]?.toString()
          if (amountIn) {
            return { amountIn }
          }
        }
        throw new Error('V4Quoter quoteExactOutputSingle returned empty')
      } catch (err: unknown) {
        const revertData = err && typeof err === 'object' && 'data' in err ? (err as { data?: string }).data : undefined
        if (revertData && typeof revertData === 'string') {
          const amountIn = decodeV4QuoterAmountFromRevert(revertData)
          if (amountIn != null) {
            return { amountIn }
          }
        }
        throw err
      }
    })
  } catch (err: unknown) {
    getLogger().debug('quoteService.blockchain', 'quoteV4ExactOutputSingle', 'V4Quoter call failed', {
      chainId,
      error: getErrorMessage(err),
    })
  }

  return null
}

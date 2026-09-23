/**
 * Quote Service Multi-Hop Routing
 *
 * Implements multi-hop routing for token swaps
 * Finds optimal paths through intermediate tokens (WETH, USDC, USDT, etc.)
 *
 * ✅ 子图优先：QUOTE_USE_SUBGRAPH_FIRST=true 且非 USE_LOCAL_ONLY 时 findDirectPools 先打子图（与 quoteService.getPoolsForQuote 一致）。
 * 缺 token 时先 hub-edge 子图富集进 graphPoolCache（ensureTokensCoveredInLocalGraph），再决定 fast-fail；
 * 避免 RLUSD 等仅有 hub 池的长尾 token 在直连池为空时被误杀。SOR 成功路由也会 seed 回本地图。
 *
 * ✅ 原生/0x0000 实现：findMultiHopRoute 内用 AddressValidator.parseCurrency(chain, tokenIn/Out) 规范化
 *    （0x0000...→该链 getNativeAddress）；poolTokenAddressMatches 使 native 与 wrapped 等价，池子匹配生效。
 */

import { BigNumber } from '@ethersproject/bignumber'
import { parseUnits } from '@ethersproject/units'
import { CurrencyAmount, Token, TradeType, sqrt, type Currency } from '@laotl5342/sdk-core'
import { LocalGraphRouteProvider, type LocalGraphPool, type MixedRouteTrade } from '@laotl5342/router-sdk'
import { Pair } from '@laotl5342/v2-sdk'
import { FeeAmount, Pool, TICK_SPACINGS, TickMath, nearestUsableTick } from '@laotl5342/v3-sdk'
import { DYNAMIC_FEE_FLAG, Pool as V4Pool } from '@uniswap/v4-sdk'
import { formatTokenInRouteDecimals } from '@uniswap/trading-api-route-types'
import JSBI from 'jsbi'
import { getLogger, logDebugWithDevWarnAndStderr } from '../utils/logger.js'
import { isV3PoolLike, isV4PoolLike } from './quoteAlphaRouter/sorSwapRouteToUraRoute.js'
import { resolveV4TickSpacingFromPoolId } from './v4PoolKeyUtils.js'
import { tokenInRouteFotFieldsFromLocal } from './quoteService.fotFees.js'

const ZERO_V4_HOOKS = '0x0000000000000000000000000000000000000000'

/** PoolKey.hooks must be a 20-byte address (same rules as v4PoolService.normalizeV4HooksForPoolKey). */
function normalizeV4HooksForGraph(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') {
    return ZERO_V4_HOOKS
  }
  const t = raw.trim().toLowerCase()
  if (!t.startsWith('0x')) {
    return ZERO_V4_HOOKS
  }
  const hex = t.slice(2)
  if (hex.length === 40) {
    return `0x${hex}`
  }
  if (hex.length >= 40) {
    return `0x${hex.slice(-40)}`
  }
  return ZERO_V4_HOOKS
}

/**
 * v4-sdk: fee with DYNAMIC_FEE_FLAG (0x800000) requires a non-zero hooks address.
 * Local JSON often has feeTier=8388608 and hook=null — skip before constructing Pool
 * (same invariant as `@uniswap/v4-sdk` Pool constructor).
 */
export function isV4DynamicFeeMissingHook(fee: number, hooks: string): boolean {
  const dynamic = (fee & DYNAMIC_FEE_FLAG) === DYNAMIC_FEE_FLAG
  if (!dynamic) {
    return false
  }
  return hooks === ZERO_V4_HOOKS
}
import { getLocalPoolsByChainId, getLocalPoolsForTokenPair } from '../graphql/services/localDataServicePools.js'
import {
  getWrappedNativeAddressByChainIdSync,
  getWrappedNativeAddressByChainId,
  getWrappedNativeAddressByChain,
  getStablecoinAddressByChain,
  getStablecoinSymbolsByChain,
} from '../constants/chainAddresses.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { getBridgeTokenAddressByChain } from './chainInfoService.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import type {
  ClassicPoolInRoute,
  PoolInfo,
  V2PairFromSubgraph,
  V3PoolInRoute,
  V2PoolInRoute,
} from './quoteService.types.js'
import { getSlowRouteBuildingWarnThresholdMs, shouldUseSubgraphFirstForQuote } from './config/quoteDataSourceConfig.js'
import { shouldSkipSubgraphWhenGraphPoolWarm } from './config/quoteSubgraphConfig.js'
import {
  isPositive,
  isValidSqrtPriceX96,
  stringToJSBIForTickMath,
  getTickAtSqrtRatioX96Safe,
  deriveV3SqrtRatioX96FromLocalPoolData,
  toBigIntSafeString,
  deriveSqrtPriceX96FromToken0Price,
  deriveSqrtPriceX96FromToken1Price,
  calculateSingleHopQuote,
  isValidRequestDecimals,
} from './quoteService.calculations.js'
import { safeToNumber } from './math-helpers/index.js'
import { getErrorMessage } from './error-helpers.js'
import { getCurrentTimestamp } from './time-helpers/index.js'
import { getGraphPoolCacheTTLMs, getQuoteBlockTTLMs } from './routeCacheTTL.js'
import { parseServiceEnvBool } from './config/parseServiceEnvBool.js'
import { setCached } from '../graphql/utils/graphQLcache.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import {
  loadPoolQualityGateConfigFromEnv,
  shouldKeepLocalPoolByQualityGate,
} from './poolQualityGate.js'

/** 与前端 SDK 一致：多跳最大跳数上限（v3-sdk/v2-sdk 默认 maxHops=3） */
const MAX_HOPS_CAP = 5
const MIN_MAX_HOPS = 1

/** 按 chainId 缓存的中间代币列表，避免重复计算 */
const intermediateTokensCache = new Map<number, Promise<string[]>>()

/**
 * 从池子代币中解析地址（与 localDataService.getPoolTokenAddress 一致，支持 address 或 id "CHAIN:address"）
 */
function getPoolTokenAddressForTransform(token: LocalPoolDataSource['token0'] | undefined): string | null {
  if (!token || typeof token !== 'object') {return null}
  const addr = (token as { address?: string }).address?.trim()
  if (addr) {return addr.toLowerCase()}
  const id = (token as { id?: string }).id?.trim()
  if (id && id.includes(':')) {
    const part = id.split(':')[1]?.trim()
    if (part) {return part.toLowerCase()}
  }
  if (id && /^0x[a-fA-F0-9]{40}$/.test(id)) {return id.toLowerCase()}
  return null
}

/**
 * 代币对是否匹配（含 native 与 wrapped 等价：池子可能是 DEFAULT_NATIVE_ADDRESS 或 0xc02aaa）
 * So both "ETH pool" and "WETH pool" in unifiedDataSource match request tokenIn/tokenOut.
 */
function poolTokenAddressMatches(a: string, b: string, chainId: number): boolean {
  const la = a.toLowerCase()
  const lb = b.toLowerCase()
  if (la === lb) {return true}
  const chain = getChainFromChainId(chainId)
  if (!chain) {return false}
  const chainInfo = AddressValidator.getChainAddressInfo(chain)
  const nativeAddr = (chainInfo?.nativeAddress ?? AddressValidator.getNativeAddress(chain)).toLowerCase()
  const wrappedAddr = (chainInfo?.wrappedAddress ?? getWrappedNativeAddressByChainIdSync(chainId)).toLowerCase()
  return (la === nativeAddr && lb === wrappedAddr) || (la === wrappedAddr && lb === nativeAddr)
}

/**
 * 多跳入参校验（与前端 IndicativeQuoteRequest / QuoteRequest 语义一致）
 */
function validateMultihopInputs(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
  amount: string,
  maxHops: number,
  tokenInDecimals: number,
  tokenOutDecimals: number
): { valid: true; maxHopsClamped: number } | { valid: false; error: string } {
  if (!Number.isInteger(chainId) || chainId <= 0) {
    return { valid: false, error: 'chainId must be a positive integer' }
  }
  const tIn = (tokenIn ?? '').trim().toLowerCase()
  const tOut = (tokenOut ?? '').trim().toLowerCase()
  if (!tIn || tIn.length < 2) {return { valid: false, error: 'tokenIn is required' }}
  if (!tOut || tOut.length < 2) {return { valid: false, error: 'tokenOut is required' }}
  const amountTrimmed = (amount ?? '').trim()
  if (!amountTrimmed) {return { valid: false, error: 'amount is required' }}
  let amountBN: BigNumber
  try {
    amountBN = BigNumber.from(amountTrimmed)
  } catch {
    return { valid: false, error: 'amount must be a valid integer string' }
  }
  if (!amountBN.gt(0)) {return { valid: false, error: 'amount must be positive' }}
  if (!isValidRequestDecimals(Number(tokenInDecimals))) {
    return { valid: false, error: 'tokenInDecimals must be 0-255' }
  }
  if (!isValidRequestDecimals(Number(tokenOutDecimals))) {
    return { valid: false, error: 'tokenOutDecimals must be 0-255' }
  }
  const maxHopsClamped = Math.max(MIN_MAX_HOPS, Math.min(MAX_HOPS_CAP, Math.floor(Number(maxHops)) || MIN_MAX_HOPS))
  return { valid: true, maxHopsClamped }
}

/**
 * 获取指定链的中间代币列表
 *
 * ✅ 使用统一的地址获取函数，从 chainAddresses.ts 动态获取
 * Use unified address retrieval functions to dynamically get addresses from chainAddresses.ts
 *
 * 优先级：
 * 1. Wrapped native token (WETH, WMATIC, WBNB, WAVAX 等)
 * 2. USDC (最流动的稳定币)
 * 3. USDT (第二流动的稳定币)
 * 4. DAI (去中心化稳定币)
 */
/** Hub tokens for multihop + missing-token graph enrichment (WETH / stables / …). */
export async function getMultihopHubTokenAddresses(chainId: number): Promise<string[]> {
  return getIntermediateTokens(chainId)
}

async function getIntermediateTokens(chainId: number): Promise<string[]> {
  const cached = intermediateTokensCache.get(chainId)
  if (cached) {return cached}

  const load = (async (): Promise<string[]> => {
    const tokens: string[] = []

    try {
      // 获取链枚举值
      const chain = getChainFromChainId(chainId)
      if (!chain) {
        getLogger().warn('quoteService.multihop', 'getIntermediateTokens', 'Chain not found for chainId', { chainId })
        const wrappedNative = await getWrappedNativeAddressByChainId(chainId)
        return wrappedNative ? [wrappedNative.toLowerCase()] : []
      }

      // ✅ 1. 获取 Wrapped native token (最高优先级)，仅使用 chainAddresses
      try {
        const wrappedNative = await getWrappedNativeAddressByChainId(chainId)
        if (wrappedNative) {
          tokens.push(wrappedNative.toLowerCase())
        }
      } catch (error) {
        getLogger().debug('quoteService.multihop', 'getIntermediateTokens', 'Failed to get wrapped native address', {
          chainId,
          error: error instanceof Error ? error.message : String(error),
        })
      }

    // ✅ 2. 获取稳定币地址（根据链实际支持的稳定币）
    // Get stablecoin addresses (based on actual stablecoins supported by the chain)
    // ✅ 使用 getStablecoinSymbolsByChain 获取该链上实际支持的稳定币符号列表
    // Use getStablecoinSymbolsByChain to get the list of stablecoin symbols actually supported by the chain
    const stablecoinSymbols = getStablecoinSymbolsByChain(chain)

    if (stablecoinSymbols.length > 0) {
      for (const symbol of stablecoinSymbols) {
        try {
          // 优先使用 chainInfoService.getBridgeTokenAddressByChain（桥接代币）
          // Prefer getBridgeTokenAddressByChain from chainInfoService (bridged tokens)
          // 尝试不同的键格式（因为不同链可能有不同的命名）
          // Try different key formats (as different chains may have different naming)
          let address: string | undefined = undefined

          // 尝试使用符号作为键（如 'USDC', 'USDT', 'DAI'）
          // Try using symbol as key (e.g., 'USDC', 'USDT', 'DAI')
          // 注意：getBridgeTokenAddressByChain 可能不支持所有符号，所以需要 try-catch
          // Note: getBridgeTokenAddressByChain may not support all symbols, so we need try-catch
          try {
            address = getBridgeTokenAddressByChain(chain, symbol)
          } catch {
            // 如果失败，继续尝试其他方法
            // If fails, continue trying other methods
          }

          // 如果桥接代币地址不存在，尝试使用稳定币地址
          // If bridged token address doesn't exist, try stablecoin address
          if (!address) {
            address = getStablecoinAddressByChain(chain, symbol)
          }

          if (address) {
            const lowerAddress = address.toLowerCase()
            // 避免重复添加
            // Avoid duplicates
            if (!tokens.includes(lowerAddress)) {
              tokens.push(lowerAddress)
            }
          }
        } catch (error) {
          getLogger().debug('quoteService.multihop', 'getIntermediateTokens', `Failed to get ${symbol} address`, {
            chainId,
            chain,
            symbol,
            error: error instanceof Error ? error.message : String(error),
          })
        }
      }
    } else {
      // 如果该链没有配置稳定币，记录调试日志
      // If the chain has no configured stablecoins, log debug message
      getLogger().debug('quoteService.multihop', 'getIntermediateTokens', 'No stablecoins configured for chain', {
        chainId,
        chain,
      })
    }

      // ✅ 如果没有任何代币，至少返回 Wrapped native；需要整条链信息时用 getChainAddressInfo 与 SDK 一致
      if (tokens.length === 0) {
        const wrappedNative = AddressValidator.getChainAddressInfo(chain)?.wrappedAddress ?? getWrappedNativeAddressByChain(chain)
        if (wrappedNative) {
          tokens.push(wrappedNative.toLowerCase())
        } else {
          getLogger().warn('quoteService.multihop', 'getIntermediateTokens', 'No intermediate tokens found', { chainId, chain })
        }
      }

      return tokens
    } catch (error) {
      getLogger().error('quoteService.multihop', 'getIntermediateTokens', 'Error getting intermediate tokens', {
        chainId,
        error: error instanceof Error ? error.message : String(error),
      })
      const wrappedNative = await getWrappedNativeAddressByChainId(chainId)
      return wrappedNative ? [wrappedNative.toLowerCase()] : []
    }
  })()

  intermediateTokensCache.set(chainId, load)
  return load
}

/**
 * 路径节点
 */
interface RouteNode {
  token: string
  pools: Array<{
    pool: PoolInfo | V2PairFromSubgraph
    isV3: boolean
    outputAmount: BigNumber
  }>
  totalOutput: BigNumber
  path: Array<V3PoolInRoute | V2PoolInRoute>
}

/**
 * 将本地池数据转换为 PoolInfo 格式
 * ✅ 使用 poolTokenAddressMatches 使 native(DEFAULT_NATIVE_ADDRESS) 与 wrapped(WETH) 等价，兼容池子中任一种表示
 */
function transformLocalPoolToPoolInfo(
  localPool: LocalPoolDataSource,
  tokenIn: string,
  tokenOut: string,
  chainId: number
): PoolInfo | null {
  try {
    const lowerTokenIn = tokenIn.toLowerCase()
    const lowerTokenOut = tokenOut.toLowerCase()

    const poolToken0 = getPoolTokenAddressForTransform(localPool.token0)
    const poolToken1 = getPoolTokenAddressForTransform(localPool.token1)

    if (!poolToken0 || !poolToken1) {return null}

    const forwardMatch =
      poolTokenAddressMatches(poolToken0, lowerTokenIn, chainId) &&
      poolTokenAddressMatches(poolToken1, lowerTokenOut, chainId)
    const reverseMatch =
      poolTokenAddressMatches(poolToken0, lowerTokenOut, chainId) &&
      poolTokenAddressMatches(poolToken1, lowerTokenIn, chainId)
    if (!forwardMatch && !reverseMatch) {return null}

    // ✅ 必须保持与子图/链上 pool 相同的 canonical token0/token1（地址序），不随路由 in/out 交换。
    // sqrtPrice、token0Price、token1Price 均相对于该顺序；若仅交换 metadata 而不重算 sqrt（见 poolService 里成对的 priceForSqrt 逻辑），
    // 则第一跳 V3 的 sqrt 与 zeroForOne 不一致，会导致报价/中间价数量级错误（限价页「市场价」依赖第一跳）。
    const token0 = localPool.token0
    const token1 = localPool.token1

    // 确保 token0 和 token1 存在
    if (!token0 || !token1) {
      return null
    }

    // 提取 feeTier（确保是整数 bps）
    const feeTierValue = localPool.feeTier || '3000'
    const num = typeof feeTierValue === 'number' ? feeTierValue : parseFloat(String(feeTierValue))
    let feeTier = '3000'
    if (!isNaN(num) && isFinite(num)) {
      if (num < 1) {
        const result = num * 10000
        feeTier = isNaN(result) || !isFinite(result) ? '3000' : String(Math.round(result))
      } else {
        feeTier = String(Math.round(num))
      }
    }

    // 提取数值字段
    const extractNumericValue = (value: unknown): string => {
      if (value === null || value === undefined || value === '') {
        return '0'
      }
      if (typeof value === 'number') {
        return value.toString()
      }
      if (typeof value === 'string') {
        return value
      }
      if (typeof value === 'object' && value !== null && 'value' in value) {
        return extractNumericValue((value as { value: unknown }).value)
      }
      return '0'
    }

    const token0Addr = getPoolTokenAddressForTransform(token0) || (token0 as { address?: string }).address || (token0 as { id?: string }).id || ''
    const token1Addr = getPoolTokenAddressForTransform(token1) || (token1 as { address?: string }).address || (token1 as { id?: string }).id || ''
    const t0 = token0Addr.toLowerCase()
    const t1 = token1Addr.toLowerCase()
    const [id0, id1] = AddressValidator.tokenSortsBefore(chainId, t0, chainId, t1) ? [t0, t1] : [t1, t0]
    return {
      id: localPool.id || `${id0}-${id1}`,
      token0: {
        id: token0Addr,
        symbol: token0.symbol || 'UNKNOWN',
        name: token0.name || 'Unknown Token',
        decimals: typeof token0.decimals === 'number' ? token0.decimals : (typeof token0.decimals === 'string' ? parseInt(token0.decimals, 10) || 18 : 18),
        priceUSD: token0.priceUSD || '0',
      },
      token1: {
        id: token1Addr,
        symbol: token1.symbol || 'UNKNOWN',
        name: token1.name || 'Unknown Token',
        decimals: typeof token1.decimals === 'number' ? token1.decimals : (typeof token1.decimals === 'string' ? parseInt(token1.decimals, 10) || 18 : 18),
        priceUSD: token1.priceUSD || '0',
      },
      feeTier,
      // ✅ LocalPoolDataSource 可能没有 sqrtPrice；从 token0Price 推导以便 V3 报价不为 0（防御性：避免大数/异常导致抛错）
      liquidity: extractNumericValue(localPool.liquidity || localPool.totalLiquidity || '0'),
      sqrtPrice: (() => {
        try {
          const fromPool = extractNumericValue(localPool.sqrtPrice || '0')
          if (isValidSqrtPriceX96(fromPool)) {return fromPool}
          const token0PriceStr = extractNumericValue(localPool.token0Price)
          const fromToken0 = deriveSqrtPriceX96FromToken0Price(token0PriceStr)
          if (isValidSqrtPriceX96(fromToken0)) {return fromToken0}
          const token1PriceStr = extractNumericValue(localPool.token1Price)
          const fromToken1 = deriveSqrtPriceX96FromToken1Price(token1PriceStr)
          if (isValidSqrtPriceX96(fromToken1)) {return fromToken1}
          // Fallback: derive token0Price from token0Supply/token1Supply (human-readable: price token0 in token1 = s1/s0)
          const supply0 = extractNumericValue(localPool.token0Supply)
          const supply1 = extractNumericValue(localPool.token1Supply)
          if (supply0 && supply1 && parseFloat(supply0) > 0 && parseFloat(supply1) > 0) {
            const s0 = parseFloat(supply0)
            const s1 = parseFloat(supply1)
            const ratio = s1 / s0
            if (Number.isFinite(ratio) && ratio > 0) {
              const fromSupply = deriveSqrtPriceX96FromToken0Price(String(ratio))
              if (isValidSqrtPriceX96(fromSupply)) {return fromSupply}
            }
          }
          return '0'
        } catch {
          return '0'
        }
      })(),
      tick: extractNumericValue(localPool.tick || '0'),
      token0Price: extractNumericValue(localPool.token0Price),
      token1Price: extractNumericValue(localPool.token1Price),
      totalValueLockedUSD: extractNumericValue(localPool.totalValueLockedUSD),
    }
  } catch (error) {
    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.multihop', 'transformLocalPoolToPoolInfo', 'Error transforming local pool', {
        error: getErrorMessage(error),
        poolId: localPool?.id,
        tokenIn,
        tokenOut,
      })
    }
    return null
  }
}

/**
 * 将可能为小数形式的储备量转为 wei 字符串（BigNumber 只接受整数）
 * 本地数据源可能存的是人类可读格式如 "4405.182106598896364187"
 */
function reserveToWeiString(value: string, decimals: number): string {
  const s = value.trim()
  if (!s || s === '0') {return '0'}
  try {
    if (s.includes('.')) {
      return parseUnits(s, decimals).toString()
    }
    return BigNumber.from(s).toString()
  } catch {
    try {
      return parseUnits(s, decimals).toString()
    } catch {
      return '0'
    }
  }
}

const graphPoolCache = new Map<
  number,
  { loadedAt: number; pools: LocalGraphPool[]; maxBlockNumber?: string }
>()

/** Inflight dedupe: concurrent quotes on cold cache share one graph build per chainId. */
const graphPoolLoadInflight = new Map<number, Promise<LocalGraphPool[]>>()

/** Hot swap chains pre-built at startup (aligned with preloadUnifiedDataForStartup pool index). */
export const DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS = [1, 8453, 42161, 137, 10, 59144] as const

export function clearLocalGraphPoolCache(): void {
  graphPoolCache.clear()
  graphPoolLoadInflight.clear()
}

function shouldLogGraphPoolCachePerf(): boolean {
  return parseServiceEnvBool('QUOTE_REQUEST_LOCAL_PERF_LOG', false)
}

type GraphPoolCacheOutcome = 'HIT' | 'MISS' | 'INFLIGHT' | 'BUILD'

function logGraphPoolCachePerf(
  outcome: GraphPoolCacheOutcome,
  chainId: number,
  fields: Record<string, unknown> = {},
): void {
  if (!shouldLogGraphPoolCachePerf()) {
    return
  }
  getLogger().info('quoteService.multihop', 'graphPoolCache', outcome, {
    chainId,
    graphPoolCacheTtlMs: getGraphPoolCacheTTLMs(),
    ...fields,
  })
}

type MultihopRoutePhaseTiming = {
  graphLoadMs: number
  graphEnrichmentMs: number
  providerMs: number
  legacyBfsMs: number
}

function warnSlowMultihopRouteBuilding(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
  totalMs: number,
  phases: MultihopRoutePhaseTiming,
): void {
  const thresholdMs = getSlowRouteBuildingWarnThresholdMs()
  if (totalMs <= thresholdMs) {
    return
  }
  getLogger().warn('quoteService.multihop', 'findMultiHopRoute', 'Slow route building detected', {
    totalMs,
    thresholdMs,
    graphLoadMs: phases.graphLoadMs,
    graphEnrichmentMs: phases.graphEnrichmentMs,
    providerMs: phases.providerMs,
    legacyBfsMs: phases.legacyBfsMs,
    chainId,
    tokenIn,
    tokenOut,
  })
}

/**
 * 返回当前链在 graphPoolCache 中已缓存的区块号（来自本地池 createdAtBlockNumber 最大值）。
 * 供 quoteService.blockchain.getCurrentBlockNumber 优先使用，避免重复调用 getLocalPoolsByChainId。
 * TTL 与 routeCacheTTL.getGraphPoolCacheTTLMs / CACHE_TTL.GRAPH_POOL 统一。
 * @returns { hit: true, blockNumber: string } 命中且池子有区块号；{ hit: true } 命中但无区块号（调用方用 config 默认）；{ hit: false } 未命中
 */
export function getCachedBlockNumberForChain(chainId: number): {
  hit: boolean
  blockNumber?: string
} {
  const cached = graphPoolCache.get(chainId)
  const ttlMs = getGraphPoolCacheTTLMs()
  if (!cached || getCurrentTimestamp() - cached.loadedAt >= ttlMs) {
    return { hit: false }
  }
  if (cached.maxBlockNumber != null && cached.maxBlockNumber !== '') {
    return { hit: true, blockNumber: cached.maxBlockNumber }
  }
  return { hit: true }
}

/**
 * 确保该链的 graphPoolCache 已加载（同步；prefer loadGraphPoolsForChain in async paths）。
 */
export function ensureGraphPoolsLoadedForChain(chainId: number): void {
  getLocalGraphPoolsForChain(chainId)
}

/**
 * Async graph load with inflight dedupe. Populates graphPoolCache + blockInfo cache.
 * Used by generateQuote parallel fetch and startup warmup so sync graph transform
 * does not block other parallel I/O on the first quote.
 */
/** Preload multihop graph for chain (inflight-deduped). */
export function loadGraphPoolsForChain(chainId: number): Promise<LocalGraphPool[]> {
  const now = getCurrentTimestamp()
  const cached = graphPoolCache.get(chainId)
  const ttlMs = getGraphPoolCacheTTLMs()
  if (cached && now - cached.loadedAt < ttlMs) {
    logGraphPoolCachePerf('HIT', chainId, {
      source: 'loadGraphPoolsForChain',
      poolCount: cached.pools.length,
      ageMs: now - cached.loadedAt,
      maxBlockNumber: cached.maxBlockNumber,
    })
    return Promise.resolve(cached.pools)
  }
  const inflight = graphPoolLoadInflight.get(chainId)
  if (inflight) {
    logGraphPoolCachePerf('INFLIGHT', chainId, { source: 'loadGraphPoolsForChain' })
    return inflight
  }
  logGraphPoolCachePerf('MISS', chainId, { source: 'loadGraphPoolsForChain' })
  const loadPromise = Promise.resolve().then(() => getLocalGraphPoolsForChain(chainId))
  graphPoolLoadInflight.set(chainId, loadPromise)
  return loadPromise.finally(() => {
    graphPoolLoadInflight.delete(chainId)
  })
}

/** Pre-build multihop graph for swap-hot chains (cacheWarmup / server startup). */
export async function warmupGraphPoolCache(
  chainIds: readonly number[] = DEFAULT_GRAPH_POOL_WARMUP_CHAIN_IDS,
): Promise<void> {
  const unique = [...new Set(chainIds.filter((id) => Number.isFinite(id) && id > 0))]
  await Promise.allSettled(unique.map((chainId) => loadGraphPoolsForChain(chainId)))
}

function extractNumericValue(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return '0'
  }
  if (typeof value === 'number') {
    return value.toString()
  }
  if (typeof value === 'string') {
    return value
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return '0'
}

function getChainNativeAndWrappedAddresses(chainId: number): { nativeAddress: string; wrappedAddress: string } | null {
  const chain = getChainFromChainId(chainId)
  if (!chain) {return null}
  const chainInfo = AddressValidator.getChainAddressInfo(chain)
  return {
    nativeAddress: (chainInfo?.nativeAddress ?? AddressValidator.getNativeAddress(chain)).toLowerCase(),
    wrappedAddress: getWrappedNativeAddressByChainIdSync(chainId).toLowerCase(),
  }
}

function normalizeAddressForSdkToken(chainId: number, address: string): string {
  const normalized = address.toLowerCase()
  const addresses = getChainNativeAndWrappedAddresses(chainId)
  if (!addresses) {return normalized}
  if (normalized === addresses.nativeAddress || normalized === addresses.wrappedAddress) {
    return addresses.wrappedAddress
  }
  return normalized
}

/** True when graphPoolCache is warm and both tokens appear in the local multihop graph. */
export async function isPairCoveredByWarmGraphPool(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
): Promise<boolean> {
  const pools = await loadGraphPoolsForChain(chainId)
  if (pools.length === 0) {
    return false
  }
  return (
    graphIncludesToken(chainId, pools, tokenIn) &&
    graphIncludesToken(chainId, pools, tokenOut)
  )
}

/**
 * Graph adjacency keys use wrapped token addresses (same as LocalGraphRouteProvider).
 * V4 `token0`/`token1` are `Currency` and may be native — never read `.address` on Currency.
 */
function graphPoolTokenAddress(token: Currency | Token): string {
  return token.wrapped.address.toLowerCase()
}

/** Whether token appears in the prebuilt multihop graph (any pool leg). */
export function graphIncludesToken(chainId: number, pools: LocalGraphPool[], tokenAddress: string): boolean {
  const target = normalizeAddressForSdkToken(chainId, tokenAddress).toLowerCase()
  for (const pool of pools) {
    if (
      graphPoolTokenAddress(pool.token0) === target ||
      graphPoolTokenAddress(pool.token1) === target
    ) {
      return true
    }
  }
  return false
}

/**
 * Stable identity for graphPoolCache merge. LocalGraphPool = Pair | Pool | V4Pool
 * (router-sdk); also accepts duck-typed V3/V4 from SOR seed via isV*PoolLike.
 */
function localGraphPoolDedupeKey(pool: LocalGraphPool): string {
  if (pool instanceof V4Pool || isV4PoolLike(pool)) {
    return `v4:${String(pool.poolId).toLowerCase()}`
  }
  if (pool instanceof Pool || isV3PoolLike(pool)) {
    const fee = typeof pool.fee === 'bigint' ? pool.fee.toString() : String(pool.fee)
    return `v3:${pool.token0.address.toLowerCase()}:${pool.token1.address.toLowerCase()}:${fee}`
  }
  // Exhaustive: remaining LocalGraphPool arm is Pair
  return `v2:${pool.token0.address.toLowerCase()}:${pool.token1.address.toLowerCase()}`
}

/**
 * Merge raw local pool rows into graphPoolCache (quality-gated transform).
 * Used when hub-edge enrichment falls back to on-disk localPools for a missing token.
 */
export function mergeLocalPoolDataSourcesIntoGraph(chainId: number, localPools: LocalPoolDataSource[]): number {
  if (localPools.length === 0) {
    return 0
  }
  const qualityGateConfig = loadPoolQualityGateConfigFromEnv()
  const kept = localPools.filter((pool) => shouldKeepLocalPoolByQualityGate(pool, qualityGateConfig))
  const { pools: precleaned } = precleanLocalPoolsForGraph(kept)
  const graphPools = precleaned
    .map((pool) => transformLocalPoolToGraphPool(pool, chainId))
    .filter((pool): pool is LocalGraphPool => pool !== null)
  return mergePoolsIntoLocalGraphCache(chainId, graphPools)
}

/**
 * Merge SDK pools into the warm graphPoolCache (deduped). Used by hub-edge enrichment and SOR seed.
 * Does not reset loadedAt so TTL remains that of the original graph build.
 */
export function mergePoolsIntoLocalGraphCache(chainId: number, pools: LocalGraphPool[]): number {
  if (pools.length === 0) {
    return 0
  }
  const existing = getLocalGraphPoolsForChain(chainId)
  const keys = new Set(existing.map(localGraphPoolDedupeKey))
  const merged = [...existing]
  let added = 0
  for (const pool of pools) {
    const key = localGraphPoolDedupeKey(pool)
    if (keys.has(key)) {
      continue
    }
    keys.add(key)
    merged.push(pool)
    added += 1
  }
  if (added === 0) {
    return 0
  }
  const cached = graphPoolCache.get(chainId)
  const now = getCurrentTimestamp()
  graphPoolCache.set(chainId, {
    loadedAt: cached?.loadedAt ?? now,
    pools: merged,
    maxBlockNumber: cached?.maxBlockNumber,
  })
  logGraphPoolCachePerf('BUILD', chainId, {
    source: 'mergePoolsIntoLocalGraphCache',
    added,
    graphPoolCount: merged.length,
  })
  return added
}

function createGraphCurrency(
  chainId: number,
  address: string,
  decimals: number,
  symbol: string,
  name?: string
): Currency {
  const normalized = address.toLowerCase()
  const addresses = getChainNativeAndWrappedAddresses(chainId)
  // ✅ 图中池子均由 createLocalGraphToken 用 normalizeAddressForSdkToken 转为 Token(wrapped)；
  // 若此处对 native 返回 Ether，则 provider.getRoute 时图中无 Ether 节点，会找不到路径或抛错。
  // 因此 native 也统一用 Token(wrapped) 与图一致，保证 LocalGraphRouteProvider 能正确寻路。
  if (addresses && normalized === addresses.nativeAddress) {
    return new Token(chainId, addresses.wrappedAddress, decimals, symbol || 'WETH', name || symbol || 'Wrapped Ether')
  }
  return new Token(chainId, normalizeAddressForSdkToken(chainId, normalized), decimals, symbol || 'UNKNOWN', name || symbol || 'Unknown Token')
}

function createLocalGraphToken(
  chainId: number,
  token: LocalPoolDataSource['token0'] | undefined
): Token | null {
  const address = getPoolTokenAddressForTransform(token)
  if (!address) {return null}
  const decimals = typeof token?.decimals === 'number'
    ? token.decimals
    : (typeof token?.decimals === 'string' ? parseInt(token.decimals, 10) || 18 : 18)
  return new Token(
    chainId,
    normalizeAddressForSdkToken(chainId, address),
    decimals,
    token?.symbol || 'UNKNOWN',
    token?.name || token?.symbol || 'Unknown Token'
  )
}

function normalizeV3FeeAmount(feeTier: unknown): FeeAmount | null {
  const fee = Math.round(Number.parseFloat(String(feeTier ?? '3000')) || 3000)
  switch (fee) {
    case FeeAmount.LOWEST:
    case FeeAmount.LOW:
    case FeeAmount.MEDIUM:
    case FeeAmount.HIGH:
      return fee
    default:
      return fee < FeeAmount.LOW ? FeeAmount.LOW : FeeAmount.MEDIUM
  }
}

function createSyntheticFullRangeTicks(fee: FeeAmount, liquidity: string) {
  const tickSpacing = TICK_SPACINGS[fee]
  const activeLiquidity = liquidity !== '0' ? liquidity : '1'
  return [
    {
      index: nearestUsableTick(TickMath.MIN_TICK, tickSpacing),
      liquidityGross: activeLiquidity,
      liquidityNet: activeLiquidity,
    },
    {
      index: nearestUsableTick(TickMath.MAX_TICK, tickSpacing),
      liquidityGross: activeLiquidity,
      liquidityNet: `-${activeLiquidity}`,
    },
  ]
}

function createSyntheticV4FullRangeTicks(tickSpacing: number, liquidity: string) {
  const spacing = Math.max(1, Math.floor(tickSpacing) || 1)
  const activeLiquidity = liquidity !== '0' ? liquidity : '1'
  return [
    {
      index: nearestUsableTick(TickMath.MIN_TICK, spacing),
      liquidityGross: activeLiquidity,
      liquidityNet: activeLiquidity,
    },
    {
      index: nearestUsableTick(TickMath.MAX_TICK, spacing),
      liquidityGross: activeLiquidity,
      liquidityNet: `-${activeLiquidity}`,
    },
  ]
}

/** Geometric-mean liquidity from token supplies when local V4 rows omit on-chain liquidity. */
function deriveGraphLiquidityFromSupplies(
  token0: Token,
  token1: Token,
  localPool: LocalPoolDataSource
): string {
  const reserve0 = reserveToWeiString(
    extractNumericValue(localPool.token0Supply || localPool.reserve0),
    token0.decimals
  )
  const reserve1 = reserveToWeiString(
    extractNumericValue(localPool.token1Supply || localPool.reserve1),
    token1.decimals
  )
  if (reserve0 === '0' || reserve1 === '0') {
    return '0'
  }
  try {
    return sqrt(JSBI.multiply(JSBI.BigInt(reserve0), JSBI.BigInt(reserve1))).toString()
  } catch {
    return '0'
  }
}

function transformLocalPoolToGraphPool(localPool: LocalPoolDataSource, chainId: number): LocalGraphPool | null {
  const poolHint =
    (typeof localPool.id === 'string' && localPool.id) ||
    `${localPool.protocolVersion ?? 'V3'}:${getPoolTokenAddressForTransform(localPool.token0)}-${getPoolTokenAddressForTransform(localPool.token1)}`

  try {
    const token0 = createLocalGraphToken(chainId, localPool.token0)
    const token1 = createLocalGraphToken(chainId, localPool.token1)
    if (!token0 || !token1 || token0.equals(token1)) {
      return null
    }

    const protocolVersion = String(localPool.protocolVersion ?? 'V3').toUpperCase()
    if (protocolVersion === 'V2') {
      const reserve0 = reserveToWeiString(
        extractNumericValue(localPool.reserve0 || localPool.token0Supply),
        token0.decimals
      )
      const reserve1 = reserveToWeiString(
        extractNumericValue(localPool.reserve1 || localPool.token1Supply),
        token1.decimals
      )
      if (reserve0 === '0' || reserve1 === '0') {
        return null
      }
      return new Pair(
        CurrencyAmount.fromRawAmount(token0, reserve0),
        CurrencyAmount.fromRawAmount(token1, reserve1)
      )
    }

    if (protocolVersion === 'V4') {
      const fee = Math.round(Number.parseFloat(String(localPool.feeTier ?? '0')) || 0)
      if (!Number.isFinite(fee) || fee < 0) {
        return null
      }
      const addr0 = token0.address.toLowerCase()
      const addr1 = token1.address.toLowerCase()
      const [currency0, currency1] = BigInt(addr0) < BigInt(addr1) ? [addr0, addr1] : [addr1, addr0]
      const sortedToken0 = currency0 === addr0 ? token0 : token1
      const sortedToken1 = currency0 === addr0 ? token1 : token0
      const hooks = normalizeV4HooksForGraph(localPool.hook?.address)
      // Official v4-sdk invariant: do not construct Pool / do not WARN as unexpected failure.
      if (isV4DynamicFeeMissingHook(fee, hooks)) {
        getLogger().debug(
          'quoteService.multihop',
          'transformLocalPoolToGraphPool',
          'Skipping V4 dynamic-fee pool without hooks (v4-sdk DYNAMIC_FEE_FLAG)',
          { chainId, pool: poolHint, fee, hooks }
        )
        return null
      }
      const tickSpacing = resolveV4TickSpacingFromPoolId({
        currency0,
        currency1,
        fee,
        hooks,
        poolId: localPool.poolId ?? localPool.id,
      })
      const sqrtPriceRaw = deriveV3SqrtRatioX96FromLocalPoolData(localPool)
      const sqrtPriceX96 = toBigIntSafeString(sqrtPriceRaw)
      if (!isValidSqrtPriceX96(sqrtPriceX96)) {
        return null
      }
      const tickCurrent = getTickAtSqrtRatioX96Safe(sqrtPriceX96)
      if (tickCurrent === null) {
        return null
      }
      let liquidity = toBigIntSafeString(extractNumericValue(localPool.liquidity || '0'))
      if (liquidity === '0') {
        liquidity = deriveGraphLiquidityFromSupplies(sortedToken0, sortedToken1, localPool)
      }
      if (liquidity === '0') {
        return null
      }
      return new V4Pool(
        sortedToken0,
        sortedToken1,
        fee,
        tickSpacing,
        hooks,
        sqrtPriceX96,
        liquidity,
        tickCurrent,
        createSyntheticV4FullRangeTicks(tickSpacing, liquidity)
      )
    }

    if (protocolVersion !== 'V3') {
      return null
    }

    const fee = normalizeV3FeeAmount(localPool.feeTier)
    const liquidityRaw = extractNumericValue(localPool.liquidity || localPool.totalLiquidity || '0')
    const liquidity = toBigIntSafeString(liquidityRaw)
    const sqrtPriceRaw = deriveV3SqrtRatioX96FromLocalPoolData(localPool)
    const sqrtPriceX96 = toBigIntSafeString(sqrtPriceRaw)
    if (!fee || liquidity === '0' || !isValidSqrtPriceX96(sqrtPriceX96)) {
      return null
    }

    // getLocalPools() 已就地统一本地 tick；此处仍从 sqrt 推导，双保险满足 v3-sdk Pool 的 PRICE_BOUNDS。
    const tickCurrent = getTickAtSqrtRatioX96Safe(sqrtPriceX96)
    if (tickCurrent === null) {
      return null
    }

    // 单池 tick/sqrt 仍可能与其它字段组合失败时由外层 try/catch 跳过该池。
    return new Pool(
      token0,
      token1,
      fee,
      sqrtPriceX96,
      liquidity,
      tickCurrent,
      createSyntheticFullRangeTicks(fee, liquidity)
    )
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    logDebugWithDevWarnAndStderr(
      'quoteService.multihop',
      'transformLocalPoolToGraphPool',
      'Skipping pool (graph transform failed)',
      {
        chainId,
        pool: poolHint,
        error: msg,
      },
      `[multihop][graph-transform-skip]`,
      `multihop:graph-transform-skip:${chainId}:${poolHint}:${msg}`
    )
    return null
  }
}

type GraphPoolPrecleanStats = {
  totalRawPools: number
  keptPools: number
  droppedV3ZeroLiquidity: number
  normalizedV3LiquidityDecimals: number
  normalizedV3SqrtPriceDecimals: number
}

function precleanLocalPoolsForGraph(rawPools: LocalPoolDataSource[]): {
  pools: LocalPoolDataSource[]
  stats: GraphPoolPrecleanStats
} {
  const stats: GraphPoolPrecleanStats = {
    totalRawPools: rawPools.length,
    keptPools: 0,
    droppedV3ZeroLiquidity: 0,
    normalizedV3LiquidityDecimals: 0,
    normalizedV3SqrtPriceDecimals: 0,
  }
  const pools: LocalPoolDataSource[] = []

  for (const pool of rawPools) {
    const protocolVersion = String(pool.protocolVersion ?? 'V3').toUpperCase()
    if (protocolVersion !== 'V3') {
      pools.push(pool)
      continue
    }

    const liquidityRaw = extractNumericValue(pool.liquidity ?? pool.totalLiquidity ?? '0').trim()
    const liquidity = toBigIntSafeString(liquidityRaw)
    if (liquidity === '0') {
      stats.droppedV3ZeroLiquidity += 1
      continue
    }
    if (liquidityRaw.includes('.') && liquidity !== liquidityRaw) {
      stats.normalizedV3LiquidityDecimals += 1
    }

    const sqrtRaw = extractNumericValue(pool.sqrtPrice ?? '').trim()
    const sqrtPrice = toBigIntSafeString(sqrtRaw)
    if (sqrtRaw.includes('.') && sqrtPrice !== sqrtRaw) {
      stats.normalizedV3SqrtPriceDecimals += 1
    }

    pools.push({
      ...pool,
      liquidity,
      sqrtPrice,
    })
  }

  stats.keptPools = pools.length
  return { pools, stats }
}

function getLocalGraphPoolsForChain(chainId: number): LocalGraphPool[] {
  const buildStartMs = getCurrentTimestamp()
  const now = buildStartMs
  const cached = graphPoolCache.get(chainId)
  const ttlMs = getGraphPoolCacheTTLMs()
  if (cached && now - cached.loadedAt < ttlMs) {
    logGraphPoolCachePerf('HIT', chainId, {
      source: 'getLocalGraphPoolsForChain',
      poolCount: cached.pools.length,
      ageMs: now - cached.loadedAt,
      maxBlockNumber: cached.maxBlockNumber,
    })
    return cached.pools
  }

  const qualityGateConfig = loadPoolQualityGateConfigFromEnv()
  const rawPools = getLocalPoolsByChainId(chainId).filter((pool) =>
    shouldKeepLocalPoolByQualityGate(pool, qualityGateConfig),
  )
  const { pools: precleanedPools, stats: precleanStats } = precleanLocalPoolsForGraph(rawPools)
  const precleanTouchedCount =
    precleanStats.droppedV3ZeroLiquidity +
    precleanStats.normalizedV3LiquidityDecimals +
    precleanStats.normalizedV3SqrtPriceDecimals
  if (precleanTouchedCount > 0) {
    logDebugWithDevWarnAndStderr(
      'quoteService.multihop',
      'getLocalGraphPoolsForChain',
      'Local pools pre-cleaned before graph transform',
      {
        chainId,
        ...precleanStats,
      },
      '[multihop][pool-preclean]',
      `multihop:pool-preclean:${chainId}:${precleanStats.totalRawPools}:${precleanTouchedCount}`,
      true,
      30000,
      true
    )
  }
  // 与 quoteService.blockchain.getCurrentBlockNumber 一致：从本地池 createdAtBlockNumber 取最大值，供 getCachedBlockNumberForChain 复用
  const blockNumbers = precleanedPools
    .map((pool: LocalPoolDataSource) => pool.createdAtBlockNumber ?? null)
    .filter((bn): bn is number => typeof bn === 'number' && bn > 0)
  const maxBlockNumber =
    blockNumbers.length > 0 ? String(Math.max(...blockNumbers)) : undefined

  const pools = precleanedPools
    .map((pool) => transformLocalPoolToGraphPool(pool, chainId))
    .filter((pool): pool is LocalGraphPool => pool !== null)

  graphPoolCache.set(chainId, { loadedAt: now, pools, maxBlockNumber })
  // 同步写入 blockInfo 缓存，使 getCurrentBlockNumber(chainId) 直接命中，避免再调 getLocalPoolsByChainId（并行/后续调用只触发 1 次 getLocalPoolsByChainId）
  const blockStr = maxBlockNumber ?? '0'
  setCached(CacheKeys.blockInfo(chainId), blockStr, getQuoteBlockTTLMs())
  logGraphPoolCachePerf('BUILD', chainId, {
    source: 'getLocalGraphPoolsForChain',
    buildMs: getCurrentTimestamp() - buildStartMs,
    rawPoolCount: rawPools.length,
    precleanedPoolCount: precleanedPools.length,
    graphPoolCount: pools.length,
    maxBlockNumber,
    ...precleanStats,
  })
  return pools
}

function buildRouteHopFromGraphPool(
  pool: LocalGraphPool,
  tokenInAddress: string,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOutAddress: string,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  amountIn: string,
  amountOut: string,
  chainId: number
): ClassicPoolInRoute {
  if (pool instanceof V4Pool || isV4PoolLike(pool)) {
    const v4Pool = pool as V4Pool
    return {
      type: 'v4-pool',
      address: String(v4Pool.poolId),
      tokenIn: {
        address: tokenInAddress,
        chainId,
        symbol: tokenInSymbol,
        decimals: formatTokenInRouteDecimals(tokenInDecimals),
      },
      tokenOut: {
        address: tokenOutAddress,
        chainId,
        symbol: tokenOutSymbol,
        decimals: formatTokenInRouteDecimals(tokenOutDecimals),
      },
      sqrtRatioX96: v4Pool.sqrtRatioX96.toString(),
      liquidity: v4Pool.liquidity.toString(),
      tickCurrent: String(v4Pool.tickCurrent),
      fee: String(v4Pool.fee),
      tickSpacing: String(v4Pool.tickSpacing),
      hooks: v4Pool.hooks.toString(),
      amountIn,
      amountOut,
    }
  }

  if (pool instanceof Pool) {
    const zeroForOne = pool.token0.address.toLowerCase() === normalizeAddressForSdkToken(chainId, tokenInAddress)
    return {
      type: 'v3-pool',
      tokenIn: {
        address: tokenInAddress,
        chainId,
        symbol: tokenInSymbol,
        decimals: formatTokenInRouteDecimals(tokenInDecimals),
      },
      tokenOut: {
        address: tokenOutAddress,
        chainId,
        symbol: tokenOutSymbol,
        decimals: formatTokenInRouteDecimals(tokenOutDecimals),
      },
      sqrtRatioX96: pool.sqrtRatioX96.toString(),
      liquidity: pool.liquidity.toString(),
      tickCurrent: String(pool.tickCurrent),
      fee: String(pool.fee),
      amountIn,
      amountOut,
      zeroForOne,
    }
  }

  // Remaining LocalGraphPool after V4/V3 narrow: V2 Pair (token0/token1 are Token).
  const pair = pool as Pair
  const tokenInFot = tokenInRouteFotFieldsFromLocal(chainId, tokenInAddress)
  const tokenOutFot = tokenInRouteFotFieldsFromLocal(chainId, tokenOutAddress)
  const reserve0Fot = tokenInRouteFotFieldsFromLocal(chainId, pair.token0.address)
  const reserve1Fot = tokenInRouteFotFieldsFromLocal(chainId, pair.token1.address)
  return {
    type: 'v2-pool',
    tokenIn: {
      address: tokenInAddress,
      chainId,
      symbol: tokenInSymbol,
      decimals: formatTokenInRouteDecimals(tokenInDecimals),
      ...tokenInFot,
    },
    tokenOut: {
      address: tokenOutAddress,
      chainId,
      symbol: tokenOutSymbol,
      decimals: formatTokenInRouteDecimals(tokenOutDecimals),
      ...tokenOutFot,
    },
    reserve0: {
      token: {
        address: pair.token0.address,
        chainId,
        symbol: pair.token0.symbol ?? 'UNKNOWN',
        decimals: formatTokenInRouteDecimals(pair.token0.decimals),
        ...reserve0Fot,
      },
      quotient: pair.reserve0.quotient.toString(),
    },
    reserve1: {
      token: {
        address: pair.token1.address,
        chainId,
        symbol: pair.token1.symbol ?? 'UNKNOWN',
        decimals: formatTokenInRouteDecimals(pair.token1.decimals),
        ...reserve1Fot,
      },
      quotient: pair.reserve1.quotient.toString(),
    },
    amountIn,
    amountOut,
  }
}

/**
 * Convert MixedRouteTrade (V2/V3/V4) into classic URA hops.
 * V4 hops are emitted as `v4-pool` (same shape as SOR → URA mapping).
 */
async function buildLegacyRouteFromTrade(
  trade: MixedRouteTrade<Currency, Currency, TradeType>,
  tokenInAddress: string,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOutAddress: string,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  chainId: number
): Promise<ClassicPoolInRoute[]> {
  const swap = trade.swaps[0]
  const pools: LocalGraphPool[] = [...swap.route.pools]
  if (pools.length === 0) {
    return []
  }

  const amounts: CurrencyAmount<Token>[] = new Array(pools.length + 1)
  if (trade.tradeType === TradeType.EXACT_INPUT) {
    amounts[0] = trade.inputAmount.wrapped
    for (let i = 0; i < pools.length; i++) {
      const pool = pools[i]
      const amountIn = amounts[i]
      const [nextOutput] =
        pool instanceof V4Pool || isV4PoolLike(pool)
          ? await (pool as V4Pool).getOutputAmount(amountIn)
          : await (pool as Pair | Pool).getOutputAmount(amountIn)
      amounts[i + 1] = nextOutput.wrapped
    }
  } else {
    amounts[amounts.length - 1] = trade.outputAmount.wrapped
    for (let i = pools.length - 1; i >= 0; i--) {
      const pool = pools[i]
      const amountOut = amounts[i + 1]
      const [nextInput] =
        pool instanceof V4Pool || isV4PoolLike(pool)
          ? await (pool as V4Pool).getInputAmount(amountOut)
          : await (pool as Pair | Pool).getInputAmount(amountOut)
      amounts[i] = nextInput.wrapped
    }
  }

  return pools.map((pool, index) => {
    const hopInput = amounts[index]
    const hopOutput = amounts[index + 1]
    const hopInputToken = hopInput.currency
    const hopOutputToken = hopOutput.currency
    return buildRouteHopFromGraphPool(
      pool,
      index === 0 ? tokenInAddress : hopInputToken.address,
      index === 0 ? tokenInDecimals : hopInputToken.decimals,
      index === 0 ? tokenInSymbol : (hopInputToken.symbol ?? 'UNKNOWN'),
      index === pools.length - 1 ? tokenOutAddress : hopOutputToken.address,
      index === pools.length - 1 ? tokenOutDecimals : hopOutputToken.decimals,
      index === pools.length - 1 ? tokenOutSymbol : (hopOutputToken.symbol ?? 'UNKNOWN'),
      hopInput.quotient.toString(),
      hopOutput.quotient.toString(),
      chainId
    )
  })
}

type ProviderMultiHopOutcome =
  | {
      outcome: 'routed'
      route: Array<Array<ClassicPoolInRoute>>
      quote: string
      quoteDecimals: string
    }
  | { outcome: 'no_trade' }
  /** Provider found a trade but classic hop conversion failed. */
  | { outcome: 'unconvertible_trade' }

async function findMultiHopRouteWithProvider(
  chainId: number,
  tokenIn: string,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOut: string,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  amount: string,
  isExactInput: boolean,
  maxHops: number
): Promise<ProviderMultiHopOutcome> {
  const pools = getLocalGraphPoolsForChain(chainId)
  if (pools.length === 0) {
    return { outcome: 'no_trade' }
  }

  const amountCurrency = isExactInput
    ? CurrencyAmount.fromRawAmount(
      createGraphCurrency(chainId, tokenIn, tokenInDecimals, tokenInSymbol),
      amount
    )
    : CurrencyAmount.fromRawAmount(
      createGraphCurrency(chainId, tokenOut, tokenOutDecimals, tokenOutSymbol),
      amount
    )

  const quoteCurrency = isExactInput
    ? createGraphCurrency(chainId, tokenOut, tokenOutDecimals, tokenOutSymbol)
    : createGraphCurrency(chainId, tokenIn, tokenInDecimals, tokenInSymbol)

  const provider = new LocalGraphRouteProvider({
    chainId,
    pools,
    maxHops,
    maxNumResults: 1,
  })

  let trade
  try {
    trade = await provider.getRoute(
      amountCurrency,
      quoteCurrency,
      isExactInput ? TradeType.EXACT_INPUT : TradeType.EXACT_OUTPUT
    )
  } catch (error) {
    getLogger().debug('quoteService.multihop', 'findMultiHopRouteWithProvider', 'LocalGraphRouteProvider.getRoute failed', {
      chainId,
      tokenIn,
      tokenOut,
      error: getErrorMessage(error),
    })
    return { outcome: 'no_trade' }
  }
  if (!trade) {
    return { outcome: 'no_trade' }
  }

  const route = await buildLegacyRouteFromTrade(
    trade,
    tokenIn,
    tokenInDecimals,
    tokenInSymbol,
    tokenOut,
    tokenOutDecimals,
    tokenOutSymbol,
    chainId
  )
  if (route.length === 0) {
    return { outcome: 'unconvertible_trade' }
  }

  return {
    outcome: 'routed',
    route: [route],
    quote: (isExactInput ? trade.outputAmount : trade.inputAmount).quotient.toString(),
    quoteDecimals: String(isExactInput ? tokenOutDecimals : tokenInDecimals),
  }
}

/**
 * 将本地池数据转换为 V2PairFromSubgraph 格式
 * ✅ 使用 poolTokenAddressMatches 使 native 与 wrapped 等价
 */
function transformLocalPoolToV2Pair(
  localPool: LocalPoolDataSource,
  tokenIn: string,
  tokenOut: string,
  chainId: number
): V2PairFromSubgraph | null {
  try {
    const lowerTokenIn = tokenIn.toLowerCase()
    const lowerTokenOut = tokenOut.toLowerCase()

    const poolToken0 = getPoolTokenAddressForTransform(localPool.token0)
    const poolToken1 = getPoolTokenAddressForTransform(localPool.token1)

    if (!poolToken0 || !poolToken1) {return null}

    const forwardMatch =
      poolTokenAddressMatches(poolToken0, lowerTokenIn, chainId) &&
      poolTokenAddressMatches(poolToken1, lowerTokenOut, chainId)
    const reverseMatch =
      poolTokenAddressMatches(poolToken0, lowerTokenOut, chainId) &&
      poolTokenAddressMatches(poolToken1, lowerTokenIn, chainId)
    if (!forwardMatch && !reverseMatch) {return null}

    // 检查是否是 V2 池子
    const protocolVersion = localPool.protocolVersion
    if (protocolVersion && protocolVersion.toUpperCase() !== 'V2') {
      return null
    }

    // 确保 token0 和 token1 存在
    if (!localPool.token0 || !localPool.token1) {
      return null
    }

    const dec0 = typeof localPool.token0.decimals === 'number' ? localPool.token0.decimals : (typeof localPool.token0.decimals === 'string' ? parseInt(localPool.token0.decimals, 10) || 18 : 18)
    const dec1 = typeof localPool.token1.decimals === 'number' ? localPool.token1.decimals : (typeof localPool.token1.decimals === 'string' ? parseInt(localPool.token1.decimals, 10) || 18 : 18)

    // 提取数值字段
    const extractNumericValue = (value: unknown): string => {
      if (value === null || value === undefined || value === '') {
        return '0'
      }
      if (typeof value === 'number') {
        return value.toString()
      }
      if (typeof value === 'string') {
        return value
      }
      if (typeof value === 'object' && value !== null && 'value' in value) {
        return extractNumericValue((value as { value: unknown }).value)
      }
      return '0'
    }

    const rawReserve0 = extractNumericValue(localPool.reserve0 || localPool.token0Supply)
    const rawReserve1 = extractNumericValue(localPool.reserve1 || localPool.token1Supply)

    return {
      id: localPool.id || `${poolToken0}-${poolToken1}`,
      reserve0: reserveToWeiString(rawReserve0, dec0),
      reserve1: reserveToWeiString(rawReserve1, dec1),
      reserveUSD: extractNumericValue(localPool.reserveUSD || localPool.totalValueLockedUSD),
      totalSupply: extractNumericValue(localPool.totalSupply || '0'),
      token0: {
        id: poolToken0,
        symbol: localPool.token0.symbol || 'UNKNOWN',
        name: localPool.token0.name || 'Unknown Token',
        decimals: String(typeof localPool.token0.decimals === 'number' ? localPool.token0.decimals : (typeof localPool.token0.decimals === 'string' ? parseInt(localPool.token0.decimals, 10) || 18 : 18)),
      },
      token1: {
        id: poolToken1,
        symbol: localPool.token1.symbol || 'UNKNOWN',
        name: localPool.token1.name || 'Unknown Token',
        decimals: String(typeof localPool.token1.decimals === 'number' ? localPool.token1.decimals : (typeof localPool.token1.decimals === 'string' ? parseInt(localPool.token1.decimals, 10) || 18 : 18)),
      },
    }
  } catch (error) {
    getLogger().debug('quoteService.multihop', 'transformLocalPoolToV2Pair', 'Error transforming local pool to V2 pair', {
      error: getErrorMessage(error),
    })
    return null
  }
}

/**
 * 查找单跳池子（直接交换）
 * ✅ 仅使用本地数据源，不使用 Subgraph
 * ✅ Transform 时用 wrapped 地址匹配：池子存的是 WETH，请求可能是 native (DEFAULT_NATIVE_ADDRESS)，需统一为 wrapped 再比较
 */
async function findDirectPools(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  if (shouldUseSubgraphFirstForQuote()) {
    let skipSubgraph = false
    if (shouldSkipSubgraphWhenGraphPoolWarm()) {
      try {
        skipSubgraph = await isPairCoveredByWarmGraphPool(chainId, tokenIn, tokenOut)
        if (skipSubgraph) {
          getLogger().debug('quoteService.multihop', 'findDirectPools', 'Skipping subgraph — warm graphPool covers pair', {
            chainId,
            tokenIn,
            tokenOut,
          })
        }
      } catch {
        skipSubgraph = false
      }
    }
    if (!skipSubgraph) {
      try {
        const { fetchPoolsFromSubgraphForQuote } = await import('../graphql/services/poolService.subgraph.js')
        const subgraphPools = await fetchPoolsFromSubgraphForQuote(chainId, tokenIn, tokenOut)
        if (subgraphPools.v3Pools.length > 0 || subgraphPools.v2Pools.length > 0) {
          getLogger().debug('quoteService.multihop', 'findDirectPools', 'Using subgraph pools for multihop', {
            chainId,
            tokenIn,
            tokenOut,
            v3PoolsCount: subgraphPools.v3Pools.length,
            v2PoolsCount: subgraphPools.v2Pools.length,
          })
          return subgraphPools
        }
      } catch (error) {
        getLogger().debug('quoteService.multihop', 'findDirectPools', 'Subgraph failed, falling back to local pools', {
          chainId,
          tokenIn,
          tokenOut,
          error: getErrorMessage(error),
        })
      }
    }
  }

  try {
    const qualityGateConfig = loadPoolQualityGateConfigFromEnv()
    const localPools = getLocalPoolsForTokenPair(chainId, tokenIn, tokenOut).filter((pool) =>
      shouldKeepLocalPoolByQualityGate(pool, qualityGateConfig),
    )

    if (localPools.length === 0) {
      if (process.env.VERBOSE_LOGS === 'true') {
        getLogger().debug('quoteService.multihop', 'findDirectPools', 'No pools for token pair (getLocalPoolsForTokenPair returned 0)', {
          chainId,
          tokenIn,
          tokenOut,
        })
      }
      return { v3Pools: [], v2Pools: [] }
    }

    const v3Pools: PoolInfo[] = []
    const v2Pools: V2PairFromSubgraph[] = []

    for (const localPool of localPools) {
      const protocolVersion = localPool.protocolVersion

      if (protocolVersion && protocolVersion.toUpperCase() === 'V2') {
        const v2Pair = transformLocalPoolToV2Pair(localPool, tokenIn, tokenOut, chainId)
        if (v2Pair && isPositive(BigNumber.from(v2Pair.reserve0)) && isPositive(BigNumber.from(v2Pair.reserve1))) {
          v2Pools.push(v2Pair)
        }
      } else {
        const poolInfo = transformLocalPoolToPoolInfo(localPool, tokenIn, tokenOut, chainId)
        if (poolInfo && isValidSqrtPriceX96(poolInfo.sqrtPrice)) {
          v3Pools.push(poolInfo)
        }
      }
    }

    v3Pools.sort((a, b) => {
      const tvlA = Number(a.totalValueLockedUSD || 0)
      const tvlB = Number(b.totalValueLockedUSD || 0)
      if (tvlB !== tvlA) {return tvlB - tvlA}
      const feeOrder = (f: string) => (f === '500' ? 0 : f === '3000' ? 1 : 2)
      return feeOrder(a.feeTier) - feeOrder(b.feeTier)
    })
    v2Pools.sort((a, b) => Number(b.reserveUSD || 0) - Number(a.reserveUSD || 0))

    if (process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug('quoteService.multihop', 'findDirectPools', 'Fetched pools from local data source', {
        chainId,
        tokenIn,
        tokenOut,
        localPoolsCount: localPools.length,
        v3PoolsCount: v3Pools.length,
        v2PoolsCount: v2Pools.length,
      })
    }
    return { v3Pools, v2Pools }
  } catch (error) {
    getLogger().debug('quoteService.multihop', 'findDirectPools', 'Failed to find direct pools from local data', {
      chainId,
      tokenIn,
      tokenOut,
      error: getErrorMessage(error),
    })
    return { v3Pools: [], v2Pools: [] }
  }
}

/**
 * 构建池子路由对象
 */
function buildPoolRoute(
  pool: PoolInfo | V2PairFromSubgraph,
  isV3: boolean,
  tokenIn: string,
  tokenInChainId: number,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOut: string,
  tokenOutChainId: number,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  amountIn: string,
  amountOut: string
): V3PoolInRoute | V2PoolInRoute {
  if (isV3) {
    const v3Pool = pool as PoolInfo
    const sqrtRatioX96Out = toBigIntSafeString(v3Pool.sqrtPrice)
    let tickCurrent: string
    try {
      const sqrtRatioX96JSBI = stringToJSBIForTickMath(sqrtRatioX96Out)
      tickCurrent = String(TickMath.getTickAtSqrtRatio(sqrtRatioX96JSBI))
    } catch {
      tickCurrent = v3Pool.tick
    }
    return {
      type: 'v3-pool',
      tokenIn: {
        address: tokenIn,
        chainId: tokenInChainId,
        symbol: tokenInSymbol,
        decimals: formatTokenInRouteDecimals(tokenInDecimals),
      },
      tokenOut: {
        address: tokenOut,
        chainId: tokenOutChainId,
        symbol: tokenOutSymbol,
        decimals: formatTokenInRouteDecimals(tokenOutDecimals),
      },
      sqrtRatioX96: sqrtRatioX96Out,
      liquidity: toBigIntSafeString(v3Pool.liquidity),
      tickCurrent,
      fee: v3Pool.feeTier,
      amountIn,
      amountOut,
    }
  } else {
    const v2Pair = pool as V2PairFromSubgraph
    const lowerTokenIn = tokenIn.toLowerCase()
    const lowerTokenOut = tokenOut.toLowerCase()
    const poolToken0 = v2Pair.token0.id.toLowerCase()
    const poolToken1 = v2Pair.token1.id.toLowerCase()

    // 验证 tokenIn 和 tokenOut 是否在池子中
    const isToken0In = poolToken0 === lowerTokenIn
    const isToken1In = poolToken1 === lowerTokenIn
    const isToken0Out = poolToken0 === lowerTokenOut
    const isToken1Out = poolToken1 === lowerTokenOut

    // 验证 tokenIn 是否在池子中
    if (!isToken0In && !isToken1In) {
      getLogger().warn('quoteService.multihop', 'buildPoolRoute', 'tokenIn not found in V2 pair', {
        tokenIn,
        poolToken0: v2Pair.token0.id,
        poolToken1: v2Pair.token1.id,
      })
      // 继续执行，但可能数据不正确
    }

    // 验证 tokenOut 是否在池子中
    if (!isToken0Out && !isToken1Out) {
      getLogger().warn('quoteService.multihop', 'buildPoolRoute', 'tokenOut not found in V2 pair', {
        tokenOut,
        poolToken0: v2Pair.token0.id,
        poolToken1: v2Pair.token1.id,
      })
      // 继续执行，但可能数据不正确
    }

    // 验证交换方向是否正确（tokenIn 和 tokenOut 必须不同且在池子中）
    const isValidSwap = (isToken0In && isToken1Out) || (isToken1In && isToken0Out)
    if (!isValidSwap) {
      getLogger().warn('quoteService.multihop', 'buildPoolRoute', 'Invalid swap direction in V2 pair', {
        tokenIn,
        tokenOut,
        poolToken0: v2Pair.token0.id,
        poolToken1: v2Pair.token1.id,
        isToken0In,
        isToken1In,
        isToken0Out,
        isToken1Out,
      })
      // 继续执行，但可能数据不正确
    }

    // 确定 token0 和 token1 的 chainId（同链交换，使用相同的 chainId）
    // 由于是同链交换，tokenInChainId 和 tokenOutChainId 应该相同
    const poolChainId = tokenInChainId // 假设同链交换
    const token0ChainId = poolChainId
    const token1ChainId = poolChainId

    return {
      type: 'v2-pool',
      tokenIn: {
        address: tokenIn,
        chainId: tokenInChainId,
        symbol: tokenInSymbol,
        decimals: formatTokenInRouteDecimals(tokenInDecimals),
        ...tokenInRouteFotFieldsFromLocal(tokenInChainId, tokenIn),
      },
      tokenOut: {
        address: tokenOut,
        chainId: tokenOutChainId,
        symbol: tokenOutSymbol,
        decimals: formatTokenInRouteDecimals(tokenOutDecimals),
        ...tokenInRouteFotFieldsFromLocal(tokenOutChainId, tokenOut),
      },
      reserve0: {
        token: {
          address: v2Pair.token0.id,
          chainId: token0ChainId,
          symbol: v2Pair.token0.symbol,
          decimals: formatTokenInRouteDecimals(safeToNumber(v2Pair.token0.decimals, 18)),
          ...tokenInRouteFotFieldsFromLocal(token0ChainId, v2Pair.token0.id),
        },
        quotient: v2Pair.reserve0,
      },
      reserve1: {
        token: {
          address: v2Pair.token1.id,
          chainId: token1ChainId,
          symbol: v2Pair.token1.symbol,
          decimals: formatTokenInRouteDecimals(safeToNumber(v2Pair.token1.decimals, 18)),
          ...tokenInRouteFotFieldsFromLocal(token1ChainId, v2Pair.token1.id),
        },
        quotient: v2Pair.reserve1,
      },
      amountIn,
      amountOut,
    }
  }
}

/** EXACT_OUTPUT 反向 BFS 节点：从 tokenOut 往回推到 tokenIn */
interface BackwardRouteNode {
  token: string
  amountAtToken: BigNumber
  path: Array<V3PoolInRoute | V2PoolInRoute>
}

/**
 * 查找多跳路径
 * 使用广度优先搜索（BFS）：EXACT_INPUT 正向、EXACT_OUTPUT 反向；支持 3+ 跳
 * 请求的 tokenIn/tokenOut decimals 在合法时优先用于计算与 quoteDecimals，与前端逻辑一致
 */
/**
 * @param initialDirectPools - 调用方已取得的 (tokenIn, tokenOut) 直连池，传入则 legacy BFS 不再对该对调用 getLocalPoolsForTokenPair，避免与 getPoolsFromLocalData 重复
 */
export async function findMultiHopRoute(
  chainId: number,
  tokenIn: string,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOut: string,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  amount: string,
  isExactInput: boolean,
  maxHops: number = 3,
  initialDirectPools?: { v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }
): Promise<{
  route: Array<Array<ClassicPoolInRoute>>
  quote: string
  quoteDecimals: string
}> {
  const startTime = getCurrentTimestamp()
  const tradeType = isExactInput ? 'EXACT_INPUT' : 'EXACT_OUTPUT'
  const routePhaseTiming: MultihopRoutePhaseTiming = {
    graphLoadMs: 0,
    graphEnrichmentMs: 0,
    providerMs: 0,
    legacyBfsMs: 0,
  }

  const validation = validateMultihopInputs(
    chainId,
    tokenIn,
    tokenOut,
    amount,
    maxHops,
    tokenInDecimals,
    tokenOutDecimals
  )
  if (!validation.valid) {
    getLogger().warn('quoteService.multihop', 'findMultiHopRoute', 'Invalid multihop inputs', {
      chainId,
      tokenIn,
      tokenOut,
      error: validation.error,
      metric: 'multihop_validation_fail',
    })
    const quoteDecimals = isExactInput ? tokenOutDecimals : tokenInDecimals
    return { route: [], quote: '0', quoteDecimals: String(quoteDecimals) }
  }

  const maxHopsClamped = validation.maxHopsClamped
  const amountBN = BigNumber.from(amount.trim())

  // ✅ 将 tokenIn/tokenOut 规范化为地址，使本地池匹配生效（如 "eth" / 0x0000 → DEFAULT_NATIVE_ADDRESS，与 unifiedDataSource 中池子 token 一致）
  const chain = getChainFromChainId(chainId)
  const tokenInNorm = (chain ? AddressValidator.parseCurrency(chain, tokenIn).address : tokenIn?.trim())?.toLowerCase() ?? tokenIn.trim().toLowerCase()
  const tokenOutNorm = (chain ? AddressValidator.parseCurrency(chain, tokenOut).address : tokenOut?.trim())?.toLowerCase() ?? tokenOut.trim().toLowerCase()
  tokenIn = tokenInNorm
  tokenOut = tokenOutNorm

  const lowerTokenIn = tokenIn.toLowerCase().trim()
  const lowerTokenOut = tokenOut.toLowerCase().trim()

  getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'multihop_start', {
    chainId,
    tokenIn: lowerTokenIn,
    tokenOut: lowerTokenOut,
    type: tradeType,
    maxHops: maxHopsClamped,
    metric: 'multihop_start',
  })

  if (lowerTokenIn === lowerTokenOut) {
    const quoteDecimals = isExactInput ? tokenOutDecimals : tokenInDecimals
    return {
      route: [],
      quote: amountBN.toString(),
      quoteDecimals: String(quoteDecimals),
    }
  }

  const graphLoadStart = getCurrentTimestamp()
  await loadGraphPoolsForChain(chainId)
  routePhaseTiming.graphLoadMs = getCurrentTimestamp() - graphLoadStart

  const graphPoolsForChain = getLocalGraphPoolsForChain(chainId)
  let tokenInInGraph =
    graphPoolsForChain.length > 0 && graphIncludesToken(chainId, graphPoolsForChain, tokenIn)
  let tokenOutInGraph =
    graphPoolsForChain.length > 0 && graphIncludesToken(chainId, graphPoolsForChain, tokenOut)
  const skipLocalGraphGate = shouldUseSubgraphFirstForQuote()
  const directPoolsExhausted =
    initialDirectPools == null ||
    (initialDirectPools.v3Pools.length === 0 && initialDirectPools.v2Pools.length === 0)
  let tokenMissingFromLocalGraph =
    graphPoolsForChain.length > 0 && (!tokenInInGraph || !tokenOutInGraph)

  // Production closed loop: missing long-tail (RLUSD) → hub-edge subgraph enrich before fast-fail / BFS.
  if (tokenMissingFromLocalGraph && shouldUseSubgraphFirstForQuote()) {
    const enrichStart = getCurrentTimestamp()
    try {
      const { ensureTokensCoveredInLocalGraph } = await import('./quoteService.multihop.graphEnrichment.js')
      const enrich = await ensureTokensCoveredInLocalGraph(chainId, [tokenIn, tokenOut])
      if (enrich.mergedCount > 0) {
        const refreshed = getLocalGraphPoolsForChain(chainId)
        tokenInInGraph = graphIncludesToken(chainId, refreshed, tokenIn)
        tokenOutInGraph = graphIncludesToken(chainId, refreshed, tokenOut)
        tokenMissingFromLocalGraph = !tokenInInGraph || !tokenOutInGraph
      }
    } catch (err) {
      getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'graph_enrichment_failed', {
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        error: err instanceof Error ? err.message : String(err),
      })
    } finally {
      routePhaseTiming.graphEnrichmentMs = getCurrentTimestamp() - enrichStart
    }
  }

  if (!skipLocalGraphGate && tokenMissingFromLocalGraph) {
    const quoteDecimals = isExactInput ? tokenOutDecimals : tokenInDecimals
    getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'token_not_in_local_graph', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
      tokenInInGraph,
      tokenOutInGraph,
      graphPoolCount: graphPoolsForChain.length,
      elapsedMs: getCurrentTimestamp() - startTime,
    })
    return { route: [], quote: '0', quoteDecimals: String(quoteDecimals) }
  }

  // Subgraph-first: still fast-fail when direct pool lookup is empty and token(s) absent from local graph
  // (same outcome as token_not_in_local_graph_after_provider, without LocalGraphRouteProvider.getRoute).
  if (skipLocalGraphGate && directPoolsExhausted && tokenMissingFromLocalGraph) {
    const quoteDecimals = isExactInput ? tokenOutDecimals : tokenInDecimals
    getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'token_not_in_local_graph_fast_fail', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
      tokenInInGraph,
      tokenOutInGraph,
      graphPoolCount: graphPoolsForChain.length,
      elapsedMs: getCurrentTimestamp() - startTime,
    })
    return { route: [], quote: '0', quoteDecimals: String(quoteDecimals) }
  }

  try {
    const providerStart = getCurrentTimestamp()
    const providerResult = await findMultiHopRouteWithProvider(
      chainId,
      tokenIn,
      tokenInDecimals,
      tokenInSymbol,
      tokenOut,
      tokenOutDecimals,
      tokenOutSymbol,
      amountBN.toString(),
      isExactInput,
      maxHopsClamped
    )
    routePhaseTiming.providerMs = getCurrentTimestamp() - providerStart
    if (providerResult.outcome === 'routed' && providerResult.route.length > 0 && providerResult.quote !== '0') {
      getLogger().info('quoteService.multihop', 'findMultiHopRoute', 'provider_route_found', {
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        type: tradeType,
        hops: providerResult.route[0]?.length ?? 0,
        quote: providerResult.quote,
      })
      const totalMs = getCurrentTimestamp() - startTime
      warnSlowMultihopRouteBuilding(chainId, lowerTokenIn, lowerTokenOut, totalMs, routePhaseTiming)
      return {
        route: providerResult.route,
        quote: providerResult.quote,
        quoteDecimals: providerResult.quoteDecimals,
      }
    }
    if (providerResult.outcome === 'no_trade') {
      const quoteDecimals = isExactInput ? tokenOutDecimals : tokenInDecimals
      if (graphPoolsForChain.length > 0 && (!tokenInInGraph || !tokenOutInGraph)) {
        getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'token_not_in_local_graph_after_provider', {
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
          tokenInInGraph,
          tokenOutInGraph,
          graphPoolCount: graphPoolsForChain.length,
          elapsedMs: getCurrentTimestamp() - startTime,
        })
        return { route: [], quote: '0', quoteDecimals: String(quoteDecimals) }
      }
      getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'provider_no_route_falling_back_to_bfs', {
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        graphPoolCount: graphPoolsForChain.length,
        elapsedMs: getCurrentTimestamp() - startTime,
      })
    } else if (providerResult.outcome === 'unconvertible_trade') {
      getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'provider_unconvertible_falling_back_to_bfs', {
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        graphPoolCount: graphPoolsForChain.length,
        elapsedMs: getCurrentTimestamp() - startTime,
      })
    }
  } catch (error) {
    const graphPoolCount = getLocalGraphPoolsForChain(chainId).length
    getLogger().warn('quoteService.multihop', 'findMultiHopRoute', 'LocalGraphRouteProvider failed, falling back to legacy BFS', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
      type: tradeType,
      graphPoolCount,
      error: getErrorMessage(error),
    })
  }

  const legacyBfsStart = getCurrentTimestamp()

  // 单次多跳搜索内按代币对缓存池子；key 与 CacheKeyBuilder 一致用 tokenSortsBefore 规范 token0 < token1
  const poolCache = new Map<string, { v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }>()
  const poolCacheKey = (a: string, b: string) => {
    const x = a.toLowerCase().trim()
    const y = b.toLowerCase().trim()
    const [t0, t1] = AddressValidator.tokenSortsBefore(chainId, x, chainId, y) ? [x, y] : [y, x]
    return `${chainId}:${t0}:${t1}`
  }

  // 复用调用方已取得的直连池，避免对同一 (tokenIn,tokenOut) 再调 getLocalPoolsForTokenPair（与 getPoolsFromLocalData 同源）
  if (initialDirectPools != null) {
    poolCache.set(poolCacheKey(tokenIn, tokenOut), initialDirectPools)
  }

  const getPoolsCached = async (
    cid: number,
    tokenA: string,
    tokenB: string
  ): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> => {
    const key = poolCacheKey(tokenA, tokenB)
    const cached = poolCache.get(key)
    if (cached) {return cached}
    const result = await findDirectPools(cid, tokenA, tokenB)
    poolCache.set(key, result)
    return result
  }

  const directPools = await getPoolsCached(chainId, tokenIn, tokenOut)
  let bestRoute: Array<ClassicPoolInRoute[]> = []
  let bestQuote = BigNumber.from(0)
  const quoteDecimalsByType = isExactInput ? tokenOutDecimals : tokenInDecimals
  let bestQuoteDecimals = String(quoteDecimalsByType)

  const hasDirectPools = directPools.v3Pools.length > 0 || directPools.v2Pools.length > 0
  if (!hasDirectPools) {
    getLogger().debug('quoteService.multihop', 'findMultiHopRoute', 'No direct pool for token pair, will try multi-hop', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
    })
  }

  // 评估直接路径（池子可能为 DEFAULT_NATIVE_ADDRESS 或 WETH，transform 已统一；此处用请求的 tokenIn/tokenOut 即可匹配）
  if (hasDirectPools) {
    for (const pool of directPools.v3Pools) {
      const quote = calculateSingleHopQuote(
        pool,
        true,
        tokenIn,
        tokenInDecimals,
        tokenOut,
        tokenOutDecimals,
        amountBN,
        isExactInput,
        chainId
      )
      if (!isPositive(quote)) {
        continue
      }
      const poolRoute = buildPoolRoute(
        pool,
        true,
        tokenIn,
        chainId,
        tokenInDecimals,
        tokenInSymbol,
        tokenOut,
        chainId,
        tokenOutDecimals,
        tokenOutSymbol,
        amountBN.toString(),
        quote.toString()
      )
      bestRoute = [[poolRoute]]
      bestQuote = quote
      break
    }
    if (!isPositive(bestQuote)) {
      for (const pool of directPools.v2Pools) {
        const quote = calculateSingleHopQuote(
          pool,
          false,
          tokenIn,
          tokenInDecimals,
          tokenOut,
          tokenOutDecimals,
          amountBN,
          isExactInput,
          chainId
        )
        if (!isPositive(quote)) {
          continue
        }
        const poolRoute = buildPoolRoute(
          pool,
          false,
          tokenIn,
          chainId,
          tokenInDecimals,
          tokenInSymbol,
          tokenOut,
          chainId,
          tokenOutDecimals,
          tokenOutSymbol,
          amountBN.toString(),
          quote.toString()
        )
        bestRoute = [[poolRoute]]
        bestQuote = quote
        break
      }
    }
  }

  // EXACT_OUTPUT 多跳：反向 BFS（从 tokenOut 往回推到 tokenIn，amount 为期望输出）
  if (!isExactInput && maxHopsClamped > 1) {
    const intermediateTokens = await getIntermediateTokens(chainId)
    const visited = new Set<string>([lowerTokenOut])
    const queue: BackwardRouteNode[] = [{ token: tokenOut, amountAtToken: amountBN, path: [] }]

    while (queue.length > 0) {
      const current = queue.shift()!
      const lowerCurrent = current.token.toLowerCase().trim()

      if (lowerCurrent === lowerTokenIn) {
        const requiredInput = current.amountAtToken
        if (isPositive(requiredInput) && (bestQuote.isZero() || requiredInput.lt(bestQuote))) {
          bestRoute = [[...current.path].reverse()]
          bestQuote = requiredInput
          bestQuoteDecimals = String(tokenInDecimals)
        }
        continue
      }

      const currentHops = current.path.length
      if (currentHops >= maxHopsClamped || visited.has(lowerCurrent)) {continue}
      visited.add(lowerCurrent)

      const candidatesForPrev = [tokenIn, ...intermediateTokens.filter((t) => t.toLowerCase() !== lowerTokenIn && t.toLowerCase() !== lowerTokenOut)]
      for (const prevToken of candidatesForPrev) {
        const lowerPrev = prevToken.toLowerCase().trim()
        if (lowerPrev === lowerCurrent) {continue}
        const pools = await getPoolsCached(chainId, prevToken, current.token)
        if (pools.v3Pools.length > 0) {
          const pool = pools.v3Pools[0]
          const isToken0Prev = pool.token0.id.toLowerCase() === lowerPrev
          const prevDecimals = isToken0Prev ? pool.token0.decimals : pool.token1.decimals
          const prevSymbol = isToken0Prev ? pool.token0.symbol : pool.token1.symbol
          const currentDecimals = isToken0Prev ? pool.token1.decimals : pool.token0.decimals
          const currentSymbol = isToken0Prev ? pool.token1.symbol : pool.token0.symbol
          const requiredInput = calculateSingleHopQuote(pool, true, prevToken, prevDecimals, current.token, currentDecimals, current.amountAtToken, false, chainId)
            if (isPositive(requiredInput)) {
            const hopRoute = buildPoolRoute(pool, true, prevToken, chainId, prevDecimals, prevSymbol, current.token, chainId, currentDecimals, currentSymbol, requiredInput.toString(), current.amountAtToken.toString())
            queue.push({ token: prevToken, amountAtToken: requiredInput, path: [...current.path, hopRoute] })
          }
        } else if (pools.v2Pools.length > 0) {
          const pool = pools.v2Pools[0]
          const isToken0Prev = pool.token0.id.toLowerCase() === lowerPrev
          const prevDecimals = isToken0Prev ? safeToNumber(pool.token0.decimals, 18) : safeToNumber(pool.token1.decimals, 18)
          const prevSymbol = isToken0Prev ? pool.token0.symbol : pool.token1.symbol
          const currentDecimals = isToken0Prev ? safeToNumber(pool.token1.decimals, 18) : safeToNumber(pool.token0.decimals, 18)
          const currentSymbol = isToken0Prev ? pool.token1.symbol : pool.token0.symbol
          const requiredInput = calculateSingleHopQuote(pool, false, prevToken, prevDecimals, current.token, currentDecimals, current.amountAtToken, false, chainId)
          if (isPositive(requiredInput)) {
            const hopRoute = buildPoolRoute(pool, false, prevToken, chainId, prevDecimals, prevSymbol, current.token, chainId, currentDecimals, currentSymbol, requiredInput.toString(), current.amountAtToken.toString())
            queue.push({ token: prevToken, amountAtToken: requiredInput, path: [...current.path, hopRoute] })
          }
        }
      }
    }
  }

  // EXACT_INPUT 多跳：正向 BFS（支持 3+ 跳）
  if (!isPositive(bestQuote) && maxHopsClamped > 1) {
    const intermediateTokens = await getIntermediateTokens(chainId)
    const visited = new Set<string>([lowerTokenIn])
    const queue: RouteNode[] = []

    // 首跳并行：一次性请求所有 tokenIn -> 中间代币 的池子
    const firstHopTokens = intermediateTokens.filter(
      (t) => t.toLowerCase() !== lowerTokenIn && t.toLowerCase() !== lowerTokenOut
    )
    const firstHopResults = await Promise.all(
      firstHopTokens.map(async (intermediateToken) => {
        const intermediatePools = await getPoolsCached(chainId, tokenIn, intermediateToken)
        return { intermediateToken, intermediatePools }
      })
    )

    for (const { intermediateToken, intermediatePools } of firstHopResults) {
      if (intermediatePools.v3Pools.length > 0) {
        const bestIntermediatePool = intermediatePools.v3Pools[0]
        const isToken0In = bestIntermediatePool.token0.id.toLowerCase() === tokenIn.toLowerCase()
        const intermediateDecimals = isToken0In ? bestIntermediatePool.token1.decimals : bestIntermediatePool.token0.decimals
        const intermediateSymbol = isToken0In ? bestIntermediatePool.token1.symbol : bestIntermediatePool.token0.symbol

        const intermediateAmount = calculateSingleHopQuote(
          bestIntermediatePool,
          true,
          tokenIn,
          tokenInDecimals,
          intermediateToken,
          intermediateDecimals,
          amountBN,
          isExactInput,
          chainId
        )

        if (isPositive(intermediateAmount)) {
          const firstHopRoute = buildPoolRoute(
            bestIntermediatePool,
            true,
            tokenIn,
            chainId,
            tokenInDecimals,
            tokenInSymbol,
            intermediateToken,
            chainId,
            intermediateDecimals,
            intermediateSymbol,
            amountBN.toString(),
            intermediateAmount.toString()
          )
          queue.push({
            token: intermediateToken,
            pools: [{ pool: bestIntermediatePool, isV3: true, outputAmount: intermediateAmount }],
            totalOutput: intermediateAmount,
            path: [firstHopRoute],
          })
        }
      } else if (intermediatePools.v2Pools.length > 0) {
        const bestIntermediatePool = intermediatePools.v2Pools[0]
        const isToken0In = bestIntermediatePool.token0.id.toLowerCase() === tokenIn.toLowerCase()
        const intermediateDecimals = isToken0In
          ? safeToNumber(bestIntermediatePool.token1.decimals, 18)
          : safeToNumber(bestIntermediatePool.token0.decimals, 18)
        const intermediateSymbol = isToken0In ? bestIntermediatePool.token1.symbol : bestIntermediatePool.token0.symbol

        const intermediateAmount = calculateSingleHopQuote(
          bestIntermediatePool,
          false,
          tokenIn,
          tokenInDecimals,
          intermediateToken,
          intermediateDecimals,
          amountBN,
          isExactInput,
          chainId
        )

        if (isPositive(intermediateAmount)) {
          const firstHopRoute = buildPoolRoute(
            bestIntermediatePool,
            false,
            tokenIn,
            chainId,
            tokenInDecimals,
            tokenInSymbol,
            intermediateToken,
            chainId,
            intermediateDecimals,
            intermediateSymbol,
            amountBN.toString(),
            intermediateAmount.toString()
          )
          queue.push({
            token: intermediateToken,
            pools: [{ pool: bestIntermediatePool, isV3: false, outputAmount: intermediateAmount }],
            totalOutput: intermediateAmount,
            path: [firstHopRoute],
          })
        }
      }
    }

    // BFS：从中间代币到 tokenOut
    while (queue.length > 0) {
      const current = queue.shift()!
      const lowerCurrent = current.token.toLowerCase()

      if (lowerCurrent === lowerTokenOut) {
        // 找到完整路径
        const finalQuote = current.totalOutput
        if (isPositive(finalQuote) && finalQuote.gt(bestQuote)) {
          bestRoute = [current.path]
          bestQuote = finalQuote
        }
        continue
      }

      const currentHops = current.path.length
      if (currentHops >= maxHopsClamped || visited.has(lowerCurrent)) {
        continue
      }

      visited.add(lowerCurrent)

      // 3+ 跳：可扩展到其他中间代币（未访问且未达 maxHops）
      if (currentHops + 1 < maxHopsClamped) {
        for (const nextToken of firstHopTokens) {
          const lowerNext = nextToken.toLowerCase().trim()
          if (lowerNext === lowerTokenOut || visited.has(lowerNext)) {continue}
          const nextPools = await getPoolsCached(chainId, current.token, nextToken)
          if (nextPools.v3Pools.length > 0) {
            const pool = nextPools.v3Pools[0]
            const isToken0Current = pool.token0.id.toLowerCase() === current.token.toLowerCase()
            const currentDecimals = isToken0Current ? pool.token0.decimals : pool.token1.decimals
            const currentSymbol = isToken0Current ? pool.token0.symbol : pool.token1.symbol
            const nextDecimals = isToken0Current ? pool.token1.decimals : pool.token0.decimals
            const nextSymbol = isToken0Current ? pool.token1.symbol : pool.token0.symbol
            const nextAmount = calculateSingleHopQuote(pool, true, current.token, currentDecimals, nextToken, nextDecimals, current.totalOutput, true, chainId)
            if (isPositive(nextAmount)) {
              const hopRoute = buildPoolRoute(pool, true, current.token, chainId, currentDecimals, currentSymbol, nextToken, chainId, nextDecimals, nextSymbol, current.totalOutput.toString(), nextAmount.toString())
              queue.push({
                token: nextToken,
                pools: [{ pool, isV3: true, outputAmount: nextAmount }],
                totalOutput: nextAmount,
                path: [...current.path, hopRoute],
              })
            }
          } else if (nextPools.v2Pools.length > 0) {
            const pool = nextPools.v2Pools[0]
            const isToken0Current = pool.token0.id.toLowerCase() === current.token.toLowerCase()
            const currentDecimals = isToken0Current ? safeToNumber(pool.token0.decimals, 18) : safeToNumber(pool.token1.decimals, 18)
            const currentSymbol = isToken0Current ? pool.token0.symbol : pool.token1.symbol
            const nextDecimals = isToken0Current ? safeToNumber(pool.token1.decimals, 18) : safeToNumber(pool.token0.decimals, 18)
            const nextSymbol = isToken0Current ? pool.token1.symbol : pool.token0.symbol
            const nextAmount = calculateSingleHopQuote(pool, false, current.token, currentDecimals, nextToken, nextDecimals, current.totalOutput, true, chainId)
            if (isPositive(nextAmount)) {
              const hopRoute = buildPoolRoute(pool, false, current.token, chainId, currentDecimals, currentSymbol, nextToken, chainId, nextDecimals, nextSymbol, current.totalOutput.toString(), nextAmount.toString())
              queue.push({
                token: nextToken,
                pools: [{ pool, isV3: false, outputAmount: nextAmount }],
                totalOutput: nextAmount,
                path: [...current.path, hopRoute],
              })
            }
          }
        }
      }

      // 查找从当前代币到 tokenOut 的路径（最后一跳或直达）
      const finalPools = await getPoolsCached(chainId, current.token, tokenOut)

      // 优先使用 V3 池子
      if (finalPools.v3Pools.length > 0) {
        const bestFinalPool = finalPools.v3Pools[0]
        const isToken0Current = bestFinalPool.token0.id.toLowerCase() === current.token.toLowerCase()
        const currentDecimals = isToken0Current ? bestFinalPool.token0.decimals : bestFinalPool.token1.decimals
        const currentSymbol = isToken0Current ? bestFinalPool.token0.symbol : bestFinalPool.token1.symbol

        const finalAmount = calculateSingleHopQuote(
          bestFinalPool,
          true, // isV3
          current.token,
          currentDecimals,
          tokenOut,
          tokenOutDecimals,
          current.totalOutput,
          isExactInput,
          chainId
        )

        if (isPositive(finalAmount)) {
          const secondHopRoute = buildPoolRoute(
            bestFinalPool,
            true, // isV3
            current.token,
            chainId,
            currentDecimals,
            currentSymbol,
            tokenOut,
            chainId,
            tokenOutDecimals,
            tokenOutSymbol,
            current.totalOutput.toString(),
            finalAmount.toString()
          )

          const finalQuote = finalAmount
          if (finalQuote.gt(bestQuote)) {
            bestRoute = [[...current.path, secondHopRoute]]
            bestQuote = finalQuote
          }
        }
      } else if (finalPools.v2Pools.length > 0) {
        // 使用 V2 池子
        const bestFinalPool = finalPools.v2Pools[0]
        const isToken0Current = bestFinalPool.token0.id.toLowerCase() === current.token.toLowerCase()
        const currentDecimals = isToken0Current
          ? safeToNumber(bestFinalPool.token0.decimals, 18)
          : safeToNumber(bestFinalPool.token1.decimals, 18)
        const currentSymbol = isToken0Current ? bestFinalPool.token0.symbol : bestFinalPool.token1.symbol

        const finalAmount = calculateSingleHopQuote(
          bestFinalPool,
          false, // isV3
          current.token,
          currentDecimals,
          tokenOut,
          tokenOutDecimals,
          current.totalOutput,
          isExactInput,
          chainId
        )

        if (isPositive(finalAmount)) {
          const secondHopRoute = buildPoolRoute(
            bestFinalPool,
            false, // isV3
            current.token,
            chainId,
            currentDecimals,
            currentSymbol,
            tokenOut,
            chainId,
            tokenOutDecimals,
            tokenOutSymbol,
            current.totalOutput.toString(),
            finalAmount.toString()
          )

          const finalQuote = finalAmount
          if (finalQuote.gt(bestQuote)) {
            bestRoute = [[...current.path, secondHopRoute]]
            bestQuote = finalQuote
          }
        }
      }
    }
  }

  routePhaseTiming.legacyBfsMs = getCurrentTimestamp() - legacyBfsStart

  const durationMs = getCurrentTimestamp() - startTime
  const hops = bestRoute.length > 0 ? bestRoute[0].length : 0
  const success = bestRoute.length > 0 && isPositive(bestQuote)

  warnSlowMultihopRouteBuilding(chainId, lowerTokenIn, lowerTokenOut, durationMs, routePhaseTiming)

  getLogger().info('quoteService.multihop', 'findMultiHopRoute', 'multihop_done', {
    chainId,
    tokenIn: lowerTokenIn,
    tokenOut: lowerTokenOut,
    type: tradeType,
    durationMs,
    graphLoadMs: routePhaseTiming.graphLoadMs,
    graphEnrichmentMs: routePhaseTiming.graphEnrichmentMs,
    providerMs: routePhaseTiming.providerMs,
    legacyBfsMs: routePhaseTiming.legacyBfsMs,
    success,
    hops,
    quote: bestQuote.toString(),
    metric: 'multihop_done',
  })

  return {
    route: bestRoute,
    quote: bestQuote.toString(),
    quoteDecimals: bestQuoteDecimals,
  }
}

export interface QuoteGraphPairCoverage {
  chainId: number
  tokenIn: string
  tokenOut: string
  graphPoolCount: number
  tokenInInGraph: boolean
  tokenOutInGraph: boolean
  /** Both tokens appear in at least one graph pool leg (required for provider search). */
  pairEligibleForProvider: boolean
}

/** Quote routing graph presence for a token pair (local-first / LocalGraphRouteProvider). */
export function getQuoteGraphPairCoverage(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): QuoteGraphPairCoverage {
  const pools = getLocalGraphPoolsForChain(chainId)
  const tokenInInGraph = pools.length > 0 && graphIncludesToken(chainId, pools, tokenIn)
  const tokenOutInGraph = pools.length > 0 && graphIncludesToken(chainId, pools, tokenOut)
  return {
    chainId,
    tokenIn: tokenIn.toLowerCase(),
    tokenOut: tokenOut.toLowerCase(),
    graphPoolCount: pools.length,
    tokenInInGraph,
    tokenOutInGraph,
    pairEligibleForProvider: tokenInInGraph && tokenOutInGraph,
  }
}


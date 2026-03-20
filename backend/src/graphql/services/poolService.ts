/**
 * Pool Service
 *
 * Service for fetching pool data for quote calculations
 * Priority: Local Data Source (priority 1) -> Subgraph (priority 2, fallback)
 * Handles V3 pools and V2 pairs queries with proper error handling and data transformation
 *
 * Uses centralized GraphQL queries:
 * - GET_POOLS_FOR_PAIR_QUERY: Fetches V3 pools with fields needed for quote calculations
 * - GET_V2_PAIRS_FOR_PAIR_QUERY: Fetches V2 pairs with reserve and liquidity data
 */

import { BigNumber } from '@ethersproject/bignumber'
import { parseUnits } from '@ethersproject/units'
import { logger } from '../../utils/logger.js'
import { safeToNumber } from '../../services/math-helpers/index.js'
import type { Chain } from '../../types/chain.js'
import type { PoolInfo, V2PairFromSubgraph } from '../../services/quoteService.types.js'
import { fetchPoolsFromSubgraph } from './poolService.subgraph.js'
import type { LocalPoolDataSource } from '../../types/dataSource.types.js'
import { loadPoolServiceConfig } from './config/poolServiceConfig.js'
import {
  getChainFromChainId,
  getChainId,
  getWrappedNativeAddressByChain,
  getNativeAddress,
  DEFAULT_NATIVE_ADDRESS,
} from '../../constants/chainAddresses.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { AddressValidator } from '../utils/validation.js'
import { buildQuotePoolInfo, buildQuoteV2PairOutput } from './quotePoolOutputBuilders.js'
import { getLocalPoolsByChainId, getLocalPoolsForTokenPair } from './localDataService.js'
import {
  isValidSqrtPriceX96,
  deriveSqrtPriceX96FromToken0Price,
  deriveSqrtPriceX96FromToken1Price,
} from '../../services/quoteService.calculations.js'

/** 开启时在 fetchPoolsFromLocalData / transform / poolMatches 路径打日志，便于定位 quote 直连池未命中原因（仅调试用，与前端约定无关） */
const DEBUG_QUOTE_POOL =
  process.env.DEBUG_POOL_QUOTE === '1' || process.env.DEBUG_POOL_QUOTE === 'true'

function quoteDebugLog(message: string, data?: Record<string, unknown>): void {
  if (DEBUG_QUOTE_POOL) {
    logger.warn('poolService', 'quote-debug', message, data ?? {})
  }
}

/**
 * ✅ 本地池数据结构定义（兼容 LocalPoolDataSource）
 */
interface LocalPoolToken {
  id?: string
  address?: string
  symbol?: string
  name?: string
  decimals?: number | string
  priceUSD?: string | number
  reserve?: string | number  // V2 specific field
}

interface LocalPool {
  context?: Record<string, unknown>
  id?: string
  /** 池合约地址（42 字符），unifiedDataSource 有 address 时传入，供链上刷新用 */
  address?: string
  token0?: LocalPoolToken
  token1?: LocalPoolToken
  feeTier?: string | number
  fee?: string | number
  liquidity?: string | number
  sqrtPrice?: string | number
  tick?: string | number
  token0Price?: string | number
  token1Price?: string | number
  totalValueLockedUSD?: string | number | { value: number; currency: string }  // 兼容 Amount 类型
  tvlUSD?: string | number | { value: number; currency: string }  // 兼容 Amount 类型
  protocolVersion?: string
  version?: string
  protocol?: string
  // V2 specific fields
  reserve0?: string | number
  reserve1?: string | number
  reserveUSD?: string | number | { value: number; currency: string }  // 兼容 Amount 类型
  totalSupply?: string | number
}

/**
 * ✅ 将 LocalPoolDataSource 转换为 LocalPool（处理 Amount 类型）
 */
function normalizeLocalPool(pool: LocalPoolDataSource, context?: Record<string, unknown>): LocalPool {
  const normalizeAmount = (amount: string | number | { value: string | number; currency?: string } | undefined): string | number | undefined => {
    if (!amount) return undefined
    if (typeof amount === 'object' && 'value' in amount) {
      return typeof amount.value === 'number' ? amount.value : String(amount.value)
    }
    return amount
  }

  return {
    ...(context ? { ...pool, context } : pool),
    totalValueLockedUSD: normalizeAmount(pool.totalValueLockedUSD),
    // LocalPoolDataSource 没有 tvlUSD 和 reserveUSD，使用 totalValueLockedUSD 作为后备
    tvlUSD: normalizeAmount(pool.totalValueLockedUSD),
    reserveUSD: normalizeAmount(pool.totalValueLockedUSD),
  }
}

/**
 * Helper function to check if an error is a network/subgraph error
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
 * Check if pool token pair matches request (tokenIn, tokenOut), treating native (DEFAULT_NATIVE_ADDRESS) as WETH.
 * Returns match result and the request-side token ids to use in output so route builder sees tokenIn/tokenOut.
 */
function poolMatchesRequest(
  chain: Chain,
  tokenIn: string,
  tokenOut: string,
  poolToken0: string,
  poolToken1: string
): { match: boolean; isToken0First: boolean; token0Id: string; token1Id: string } {
  const lowerTokenIn = tokenIn.toLowerCase()
  const lowerTokenOut = tokenOut.toLowerCase()
  const wrapped = getWrappedNativeAddressByChain(chain)?.toLowerCase() ?? ''
  const nativeAddr = getNativeAddress(chain).toLowerCase()
  const currencyIn = currencyFromChainAndAddress(chain, tokenIn)
  const currencyOut = currencyFromChainAndAddress(chain, tokenOut)
  const poolCur0 = currencyFromChainAndAddress(chain, poolToken0)
  const poolCur1 = currencyFromChainAndAddress(chain, poolToken1)
  // 显式识别 DEFAULT_NATIVE_ADDRESS / getNativeAddress(chain)，避免依赖 currency 解析（测试/多入口下更稳）
  const isNativeIn =
    lowerTokenIn === nativeAddr ||
    lowerTokenIn === DEFAULT_NATIVE_ADDRESS.toLowerCase() ||
    (currencyIn !== null && isNativeCurrency(currencyIn))
  const isNativeOut =
    lowerTokenOut === nativeAddr ||
    lowerTokenOut === DEFAULT_NATIVE_ADDRESS.toLowerCase() ||
    (currencyOut !== null && isNativeCurrency(currencyOut))
  const isNativePool0 = poolCur0 !== null && isNativeCurrency(poolCur0)
  const isNativePool1 = poolCur1 !== null && isNativeCurrency(poolCur1)
  // 请求 native(DEFAULT_NATIVE_ADDRESS) 匹配池子里的 WETH；请求 WETH 也要匹配池子里的 native
  const tokenInMatches0 =
    poolToken0 === lowerTokenIn || (isNativeIn && poolToken0 === wrapped) || (lowerTokenIn === wrapped && isNativePool0)
  const tokenInMatches1 =
    poolToken1 === lowerTokenIn || (isNativeIn && poolToken1 === wrapped) || (lowerTokenIn === wrapped && isNativePool1)
  const tokenOutMatches0 =
    poolToken0 === lowerTokenOut || (isNativeOut && poolToken0 === wrapped) || (lowerTokenOut === wrapped && isNativePool0)
  const tokenOutMatches1 =
    poolToken1 === lowerTokenOut || (isNativeOut && poolToken1 === wrapped) || (lowerTokenOut === wrapped && isNativePool1)
  if (tokenInMatches0 && tokenOutMatches1) return { match: true, isToken0First: true, token0Id: tokenIn, token1Id: tokenOut }
  if (tokenInMatches1 && tokenOutMatches0) return { match: true, isToken0First: false, token0Id: tokenOut, token1Id: tokenIn }
  quoteDebugLog('poolMatchesRequest: no match', {
    tokenIn: lowerTokenIn,
    tokenOut: lowerTokenOut,
    poolToken0,
    poolToken1,
    wrapped,
    nativeAddr,
    isNativeIn,
    isNativeOut,
    tokenInMatches0,
    tokenInMatches1,
    tokenOutMatches0,
    tokenOutMatches1,
  })
  return { match: false, isToken0First: false, token0Id: '', token1Id: '' }
}

/** 从 unifiedDataSource 的 number / { value } 中取出数值字符串，与 quoteService.multihop 一致 */
function extractNumericValue(value: string | number | { value: string | number } | undefined): string {
  if (value === null || value === undefined || value === '') return '0'
  if (typeof value === 'number') return value.toString()
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: string | number }).value)
  }
  return '0'
}

/** 从池子 token 取地址（与 localDataService.getPoolTokenAddress 一致：优先 address，否则从 id "CHAIN:addr" 解析） */
function getPoolTokenAddressFromToken(token: LocalPoolToken | undefined): string | null {
  if (!token) return null
  const addr = token.address?.trim()
  if (addr) return addr.toLowerCase()
  const id = token.id?.trim()
  if (id && id.includes(':')) {
    const part = id.split(':')[1]?.trim()
    if (part) return part.toLowerCase()
  }
  if (id && /^0x[a-fA-F0-9]{40}$/.test(id)) return id.toLowerCase()
  return null
}

/**
 * Transform local pool data to PoolInfo format.
 * Treats native (DEFAULT_NATIVE_ADDRESS) as matching WETH so ETH->USDC requests match WETH-USDC pools.
 * ✅ unifiedDataSource 常无 sqrtPrice 字段，从 token0Price/token1Price 推导以支持单跳报价
 * @param chainIdOpt - 若传入则优先使用，避免在无 GraphQL context 时 getChainId(chain) 异常（如 Trading API 测试）
 */
function transformLocalPoolToPoolInfo(
  localPool: LocalPool,
  tokenIn: string,
  tokenOut: string,
  chain: Chain,
  chainIdOpt?: number
): PoolInfo | null {
  try {
    const poolToken0 = getPoolTokenAddressFromToken(localPool.token0)
    const poolToken1 = getPoolTokenAddressFromToken(localPool.token1)
    quoteDebugLog('transformLocalPoolToPoolInfo entry', {
      poolId: localPool.id,
      chainIdOpt,
      tokenIn,
      tokenOut,
      poolToken0,
      poolToken1,
    })
    if (!poolToken0 || !poolToken1) {
      quoteDebugLog('transformLocalPoolToPoolInfo: skip (missing poolToken0/poolToken1)', {
        poolId: localPool.id,
      })
      return null
    }

    const { match, isToken0First } = poolMatchesRequest(chain, tokenIn, tokenOut, poolToken0, poolToken1)
    quoteDebugLog('transformLocalPoolToPoolInfo after poolMatchesRequest', {
      poolId: localPool.id,
      match,
      isToken0First,
    })
    if (!match) {
      quoteDebugLog('transformLocalPoolToPoolInfo: skip (no match)', { poolId: localPool.id })
      return null
    }

    // ✅ buildRouteAndQuote / calculateV3Output 约定：price = token1/token0，且未按 isToken0In 翻转，故 PoolInfo 必须统一为 token0=tokenIn、token1=tokenOut
    const outToken0Id = tokenIn
    const outToken1Id = tokenOut
    const token0Data = isToken0First ? localPool.token0 : localPool.token1
    const token1Data = isToken0First ? localPool.token1 : localPool.token0
    if (!token0Data || !token1Data) {
      quoteDebugLog('transformLocalPoolToPoolInfo: skip (missing token0Data/token1Data)', {
        poolId: localPool.id,
      })
      return null
    }
    const chainId = chainIdOpt ?? getChainId(chain)
    quoteDebugLog('transformLocalPoolToPoolInfo chainId resolved', {
      poolId: localPool.id,
      chainId,
      usedChainIdOpt: chainIdOpt != null,
    })

    // ✅ 输出约定 token0=tokenIn、token1=tokenOut，故 price=token1/token0；先得到该顺序下的 token0Price（用于推导 sqrtPrice）
    const rawP0 = extractNumericValue(localPool.token0Price)
    const rawP1 = extractNumericValue(localPool.token1Price)
    const priceForSqrt = isToken0First ? rawP0 : rawP1
    const priceForSqrtAlt = isToken0First ? rawP1 : rawP0

    // ✅ 无 sqrtPrice 时从 token0Price/token1Price 推导；推导出的 sqrtPrice 必须对应 (token0=tokenIn, token1=tokenOut) 的 price=tokenOut/tokenIn
    const resolvedSqrtPrice = ((): string => {
      try {
        const fromPool = extractNumericValue(localPool.sqrtPrice as string | number | undefined)
        if (isValidSqrtPriceX96(fromPool)) return fromPool
        const fromToken0 = deriveSqrtPriceX96FromToken0Price(priceForSqrt)
        if (isValidSqrtPriceX96(fromToken0)) return fromToken0
        return deriveSqrtPriceX96FromToken1Price(priceForSqrtAlt)
      } catch (sqrtError) {
        logger.debug('poolService', 'transformLocalPoolToPoolInfo', 'sqrtPrice derivation failed', {
          poolId: localPool.id,
          error: sqrtError instanceof Error ? sqrtError.message : String(sqrtError),
        })
        return '0'
      }
    })()

    // ✅ 输出 PoolInfo 约定 token0=tokenIn、token1=tokenOut；token0Price = token1/token0（即 tokenOut 每单位 tokenIn）
    // 当 !isToken0First 时池子顺序为 token0=tokenOut、token1=tokenIn，需交换 pool 的 token0Price/token1Price 再填入
    const rawToken0Price = extractNumericValue(localPool.token0Price)
    const rawToken1Price = extractNumericValue(localPool.token1Price)
    const p0USD = Number(extractNumericValue(token0Data.priceUSD as string | number | undefined)) || 0
    const p1USD = Number(extractNumericValue(token1Data.priceUSD as string | number | undefined)) || 0
    let outToken0Price: string
    let outToken1Price: string
    if (isToken0First) {
      outToken0Price = rawToken0Price
      outToken1Price = rawToken1Price
    } else {
      outToken0Price = rawToken1Price
      outToken1Price = rawToken0Price
    }
    // 当池子无 token0Price/token1Price 或为 0 时，用 priceUSD 推导（与 convert/Token.market 一致，避免错误价格如 306591000）
    if ((!outToken0Price || outToken0Price === '0' || parseFloat(outToken0Price) <= 0) && p0USD > 0 && p1USD > 0) {
      const ratio = p0USD / p1USD
      outToken0Price = String(ratio)
      outToken1Price = ratio > 0 ? String(1 / ratio) : '0'
    }

    // 若 sqrtPrice 仍无效但已有正确的 token0Price（含 priceUSD 回退），用其重新推导 sqrtPrice
    let finalSqrtPrice = resolvedSqrtPrice
    if (!isValidSqrtPriceX96(finalSqrtPrice) && outToken0Price && parseFloat(outToken0Price) > 0) {
      try {
        const fromDerived = deriveSqrtPriceX96FromToken0Price(outToken0Price)
        if (isValidSqrtPriceX96(fromDerived)) finalSqrtPrice = fromDerived
      } catch {
        // keep finalSqrtPrice as resolvedSqrtPrice
      }
    }

    const poolAddress =
      localPool.address && /^0x[a-fA-F0-9]{40}$/.test(localPool.address.trim())
        ? localPool.address.trim().toLowerCase()
        : undefined
    quoteDebugLog('transformLocalPoolToPoolInfo: returning PoolInfo', {
      poolId: localPool.id,
      outToken0Id,
      outToken1Id,
    })
    return buildQuotePoolInfo({
      id: localPool.id || `${outToken0Id}-${outToken1Id}`,
      chainId,
      poolAddress,
      token0: {
        id: outToken0Id,
        decimals: safeToNumber(extractNumericValue(token0Data.decimals as string | number | undefined), 18),
        priceUSD: String(p0USD || '0'),
        symbol: token0Data.symbol,
        name: token0Data.name,
      },
      token1: {
        id: outToken1Id,
        decimals: safeToNumber(extractNumericValue(token1Data.decimals as string | number | undefined), 18),
        priceUSD: String(p1USD || '0'),
        symbol: token1Data.symbol,
        name: token1Data.name,
      },
      feeTier: localPool.feeTier || localPool.fee || '3000',
      liquidity: String(extractNumericValue(localPool.liquidity as string | number | undefined) || extractNumericValue((localPool as { totalLiquidity?: string | number }).totalLiquidity) || extractNumericValue(localPool.totalValueLockedUSD as string | number | undefined) || '0'),
      sqrtPrice: finalSqrtPrice,
      tick: String(extractNumericValue(localPool.tick as string | number | undefined) || '0'),
      token0Price: outToken0Price,
      token1Price: outToken1Price,
      totalValueLockedUSD: String(extractNumericValue(localPool.totalValueLockedUSD as string | number | undefined) || extractNumericValue(localPool.tvlUSD as string | number | undefined) || '0'),
    })
  } catch (error) {
    quoteDebugLog('transformLocalPoolToPoolInfo: throw', {
      poolId: localPool.id,
      tokenIn,
      tokenOut,
      poolToken0: getPoolTokenAddressFromToken(localPool.token0),
      poolToken1: getPoolTokenAddressFromToken(localPool.token1),
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    logger.warn('poolService', 'transformLocalPoolToPoolInfo', 'Error transforming local pool', {
      poolId: localPool.id,
      tokenIn,
      tokenOut,
      poolToken0: getPoolTokenAddressFromToken(localPool.token0),
      poolToken1: getPoolTokenAddressFromToken(localPool.token1),
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    return null
  }
}

/**
 * 将可能为小数形式的储备量转为 wei 字符串（BigNumber 只接受整数）
 */
function reserveToWeiString(value: string, decimals: number): string {
  const s = value.trim()
  if (!s || s === '0') return '0'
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

/**
 * Transform local pool data to V2PairFromSubgraph format.
 * Treats native (DEFAULT_NATIVE_ADDRESS) as matching WETH so ETH->USDC requests match WETH-USDC pools.
 */
function transformLocalPoolToV2Pair(localPool: LocalPool, tokenIn: string, tokenOut: string, chain: Chain): V2PairFromSubgraph | null {
  try {
    const poolToken0 = localPool.token0?.address?.toLowerCase()
    const poolToken1 = localPool.token1?.address?.toLowerCase()
    if (!poolToken0 || !poolToken1) return null

    const { match, isToken0First, token0Id, token1Id } = poolMatchesRequest(chain, tokenIn, tokenOut, poolToken0, poolToken1)
    if (!match) return null

    const protocolVersion = localPool.protocolVersion || localPool.version || localPool.protocol
    if (protocolVersion && protocolVersion.toUpperCase() !== 'V2') {
      return null
    }
    if (!localPool.token0 || !localPool.token1) return null

    const token0 = isToken0First ? localPool.token0 : localPool.token1
    const token1 = isToken0First ? localPool.token1 : localPool.token0

    const dec0 = safeToNumber(token0.decimals, 18)
    const dec1 = safeToNumber(token1.decimals, 18)
    const rawReserve0 = String(localPool.reserve0 || localPool.token0?.reserve || '0')
    const rawReserve1 = String(localPool.reserve1 || localPool.token1?.reserve || '0')

    const chainId = getChainId(chain)
    const [id0, id1] = AddressValidator.tokenSortsBefore(chainId, token0Id, chainId, token1Id) ? [token0Id, token1Id] : [token1Id, token0Id]
    return buildQuoteV2PairOutput({
      id: localPool.id || `${id0}-${id1}`,
      chainId,
      reserve0: reserveToWeiString(rawReserve0, dec0),
      reserve1: reserveToWeiString(rawReserve1, dec1),
      reserveUSD: String(localPool.reserveUSD || localPool.totalValueLockedUSD || localPool.tvlUSD || '0'),
      totalSupply: String(localPool.totalSupply || '0'),
      token0: {
        id: token0Id,
        symbol: token0.symbol,
        name: token0.name,
        decimals: String(safeToNumber(token0.decimals, 18)),
      },
      token1: {
        id: token1Id,
        symbol: token1.symbol,
        name: token1.name,
        decimals: String(safeToNumber(token1.decimals, 18)),
      },
    })
  } catch (error) {
    logger.debug('poolService', 'transformLocalPoolToV2Pair', 'Error transforming local pool to V2 pair', {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Fetch pools from local data source (priority 1)
 */
async function fetchPoolsFromLocalData(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  try {
    // Use the shared chain resolver so runtime and tests use one mapping path.
    const chain = getChainFromChainId(chainId)
    quoteDebugLog('fetchPoolsFromLocalData start', {
      chainId,
      chainIsNull: chain == null,
      chainValue: chain ?? undefined,
    })
    if (!chain) {
      quoteDebugLog('fetchPoolsFromLocalData: early return (unsupported chainId)', { chainId })
      logger.debug('poolService', 'fetchPoolsFromLocalData', 'Unsupported chainId', { chainId })
      return { v3Pools: [], v2Pools: [] }
    }

    const localPools = getLocalPoolsForTokenPair(chainId, tokenIn, tokenOut)
    quoteDebugLog('fetchPoolsFromLocalData after getLocalPoolsForTokenPair', {
      chainId,
      tokenIn,
      tokenOut,
      localPoolsCount: localPools.length,
    })

    if (localPools.length === 0) {
      // 不在此处调用 getLocalPoolsByChainId，避免与 multihop/getCurrentBlockNumber 重复调用（单次 quote 只应调 1 次）
      logger.debug('poolService', 'fetchPoolsFromLocalData', 'No pools for token pair', {
        chainId,
        tokenIn,
        tokenOut,
        hint: 'Local getLocalPoolsForTokenPair returned empty; multihop may use getLocalPoolsByChainId for this chain',
      })
      return { v3Pools: [], v2Pools: [] }
    }

    const v3Pools: PoolInfo[] = []
    const v2Pools: V2PairFromSubgraph[] = []

    for (const localPoolDataSource of localPools) {
      // ✅ 将 LocalPoolDataSource 转换为 LocalPool（处理 Amount 类型）
      const localPool = normalizeLocalPool(localPoolDataSource)
      const protocolVersion = localPool.protocolVersion

      if (protocolVersion && protocolVersion.toUpperCase() === 'V2') {
        // V2 pool
        const v2Pair = transformLocalPoolToV2Pair(localPool, tokenIn, tokenOut, chain)
        if (v2Pair) {
          v2Pools.push(v2Pair)
        }
      } else {
        // V3 or V4 pool (treat as V3 for now)
        const poolInfo = transformLocalPoolToPoolInfo(localPool, tokenIn, tokenOut, chain, chainId)
        if (poolInfo) {
          v3Pools.push(poolInfo)
        }
      }
    }

    quoteDebugLog('fetchPoolsFromLocalData after loop', {
      chainId,
      tokenIn,
      tokenOut,
      v3PoolsLength: v3Pools.length,
      v2PoolsLength: v2Pools.length,
    })

    logger.debug('poolService', 'fetchPoolsFromLocalData', 'Fetched pools from local data source', {
      chainId,
      chain,
      tokenIn,
      tokenOut,
      v3PoolsCount: v3Pools.length,
      v2PoolsCount: v2Pools.length,
    })

    return { v3Pools, v2Pools }
  } catch (error) {
    logger.debug('poolService', 'fetchPoolsFromLocalData', 'Error fetching pools from local data source', {
      error: error instanceof Error ? error.message : String(error),
      chainId,
      tokenIn,
      tokenOut,
    })
    return { v3Pools: [], v2Pools: [] }
  }
}

/**
 * 仅从本地数据源获取指定代币对的池子数据（不走外部 Subgraph）。
 * 报价主流程应使用此方法；需要外部数据时使用 getPoolsFromSubgraph 或 fetchPoolsFromSubgraph。
 *
 * @param chainId - Chain ID
 * @param tokenIn - Input token address (e.g. DEFAULT_NATIVE_ADDRESS for native, or WETH)
 * @param tokenOut - Output token address
 * @returns Object containing V3 pools and V2 pools
 */
export async function getPoolsFromLocalData(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  return fetchPoolsFromLocalData(chainId, tokenIn, tokenOut)
}

/**
 * 获取指定代币对的池子数据。
 * 也实现从本地获取数据：优先从本地数据源（unifiedDataSource / getLocalPoolsForTokenPair）获取，
 * 若无结果再回退到子图查询。
 *
 * Fetch pool data for a token pair.
 * Also implements local data source: tries local first (unifiedDataSource / getLocalPoolsForTokenPair),
 * then falls back to subgraph when config allows.
 *
 * @param chainId - Chain ID
 * @param tokenIn - Input token address (e.g. DEFAULT_NATIVE_ADDRESS for native, or WETH)
 * @param tokenOut - Output token address
 * @returns Object containing V3 pools and V2 pools
 */
export async function getPoolsFromSubgraph(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  const config = loadPoolServiceConfig()
  const lowerTokenIn = tokenIn.toLowerCase()
  const lowerTokenOut = tokenOut.toLowerCase()

  // 优先级 1: 从本地数据源获取（最快，最可靠）
  if (config.useLocalDataFirst) {
    if (config.enableDetailedLogging) {
      logger.debug('poolService', 'getPoolsFromSubgraph', 'Trying local data source first (priority 1)', {
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
      })
    }

    try {
      const localPools = await fetchPoolsFromLocalData(chainId, tokenIn, tokenOut)

      if (localPools.v3Pools.length > 0 || localPools.v2Pools.length > 0) {
        if (config.enableDetailedLogging) {
          logger.info('poolService', 'getPoolsFromSubgraph', 'Found pools in local data source (priority 1)', {
            chainId,
            tokenIn: lowerTokenIn,
            tokenOut: lowerTokenOut,
            v3PoolsCount: localPools.v3Pools.length,
            v2PoolsCount: localPools.v2Pools.length,
            source: 'local',
          })
        }
        return localPools
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        logger.debug('poolService', 'getPoolsFromSubgraph', 'Local data source failed or returned no pools, trying subgraph (priority 2)', {
          error: error instanceof Error ? error.message : String(error),
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
        })
      }
    }
  }

  // 优先级 2: 如果本地数据源返回空结果，尝试从子图获取（回退）
  if (!config.fallbackToSubgraph) {
    return { v3Pools: [], v2Pools: [] }
  }

  if (config.enableDetailedLogging) {
    logger.debug('poolService', 'getPoolsFromSubgraph', 'Local data source returned no pools, trying subgraph as fallback (priority 2)', {
      chainId,
      tokenIn: lowerTokenIn,
      tokenOut: lowerTokenOut,
    })
  }

  try {
    return await fetchPoolsFromSubgraph(chainId, lowerTokenIn, lowerTokenOut)
  } catch (error) {
    const isNetworkErr = isNetworkError(error)
    if (isNetworkErr) {
      logger.error('poolService', 'getPoolsFromSubgraph', 'Failed to fetch pools from subgraph (network error)', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        errorType: 'network',
      })
    } else {
      logger.error('poolService', 'getPoolsFromSubgraph', 'Failed to fetch pools from subgraph (query error)', {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
        errorType: 'query',
      })
    }
    return { v3Pools: [], v2Pools: [] }
  }
}


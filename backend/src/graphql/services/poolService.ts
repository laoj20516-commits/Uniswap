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
import { resolveV2V3PoolContractAddress } from '../../config/resolvePoolContractAddress.js'
import {
  DEFAULT_NATIVE_ADDRESS,
  getChainFromChainId,
  getChainId,
  getNativeAddress,
  getWrappedNativeAddressByChain,
} from '../../constants/chainAddresses.js'
import { safeToNumber } from '../../services/math-helpers/index.js'
import {
  deriveSqrtPriceX96FromToken0Price,
  deriveSqrtPriceX96FromToken1Price,
  isValidSqrtPriceX96,
} from '../../services/quoteService.calculations.js'
import type { PoolInfo, V2PairFromSubgraph } from '../../services/quoteService.types.js'
import { getGraphPoolCacheTTLMs } from '../../services/routeCacheTTL.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import type { Chain } from '../../types/chain.js'
import type { LocalPoolDataSource } from '../../types/dataSource.types.js'
import { getLogger } from '../../utils/logger.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { AddressValidator } from '../utils/validation.js'
import { loadPoolServiceConfig } from './config/poolServiceConfig.js'
import { getLocalPoolsForTokenPair } from './localDataService.js'
import { fetchPoolsFromSubgraph } from './poolService.subgraph.js'
import { buildQuotePoolInfo, buildQuoteV2PairOutput } from './quotePoolOutputBuilders.js'

function resolveLocalPoolContractAddress(
  chainId: number,
  localPool: LocalPool,
): string | undefined {
  if (localPool.address && /^0x[a-fA-F0-9]{40}$/.test(localPool.address.trim())) {
    return localPool.address.trim().toLowerCase()
  }
  if (localPool.id) {
    const fromId = resolveV2V3PoolContractAddress(chainId, localPool.id)
    if (fromId) {
      return fromId
    }
  }
  if ('poolId' in localPool && localPool.poolId) {
    const fromPoolId = resolveV2V3PoolContractAddress(chainId, String(localPool.poolId))
    if (fromPoolId) {
      return fromPoolId
    }
  }
  return undefined
}

/** 开启时在 fetchPoolsFromLocalData / transform / poolMatches 路径打日志，便于定位 quote 直连池未命中原因（仅调试用，与前端约定无关） */
const DEBUG_QUOTE_POOL =
  process.env.DEBUG_POOL_QUOTE === '1' || process.env.DEBUG_POOL_QUOTE === 'true'

function quoteDebugLog(message: string, data?: Record<string, unknown>): void {
  if (DEBUG_QUOTE_POOL) {
    getLogger().warn('poolService', 'quote-debug', message, data ?? {})
  }
}

type LocalPairPoolCacheEntry = {
  loadedAt: number
  data: { v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }
}

/** Pair-level cache for fetchPoolsFromLocalData (aligned with quoteService.multihop graphPoolCache TTL). */
const localPairPoolCache = new Map<string, LocalPairPoolCacheEntry>()

export function clearLocalPairPoolCache(): void {
  localPairPoolCache.clear()
}

function localPairPoolCacheKey(chainId: number, tokenIn: string, tokenOut: string): string {
  const a = tokenIn.toLowerCase()
  const b = tokenOut.toLowerCase()
  return a < b ? `${chainId}:${a}:${b}` : `${chainId}:${b}:${a}`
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
  reserve?: string | number // V2 specific field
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
  totalValueLockedUSD?: string | number | { value: number; currency: string } // 兼容 Amount 类型
  tvlUSD?: string | number | { value: number; currency: string } // 兼容 Amount 类型
  protocolVersion?: string
  version?: string
  protocol?: string
  // V2 specific fields
  reserve0?: string | number
  reserve1?: string | number
  reserveUSD?: string | number | { value: number; currency: string } // 兼容 Amount 类型
  totalSupply?: string | number
}

/**
 * ✅ 将 LocalPoolDataSource 转换为 LocalPool（处理 Amount 类型）
 */
function normalizeLocalPool(
  pool: LocalPoolDataSource,
  context?: Record<string, unknown>,
): LocalPool {
  const normalizeAmount = (
    amount: string | number | { value: string | number; currency?: string } | undefined,
  ): string | number | undefined => {
    if (!amount) {
      return undefined
    }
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
  poolToken1: string,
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
    poolToken0 === lowerTokenIn ||
    (isNativeIn && poolToken0 === wrapped) ||
    (lowerTokenIn === wrapped && isNativePool0)
  const tokenInMatches1 =
    poolToken1 === lowerTokenIn ||
    (isNativeIn && poolToken1 === wrapped) ||
    (lowerTokenIn === wrapped && isNativePool1)
  const tokenOutMatches0 =
    poolToken0 === lowerTokenOut ||
    (isNativeOut && poolToken0 === wrapped) ||
    (lowerTokenOut === wrapped && isNativePool0)
  const tokenOutMatches1 =
    poolToken1 === lowerTokenOut ||
    (isNativeOut && poolToken1 === wrapped) ||
    (lowerTokenOut === wrapped && isNativePool1)
  if (tokenInMatches0 && tokenOutMatches1) {
    return { match: true, isToken0First: true, token0Id: tokenIn, token1Id: tokenOut }
  }
  if (tokenInMatches1 && tokenOutMatches0) {
    return { match: true, isToken0First: false, token0Id: tokenOut, token1Id: tokenIn }
  }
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
function extractNumericValue(
  value: string | number | { value: string | number } | undefined,
): string {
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
    return extractNumericValue((value as { value: string | number }).value)
  }
  return '0'
}

/** 从池子 token 取地址（与 localDataService.getPoolTokenAddress 一致：优先 address，否则从 id "CHAIN:addr" 解析） */
function getPoolTokenAddressFromToken(token: LocalPoolToken | undefined): string | null {
  if (!token) {
    return null
  }
  const addr = token.address?.trim()
  if (addr) {
    return addr.toLowerCase()
  }
  const id = token.id?.trim()
  if (id && id.includes(':')) {
    const part = id.split(':')[1]?.trim()
    if (part) {
      return part.toLowerCase()
    }
  }
  if (id && /^0x[a-fA-F0-9]{40}$/.test(id)) {
    return id.toLowerCase()
  }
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
  chainIdOpt?: number,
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

    const { match } = poolMatchesRequest(chain, tokenIn, tokenOut, poolToken0, poolToken1)
    quoteDebugLog('transformLocalPoolToPoolInfo after poolMatchesRequest', {
      poolId: localPool.id,
      match,
    })
    if (!match) {
      quoteDebugLog('transformLocalPoolToPoolInfo: skip (no match)', { poolId: localPool.id })
      return null
    }

    // ✅ 必须与链上池合约一致：token0/token1 与 slot0.sqrtPriceX96 的 canonical 顺序相同（见 quoteService.multihop transform 注释）。
    //    若改为 token0=tokenIn、token1=tokenOut 却不重算 sqrt，refreshPoolsStateFromChain 写入的链上 sqrt 会与 metadata 错位，
    //    导致 isToken0In / zeroForOne 与 SwapMath 不一致（例如 ETH→USDC 出现天文数字输出）。
    const token0Data = localPool.token0
    const token1Data = localPool.token1
    if (!token0Data || !token1Data) {
      quoteDebugLog('transformLocalPoolToPoolInfo: skip (missing token0Data/token1Data)', {
        poolId: localPool.id,
      })
      return null
    }
    const poolToken0Addr = getPoolTokenAddressFromToken(token0Data)
    const poolToken1Addr = getPoolTokenAddressFromToken(token1Data)
    if (!poolToken0Addr || !poolToken1Addr) {
      quoteDebugLog('transformLocalPoolToPoolInfo: skip (missing pool token addresses)', {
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

    const rawP0 = extractNumericValue(localPool.token0Price)
    const rawP1 = extractNumericValue(localPool.token1Price)

    const resolvedSqrtPrice = ((): string => {
      try {
        const fromPool = extractNumericValue(localPool.sqrtPrice as string | number | undefined)
        if (isValidSqrtPriceX96(fromPool)) {
          return fromPool
        }
        const fromToken0 = deriveSqrtPriceX96FromToken0Price(rawP0)
        if (isValidSqrtPriceX96(fromToken0)) {
          return fromToken0
        }
        return deriveSqrtPriceX96FromToken1Price(rawP1)
      } catch (sqrtError) {
        getLogger().debug(
          'poolService',
          'transformLocalPoolToPoolInfo',
          'sqrtPrice derivation failed',
          {
            poolId: localPool.id,
            error: sqrtError instanceof Error ? sqrtError.message : String(sqrtError),
          },
        )
        return '0'
      }
    })()

    const p0USD =
      Number(extractNumericValue(token0Data.priceUSD as string | number | undefined)) || 0
    const p1USD =
      Number(extractNumericValue(token1Data.priceUSD as string | number | undefined)) || 0
    let outToken0Price = rawP0
    let outToken1Price = rawP1
    if (
      (!outToken0Price || outToken0Price === '0' || parseFloat(outToken0Price) <= 0) &&
      p0USD > 0 &&
      p1USD > 0
    ) {
      const ratio = p0USD / p1USD
      outToken0Price = String(ratio)
      outToken1Price = ratio > 0 ? String(1 / ratio) : '0'
    }

    let finalSqrtPrice = resolvedSqrtPrice
    if (!isValidSqrtPriceX96(finalSqrtPrice) && outToken0Price && parseFloat(outToken0Price) > 0) {
      try {
        const fromDerived = deriveSqrtPriceX96FromToken0Price(outToken0Price)
        if (isValidSqrtPriceX96(fromDerived)) {
          finalSqrtPrice = fromDerived
        }
      } catch {
        // keep finalSqrtPrice as resolvedSqrtPrice
      }
    }

    const poolAddress = resolveLocalPoolContractAddress(chainId, localPool)
    quoteDebugLog('transformLocalPoolToPoolInfo: returning PoolInfo', {
      poolId: localPool.id,
      poolToken0Addr,
      poolToken1Addr,
    })
    return buildQuotePoolInfo({
      id: localPool.id || `${poolToken0Addr}-${poolToken1Addr}`,
      chainId,
      poolAddress,
      token0: {
        id: poolToken0Addr,
        decimals: safeToNumber(
          extractNumericValue(token0Data.decimals as string | number | undefined),
          18,
        ),
        priceUSD: String(p0USD || '0'),
        symbol: token0Data.symbol,
        name: token0Data.name,
      },
      token1: {
        id: poolToken1Addr,
        decimals: safeToNumber(
          extractNumericValue(token1Data.decimals as string | number | undefined),
          18,
        ),
        priceUSD: String(p1USD || '0'),
        symbol: token1Data.symbol,
        name: token1Data.name,
      },
      feeTier: localPool.feeTier || localPool.fee || '3000',
      liquidity: String(
        extractNumericValue(localPool.liquidity as string | number | undefined) ||
          extractNumericValue((localPool as { totalLiquidity?: string | number }).totalLiquidity) ||
          extractNumericValue(localPool.totalValueLockedUSD as string | number | undefined) ||
          '0',
      ),
      sqrtPrice: finalSqrtPrice,
      tick: String(extractNumericValue(localPool.tick as string | number | undefined) || '0'),
      token0Price: outToken0Price,
      token1Price: outToken1Price,
      totalValueLockedUSD: String(
        extractNumericValue(localPool.totalValueLockedUSD as string | number | undefined) ||
          extractNumericValue(localPool.tvlUSD as string | number | undefined) ||
          '0',
      ),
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
    getLogger().warn(
      'poolService',
      'transformLocalPoolToPoolInfo',
      'Error transforming local pool',
      {
        poolId: localPool.id,
        tokenIn,
        tokenOut,
        poolToken0: getPoolTokenAddressFromToken(localPool.token0),
        poolToken1: getPoolTokenAddressFromToken(localPool.token1),
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
    )
    return null
  }
}

/**
 * 将可能为小数形式的储备量转为 wei 字符串（BigNumber 只接受整数）
 */
function reserveToWeiString(value: string, decimals: number): string {
  const s = value.trim()
  if (!s || s === '0') {
    return '0'
  }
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
function transformLocalPoolToV2Pair(
  localPool: LocalPool,
  tokenIn: string,
  tokenOut: string,
  chain: Chain,
): V2PairFromSubgraph | null {
  try {
    const poolToken0 = localPool.token0?.address?.toLowerCase()
    const poolToken1 = localPool.token1?.address?.toLowerCase()
    if (!poolToken0 || !poolToken1) {
      return null
    }

    const { match, isToken0First, token0Id, token1Id } = poolMatchesRequest(
      chain,
      tokenIn,
      tokenOut,
      poolToken0,
      poolToken1,
    )
    if (!match) {
      return null
    }

    const protocolVersion = localPool.protocolVersion || localPool.version || localPool.protocol
    if (protocolVersion && protocolVersion.toUpperCase() !== 'V2') {
      return null
    }
    if (!localPool.token0 || !localPool.token1) {
      return null
    }

    const token0 = isToken0First ? localPool.token0 : localPool.token1
    const token1 = isToken0First ? localPool.token1 : localPool.token0

    const dec0 = safeToNumber(token0.decimals, 18)
    const dec1 = safeToNumber(token1.decimals, 18)
    const rawReserve0 = String(localPool.reserve0 || localPool.token0?.reserve || '0')
    const rawReserve1 = String(localPool.reserve1 || localPool.token1?.reserve || '0')

    const chainId = getChainId(chain)
    const [id0, id1] = AddressValidator.tokenSortsBefore(chainId, token0Id, chainId, token1Id)
      ? [token0Id, token1Id]
      : [token1Id, token0Id]
    const pairContractAddress = resolveLocalPoolContractAddress(chainId, localPool)
    const pairId =
      pairContractAddress != null
        ? `${chainId}:${pairContractAddress}`
        : localPool.id || `${id0}-${id1}`
    return buildQuoteV2PairOutput({
      id: pairId,
      chainId,
      reserve0: reserveToWeiString(rawReserve0, dec0),
      reserve1: reserveToWeiString(rawReserve1, dec1),
      reserveUSD: String(
        localPool.reserveUSD || localPool.totalValueLockedUSD || localPool.tvlUSD || '0',
      ),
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
    getLogger().debug(
      'poolService',
      'transformLocalPoolToV2Pair',
      'Error transforming local pool to V2 pair',
      {
        error: error instanceof Error ? error.message : String(error),
      },
    )
    return null
  }
}

/**
 * Fetch pools from local data source (priority 1)
 */
async function fetchPoolsFromLocalData(
  chainId: number,
  tokenIn: string,
  tokenOut: string,
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  const pairCacheKey = localPairPoolCacheKey(chainId, tokenIn, tokenOut)
  const now = getCurrentTimestamp()
  const cachedPair = localPairPoolCache.get(pairCacheKey)
  if (cachedPair && now - cachedPair.loadedAt < getGraphPoolCacheTTLMs()) {
    quoteDebugLog('fetchPoolsFromLocalData cache HIT', { chainId, tokenIn, tokenOut, pairCacheKey })
    return cachedPair.data
  }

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
      getLogger().debug('poolService', 'fetchPoolsFromLocalData', 'Unsupported chainId', {
        chainId,
      })
      const empty = { v3Pools: [], v2Pools: [] }
      localPairPoolCache.set(pairCacheKey, { loadedAt: now, data: empty })
      return empty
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
      getLogger().debug('poolService', 'fetchPoolsFromLocalData', 'No pools for token pair', {
        chainId,
        tokenIn,
        tokenOut,
        hint: 'Local getLocalPoolsForTokenPair returned empty; multihop may use getLocalPoolsByChainId for this chain',
      })
      const empty = { v3Pools: [], v2Pools: [] }
      localPairPoolCache.set(pairCacheKey, { loadedAt: now, data: empty })
      return empty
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
      } else if (protocolVersion && protocolVersion.toUpperCase() === 'V3') {
        const poolInfo = transformLocalPoolToPoolInfo(localPool, tokenIn, tokenOut, chain, chainId)
        if (poolInfo) {
          v3Pools.push(poolInfo)
        }
      }
      // V4 pools: handled by v4PoolService — no 42-char pool contract for refreshV3PoolStateFromChain.
    }

    quoteDebugLog('fetchPoolsFromLocalData after loop', {
      chainId,
      tokenIn,
      tokenOut,
      v3PoolsLength: v3Pools.length,
      v2PoolsLength: v2Pools.length,
    })

    getLogger().debug(
      'poolService',
      'fetchPoolsFromLocalData',
      'Fetched pools from local data source',
      {
        chainId,
        chain,
        tokenIn,
        tokenOut,
        v3PoolsCount: v3Pools.length,
        v2PoolsCount: v2Pools.length,
      },
    )

    const result = { v3Pools, v2Pools }
    localPairPoolCache.set(pairCacheKey, { loadedAt: now, data: result })
    return result
  } catch (error) {
    getLogger().debug(
      'poolService',
      'fetchPoolsFromLocalData',
      'Error fetching pools from local data source',
      {
        error: error instanceof Error ? error.message : String(error),
        chainId,
        tokenIn,
        tokenOut,
      },
    )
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
  tokenOut: string,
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
  tokenOut: string,
): Promise<{ v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] }> {
  const config = loadPoolServiceConfig()
  const lowerTokenIn = tokenIn.toLowerCase()
  const lowerTokenOut = tokenOut.toLowerCase()

  // 优先级 1: 从本地数据源获取（最快，最可靠）
  if (config.useLocalDataFirst) {
    if (config.enableDetailedLogging) {
      getLogger().debug(
        'poolService',
        'getPoolsFromSubgraph',
        'Trying local data source first (priority 1)',
        {
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
        },
      )
    }

    try {
      const localPools = await fetchPoolsFromLocalData(chainId, tokenIn, tokenOut)

      if (localPools.v3Pools.length > 0 || localPools.v2Pools.length > 0) {
        if (config.enableDetailedLogging) {
          getLogger().info(
            'poolService',
            'getPoolsFromSubgraph',
            'Found pools in local data source (priority 1)',
            {
              chainId,
              tokenIn: lowerTokenIn,
              tokenOut: lowerTokenOut,
              v3PoolsCount: localPools.v3Pools.length,
              v2PoolsCount: localPools.v2Pools.length,
              source: 'local',
            },
          )
        }
        return localPools
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        getLogger().debug(
          'poolService',
          'getPoolsFromSubgraph',
          'Local data source failed or returned no pools, trying subgraph (priority 2)',
          {
            error: error instanceof Error ? error.message : String(error),
            chainId,
            tokenIn: lowerTokenIn,
            tokenOut: lowerTokenOut,
          },
        )
      }
    }
  }

  // 优先级 2: 如果本地数据源返回空结果，尝试从子图获取（回退）
  if (!config.fallbackToSubgraph) {
    return { v3Pools: [], v2Pools: [] }
  }

  if (config.enableDetailedLogging) {
    getLogger().debug(
      'poolService',
      'getPoolsFromSubgraph',
      'Local data source returned no pools, trying subgraph as fallback (priority 2)',
      {
        chainId,
        tokenIn: lowerTokenIn,
        tokenOut: lowerTokenOut,
      },
    )
  }

  try {
    return await fetchPoolsFromSubgraph(chainId, lowerTokenIn, lowerTokenOut)
  } catch (error) {
    const isNetworkErr = isNetworkError(error)
    if (isNetworkErr) {
      getLogger().error(
        'poolService',
        'getPoolsFromSubgraph',
        'Failed to fetch pools from subgraph (network error)',
        {
          error: error instanceof Error ? error.message : String(error),
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
          errorType: 'network',
        },
      )
    } else {
      getLogger().error(
        'poolService',
        'getPoolsFromSubgraph',
        'Failed to fetch pools from subgraph (query error)',
        {
          error: error instanceof Error ? error.message : String(error),
          chainId,
          tokenIn: lowerTokenIn,
          tokenOut: lowerTokenOut,
          errorType: 'query',
        },
      )
    }
    return { v3Pools: [], v2Pools: [] }
  }
}

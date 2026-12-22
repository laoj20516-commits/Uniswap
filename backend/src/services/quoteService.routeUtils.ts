
/**
 * Quote Service Route Utilities
 *
 * Route building and formatting utilities for quote service
 * Handles route construction and string generation
 *
 * ✅ 原生/0x0000：请求里 tokenIn/tokenOut 可能为 NATIVE_ADDRESS_FOR_TRADING_API；缓存键仍用请求地址（小写）。
 *    池匹配与 classic `route` 里每跳的 `tokenIn`/`tokenOut.address` 必须使用链上真实地址（与池子 token0/token1 一致），
 *    由调用方传入 `tokenInForRoute` / `tokenOutForRoute`（通常即 `resolveCurrencyForPoolLookup` 的 tokenInForPools/tokenOutForPools）。
 */

import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits, parseUnits } from '@ethersproject/units'
import { TickMath } from '@laotl5342/v3-sdk'
import { formatTokenInRouteDecimals } from '@uniswap/trading-api-route-types'
import { getLogger } from '../utils/logger.js'
import { safeToNumber, formatToString } from './math-helpers/index.js'
import { getErrorMessage } from './error-helpers.js'
import { hasCached } from '../graphql/utils/graphQLcache.js'
import { getRouteCached, setRouteCached, getRouteTTLMsLive } from './routeCacheTTL.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import {
  DEFAULT_NATIVE_ADDRESS,
  getChainFromChainId,
  getNativeAndWrappedAddressesForPoolMatching,
} from '../constants/chainAddresses.js'
import { isNativeAssetSymbol, nativeAssetSymbolToAddress } from '../graphql/utils/validation.js'
import { loadQuoteServiceConfig } from './config/quoteServiceConfig.js'
import { getSlowRouteBuildingWarnThresholdMs } from './config/quoteDataSourceConfig.js'
import { sanitizeRouteTokenDecimals } from './quoteService.sanitizeRouteTokenDecimals.js'
import { tokenInRouteFotFieldsFromLocal } from './quoteService.fotFees.js'
import type {
  ClassicPoolInRoute,
  PoolInfo,
  V2PairFromSubgraph,
  V3PoolInRoute,
  V2PoolInRoute,
  V4PoolInRoute,
} from './quoteService.types.js'

/**
 * 子图/链上池的 token.id 可能是 WETH 合约地址，而路由侧已规范为 wrapped；或相反。
 * 与 poolService.poolMatchesRequest 语义对齐，避免直连选池时 isToken0In 误判与「Token order mismatch」误报。
 */
function routeTokenMatchesPoolTokenId(chainId: number, routeAddr: string, poolTokenId: string): boolean {
  const r = routeAddr.trim().toLowerCase()
  const p = poolTokenId.trim().toLowerCase()
  if (!r || !p) {return false}
  if (r === p) {return true}
  const { nativeAddress, wrappedAddress } = getNativeAndWrappedAddressesForPoolMatching(chainId)
  const defNat = DEFAULT_NATIVE_ADDRESS.toLowerCase()
  const rIsNativeish = r === nativeAddress || r === defNat
  const pIsNativeish = p === nativeAddress || p === defNat
  const rIsWrapped = r === wrappedAddress
  const pIsWrapped = p === wrappedAddress
  if ((rIsWrapped && pIsNativeish) || (pIsWrapped && rIsNativeish)) {
    return true
  }
  // mapPoolIdsToRequestCurrencies 会把池内 WETH id 改回请求的「原生符号」（如 ETH）；路由侧仍用 wrapped 地址参与匹配
  const chain = getChainFromChainId(chainId)
  if (chain) {
    if (rIsWrapped && isNativeAssetSymbol(p) && nativeAssetSymbolToAddress(chain, p)) {return true}
    if (pIsWrapped && isNativeAssetSymbol(r) && nativeAssetSymbolToAddress(chain, r)) {return true}
  }
  return false
}

function v3PoolSpansRoutePair(chainId: number, pool: PoolInfo, routeIn: string, routeOut: string): boolean {
  const m = (route: string, tid: string) => routeTokenMatchesPoolTokenId(chainId, route, tid)
  return (
    (m(routeIn, pool.token0.id) && m(routeOut, pool.token1.id)) ||
    (m(routeIn, pool.token1.id) && m(routeOut, pool.token0.id))
  )
}

function v2PairSpansRoutePair(chainId: number, pair: V2PairFromSubgraph, routeIn: string, routeOut: string): boolean {
  const m = (route: string, tid: string) => routeTokenMatchesPoolTokenId(chainId, route, tid)
  return (
    (m(routeIn, pair.token0.id) && m(routeOut, pair.token1.id)) ||
    (m(routeIn, pair.token1.id) && m(routeOut, pair.token0.id))
  )
}
import {
  calculateSingleHopQuote,
  calculateV2Output,
  isPositive,
  isValidSqrtPriceX96,
  stringToJSBIForTickMath,
  toBigIntSafeString,
} from './quoteService.calculations.js'
import { findMultiHopRoute } from './quoteService.multihop.js'
import { getCurrentTimestamp } from './time-helpers/index.js'

/** findMultiHopRoute result — classic paths may include v4-pool hops (V4/MIXED). */
type MultiHopRouteResult = Awaited<ReturnType<typeof findMultiHopRoute>>

// ============================================================================
// 路由构建辅助函数
// ============================================================================

/**
 * 构建 V3PoolInRoute
 * 提取公共的路由构建逻辑，提高代码可读性和可维护性
 */
function buildV3PoolInRoute(
  tokenIn: string,
  tokenInChainId: number,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOut: string,
  tokenOutChainId: number,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  pool: PoolInfo,
  isToken0In: boolean,
  amountIn?: string,
  amountOut?: string
): V3PoolInRoute {
  // Use integer sqrtRatioX96 so frontend BigInt doesn't fail; derive tick from it so v3-sdk PRICE_BOUNDS holds
  const sqrtRatioX96Out = toBigIntSafeString(pool.sqrtPrice)
  let tickCurrent: string
  try {
    const sqrtRatioX96JSBI = stringToJSBIForTickMath(sqrtRatioX96Out)
    tickCurrent = String(TickMath.getTickAtSqrtRatio(sqrtRatioX96JSBI))
  } catch {
    tickCurrent = pool.tick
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
    liquidity: toBigIntSafeString(pool.liquidity),
    tickCurrent,
    fee: pool.feeTier,
    amountIn,
    amountOut,
    zeroForOne: isToken0In,
  }
}

/**
 * 构建 V2PoolInRoute
 * 提取公共的路由构建逻辑，提高代码可读性和可维护性
 */
function buildV2PoolInRoute(
  tokenIn: string,
  tokenInChainId: number,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOut: string,
  tokenOutChainId: number,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  pair: V2PairFromSubgraph,
  amountIn?: string,
  amountOut?: string
): V2PoolInRoute {
  const tokenInFot = tokenInRouteFotFieldsFromLocal(tokenInChainId, tokenIn)
  const tokenOutFot = tokenInRouteFotFieldsFromLocal(tokenOutChainId, tokenOut)
  const reserve0Fot = tokenInRouteFotFieldsFromLocal(tokenInChainId, pair.token0.id)
  const reserve1Fot = tokenInRouteFotFieldsFromLocal(tokenOutChainId, pair.token1.id)
  return {
    type: 'v2-pool',
    tokenIn: {
      address: tokenIn,
      chainId: tokenInChainId,
      symbol: tokenInSymbol,
      decimals: formatTokenInRouteDecimals(tokenInDecimals),
      ...tokenInFot,
    },
    tokenOut: {
      address: tokenOut,
      chainId: tokenOutChainId,
      symbol: tokenOutSymbol,
      decimals: formatTokenInRouteDecimals(tokenOutDecimals),
      ...tokenOutFot,
    },
    reserve0: {
      token: {
        address: pair.token0.id,
        chainId: tokenInChainId,
        symbol: pair.token0.symbol,
        decimals: formatTokenInRouteDecimals(safeToNumber(pair.token0.decimals, 18)),
        ...reserve0Fot,
      },
      quotient: pair.reserve0,
    },
    reserve1: {
      token: {
        address: pair.token1.id,
        chainId: tokenOutChainId,
        symbol: pair.token1.symbol,
        decimals: formatTokenInRouteDecimals(safeToNumber(pair.token1.decimals, 18)),
        ...reserve1Fot,
      },
      quotient: pair.reserve1,
    },
    amountIn,
    amountOut,
  }
}

/**
 * 修正 route 中 token decimals 为 0 或稳定币 decimals 错误的异常（根因：路由缓存键不含 decimals 或 getTokenInfo 返回错误值，会导致前端显示「1 ETH = 306591000 USDC」）。
 * 实现见 {@link sanitizeRouteTokenDecimals}（官方 wire：`TokenInRoute.decimals` 为 string）。
 */
export { sanitizeRouteTokenDecimals }

// ============================================================================
// 主要函数
// ============================================================================

/**
 * 构建路由并计算报价
 * 如果没有直接路径，会自动尝试多跳路由
 * ✅ 性能优化：支持缓存、超时和跳数限制
 * Performance optimization: Supports caching, timeout, and hop limits
 */
export async function buildRouteAndQuote(
  pools: { v3Pools: PoolInfo[]; v2Pools: V2PairFromSubgraph[] },
  tokenIn: string,
  tokenInChainId: number,
  tokenInDecimals: number,
  tokenInSymbol: string,
  tokenOut: string,
  tokenOutChainId: number,
  tokenOutDecimals: number,
  tokenOutSymbol: string,
  amount: string,
  isExactInput: boolean,
  /** 为 true 时跳过路由缓存读写，保证报价使用当前刷新的链上池状态（真实价格） */
  useLivePoolState?: boolean,
  /**
   * 与链上池一致的 hop 地址（原生请求时应为 wrapped native）。缺省则等于 `tokenIn` / `tokenOut`。
   */
  tokenInForRoute?: string,
  tokenOutForRoute?: string,
): Promise<{ route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>; quote: string; quoteDecimals: string }> {
  const config = loadQuoteServiceConfig()
  const startTime = getCurrentTimestamp()
  const skipRouteCache = useLivePoolState === true
  const routeAddrIn = (tokenInForRoute ?? tokenIn).trim()
  const routeAddrOut = (tokenOutForRoute ?? tokenOut).trim()

  // 输入验证
  if (!amount || amount.trim() === '') {
    getLogger().error('quoteService.routeUtils', 'buildRouteAndQuote', 'Amount is empty or invalid', { amount })
    throw new Error('Amount is required and cannot be empty')
  }

  // ✅ 先解析 amount 为 wei，再用于缓存键与路由计算，保证 key 与 value 一致（避免 "1" 人类格式与 wei 产生不同 amountRange）
  // ✅ validateTrade 要求：EXACT_INPUT 时 amount 为 tokenIn 的 raw；EXACT_OUTPUT 时 amount 为 tokenOut 的 raw。
  //    parseUnits 回退必须使用对应的 decimals，否则会导致前端 exactAmount.equalTo() 校验失败。
  const amountDecimals = isExactInput ? tokenInDecimals : tokenOutDecimals
  let amountBN: BigNumber
  try {
    amountBN = BigNumber.from(amount)
    if (!isPositive(amountBN)) {
      amountBN = parseUnits(amount, amountDecimals)
      if (!isPositive(amountBN)) {throw new Error('Amount must be greater than 0')}
    }
  } catch (error) {
    const errorMessage = getErrorMessage(error)
    if (!errorMessage.includes('Amount must be greater than 0')) {
      getLogger().warn('quoteService.routeUtils', 'buildRouteAndQuote', 'Amount might be human-readable, attempting parseUnits', {
        amount,
        amountDecimals,
        isExactInput,
        error: errorMessage,
      })
    }
    try {
      amountBN = parseUnits(amount, amountDecimals)
      if (!isPositive(amountBN)) {throw new Error('Amount must be greater than 0')}
    } catch (parseError) {
      getLogger().error('quoteService.routeUtils', 'buildRouteAndQuote', 'Failed to parse amount', {
        amount,
        error: getErrorMessage(parseError),
      })
      throw new Error(`Invalid amount format: ${amount}`)
    }
  }

  // 缓存键必须包含实际金额：quote 与 amount 强相关，用 amountRange 会导致同 range 内不同金额错误命中
  // 使用 amountBN.toString() 保证与 route 中的 amountIn/amountOut 完全一致，满足 validateTrade 校验
  const amountKey = amountBN.toString()

  // ---------------------------------------------------------------------------
  // 路由缓存策略（与前端 Trading API 一致）
  // ---------------------------------------------------------------------------
  // Key 含 resolved decimals：不含时会命中曾用错误 18-dec 构建的 ASTER 等路由并返回天文 quote raw。
  const routeCacheBaseKey = CacheKeys.generic('route', {
    tokenIn: (tokenIn ?? '').toLowerCase(),
    tokenInChainId,
    tokenOut: (tokenOut ?? '').toLowerCase(),
    tokenOutChainId,
    isExactInput,
    amount: amountKey,
    tokenInDecimals,
    tokenOutDecimals,
  })
  const routeCacheKey = skipRouteCache ? `${routeCacheBaseKey}:live` : routeCacheBaseKey

  // 先查缓存，命中则直接返回
  if (config.enableRouteCache) {
    if (hasCached(routeCacheKey)) {
      const cached = getRouteCached<MultiHopRouteResult>(routeCacheKey)
      if (cached) {
        getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'Route cache HIT', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          routeCacheKey,
        })
        return { ...cached, route: sanitizeRouteTokenDecimals(cached.route) }
      }
    }
  }

  // 验证池子数据
  // 如果没有直接池子，尝试多跳路由
  if (pools.v3Pools.length === 0 && pools.v2Pools.length === 0) {
    // ✅ 超时仅在需要 Promise.race 时创建；勿在函数开头创建，否则「有直连池」路径下定时器仍会 reject 且无人 await → unhandledRejection
    let timeoutId: NodeJS.Timeout | null = null
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error(`Route building timeout after ${config.routeTimeout}ms`))
      }, config.routeTimeout)
    })

    getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'No direct pools found, attempting multi-hop routing', {
      tokenIn,
      tokenOut,
      tokenInChainId,
    })

    // ✅ 性能优化：尝试多跳路由（带超时和跳数限制）
    // Performance optimization: Try multi-hop routing (with timeout and hop limit)
    // Classic multi-hop may return V2/V3/V4 hops (same union as ClassicQuoteData.route / OpenAPI).
    const multiHopRoutePromise1: Promise<MultiHopRouteResult> = findMultiHopRoute(
      tokenInChainId,
      routeAddrIn,
      tokenInDecimals,
      tokenInSymbol,
      routeAddrOut,
      tokenOutDecimals,
      tokenOutSymbol,
      amountBN.toString(),
      isExactInput,
      config.maxHops,
      pools
    )

    try {
      // 避免超时后 findMultiHopRoute 稍后 reject 导致 unhandledRejection
      void multiHopRoutePromise1.catch(() => {})

      // ✅ 使用 Promise.race 但确保超时错误被正确处理
      // Use Promise.race but ensure timeout errors are properly handled
      const multiHopResult = await Promise.race([
        multiHopRoutePromise1.catch((error) => {
          // 如果 findMultiHopRoute 失败，记录但不抛出（让超时处理）
          getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'Multi-hop route failed', {
            error: error instanceof Error ? error.message : String(error),
          })
          throw error
        }),
        timeoutPromise,
      ])

      // ✅ 清理定时器（如果路由成功完成）
      // Clean up timer (if route completed successfully)
      if (timeoutId) {
        clearTimeout(timeoutId)
        timeoutId = null
      }

      if (multiHopResult.route.length > 0 && multiHopResult.quote !== '0') {
        getLogger().info('quoteService.routeUtils', 'buildRouteAndQuote', 'Multi-hop route found', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          hops: multiHopResult.route[0]?.length || 0,
          quote: multiHopResult.quote,
        })
        const sanitized = { ...multiHopResult, route: sanitizeRouteTokenDecimals(multiHopResult.route) }
        if (config.enableRouteCache) {
          setRouteCached(routeCacheKey, sanitized, skipRouteCache ? getRouteTTLMsLive() : undefined)
        }
        return sanitized
      } else {
        getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'Multi-hop route not found or quote is zero', {
          tokenIn,
          tokenOut,
          tokenInChainId,
        })
      }
    } catch (error) {
      // ✅ 清理定时器（如果发生错误）
      // Clean up timer (if error occurred)
      if (timeoutId) {
        clearTimeout(timeoutId)
        timeoutId = null
      }

      // ✅ 检查是否是超时错误
      // Check if it's a timeout error
      const errorMessage = getErrorMessage(error)
      if (errorMessage.includes('timeout')) {
        getLogger().warn('quoteService.routeUtils', 'buildRouteAndQuote', 'Multi-hop route building timeout', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          timeout: config.routeTimeout,
        })
      } else {
        getLogger().warn('quoteService.routeUtils', 'buildRouteAndQuote', 'Failed to find multi-hop route', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          error: errorMessage,
        })
      }

      // ✅ 确保 findMultiHopRoute 的后续 rejection 不会导致未处理的 rejection
      // Ensure subsequent rejections from findMultiHopRoute don't cause unhandled rejections
      void multiHopRoutePromise1.catch(() => {
        // 静默处理，因为我们已经处理了错误
        // Silently handle, as we've already handled the error
      })
    }

    // 如果多跳路由也失败，返回空路径
    return {
      route: [],
      quote: '0',
      quoteDecimals: tokenOutDecimals.toString(),
    }
  }

  let totalQuote = BigNumber.from(0)
  const routes: Array<ClassicPoolInRoute[]> = []

  // V2 仅使用 reserve 有效的池子，避免 calculateV2Output 报 "Reserves are zero or negative"
  const v2PoolsWithReserves = pools.v2Pools.filter((p) => {
    const r0 = BigNumber.from(p.reserve0 || '0')
    const r1 = BigNumber.from(p.reserve1 || '0')
    return isPositive(r0) && isPositive(r1)
  })

  // 优先使用 V3 池子（流动性更高）；仅使用 sqrtPrice 有效的池子，否则无法计算报价
  const v3PoolsWithValidPrice = pools.v3Pools.filter((p) => isValidSqrtPriceX96(p.sqrtPrice))
  // 子图/本地 JSON 均为链上 canonical token0/token1；按路由 in/out 过滤池子，并用 routeAddr* 与 pool.token0/1 比较得 isToken0In（native↔wrapped 等价）。
  const v3PoolsForDirectRoute = v3PoolsWithValidPrice.filter((p) =>
    v3PoolSpansRoutePair(tokenInChainId, p, routeAddrIn, routeAddrOut),
  )
  if (v3PoolsForDirectRoute.length > 0) {
    // 与 multihop BFS 一致：calculateSingleHopQuote 处理 reverse swap 的 sqrtPrice 反转与 native↔wrapped 匹配；按 TVL 顺序尝试各池直至正报价。
    for (const candidatePool of v3PoolsForDirectRoute) {
      const isToken0In = routeTokenMatchesPoolTokenId(tokenInChainId, routeAddrIn, candidatePool.token0.id)
      const quote = calculateSingleHopQuote(
        candidatePool,
        true,
        routeAddrIn,
        tokenInDecimals,
        routeAddrOut,
        tokenOutDecimals,
        amountBN,
        isExactInput,
        tokenInChainId
      )
      if (!isPositive(quote)) {
        continue
      }

      let poolRoute: V3PoolInRoute
      if (isExactInput) {
        poolRoute = buildV3PoolInRoute(
          routeAddrIn,
          tokenInChainId,
          tokenInDecimals,
          tokenInSymbol,
          routeAddrOut,
          tokenOutChainId,
          tokenOutDecimals,
          tokenOutSymbol,
          candidatePool,
          isToken0In,
          amountBN.toString(),
          quote.toString()
        )
        totalQuote = quote
        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'V3 EXACT_INPUT calculation', {
            amountInWei: amountBN.toString(),
            amountInFormatted: formatUnits(amountBN, tokenInDecimals),
            quoteInWei: quote.toString(),
            quoteFormatted: formatUnits(quote, tokenOutDecimals),
            tokenInSymbol,
            tokenOutSymbol,
            isToken0In,
            poolId: candidatePool.id,
          })
        }
      } else {
        poolRoute = buildV3PoolInRoute(
          routeAddrIn,
          tokenInChainId,
          tokenInDecimals,
          tokenInSymbol,
          routeAddrOut,
          tokenOutChainId,
          tokenOutDecimals,
          tokenOutSymbol,
          candidatePool,
          isToken0In,
          quote.toString(),
          amountBN.toString()
        )
        totalQuote = quote
        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'V3 EXACT_OUTPUT calculation', {
            amountOutWei: amountBN.toString(),
            amountOutFormatted: formatUnits(amountBN, tokenOutDecimals),
            inputInWei: quote.toString(),
            inputFormatted: formatUnits(quote, tokenInDecimals),
            tokenInSymbol,
            tokenOutSymbol,
            isToken0In,
            poolId: candidatePool.id,
          })
        }
      }

      routes.push([poolRoute])
      break
    }
  } else if (v2PoolsWithReserves.length > 0) {
    // 使用 V2 池子（仅 reserve 有效的池子，避免零储备导致报价为 0 或告警）
    const v2PoolsForDirectRoute = v2PoolsWithReserves.filter((p) =>
      v2PairSpansRoutePair(tokenInChainId, p, routeAddrIn, routeAddrOut),
    )
    if (v2PoolsForDirectRoute.length === 0) {
      // 与 V3 一致：有储备但与路由 in/out 不一致的脏数据跳过，交给多跳
    } else {
    const bestPair = v2PoolsForDirectRoute[0]
    const isToken0In = routeTokenMatchesPoolTokenId(tokenInChainId, routeAddrIn, bestPair.token0.id)

    const reserveIn = isToken0In ? BigNumber.from(bestPair.reserve0) : BigNumber.from(bestPair.reserve1)
    const reserveOut = isToken0In ? BigNumber.from(bestPair.reserve1) : BigNumber.from(bestPair.reserve0)

    // 使用辅助函数构建 V2PoolInRoute
    let poolRoute: V2PoolInRoute

    if (isExactInput) {
      const quote = calculateV2Output(amountBN, reserveIn, reserveOut, true, {
        chainId: tokenInChainId,
        tokenInAddress: routeAddrIn,
        tokenInDecimals,
        tokenOutAddress: routeAddrOut,
        tokenOutDecimals,
      })
      // 使用辅助函数构建路由，确保金额格式正确（原始格式，wei）
      poolRoute = buildV2PoolInRoute(
        routeAddrIn,
        tokenInChainId,
        tokenInDecimals,
        tokenInSymbol,
        routeAddrOut,
        tokenOutChainId,
        tokenOutDecimals,
        tokenOutSymbol,
        bestPair,
        amountBN.toString(),
        quote.toString()
      )
      totalQuote = quote

      // 使用 formatUnits 格式化用于调试日志
      if (process.env.NODE_ENV === 'development') {
        getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'V2 EXACT_INPUT calculation', {
          amountInWei: amountBN.toString(),
          amountInFormatted: formatUnits(amountBN, tokenInDecimals),
          quoteInWei: quote.toString(),
          quoteFormatted: formatUnits(quote, tokenOutDecimals),
          tokenInSymbol,
          tokenOutSymbol,
        })
      }
    } else {
      const input = calculateV2Output(amountBN, reserveIn, reserveOut, false, {
        chainId: tokenInChainId,
        tokenInAddress: routeAddrIn,
        tokenInDecimals,
        tokenOutAddress: routeAddrOut,
        tokenOutDecimals,
      })
      // 使用辅助函数构建路由，确保金额格式正确（原始格式，wei）
      poolRoute = buildV2PoolInRoute(
        routeAddrIn,
        tokenInChainId,
        tokenInDecimals,
        tokenInSymbol,
        routeAddrOut,
        tokenOutChainId,
        tokenOutDecimals,
        tokenOutSymbol,
        bestPair,
        input.toString(),
        amountBN.toString()
      )
      totalQuote = input

      // 使用 formatUnits 格式化用于调试日志
      if (process.env.NODE_ENV === 'development') {
        getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'V2 EXACT_OUTPUT calculation', {
          amountOutWei: amountBN.toString(),
          amountOutFormatted: formatUnits(amountBN, tokenOutDecimals),
          inputInWei: input.toString(),
          inputFormatted: formatUnits(input, tokenInDecimals),
          tokenInSymbol,
          tokenOutSymbol,
        })
      }
    }

    routes.push([poolRoute])
    }
  }

  // 如果直接路径的报价为0，尝试多跳路由 - 使用统一的 isPositive 函数
  if (!isPositive(totalQuote)) {
    getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'Direct route quote is zero, attempting multi-hop routing', {
      tokenIn,
      tokenOut,
      tokenInChainId,
      poolsV3Raw: pools.v3Pools.length,
      poolsV2Raw: pools.v2Pools.length,
      poolsV3Valid: v3PoolsWithValidPrice.length,
      poolsV3MatchingRoute: v3PoolsForDirectRoute.length,
      poolsV2WithReserves: v2PoolsWithReserves.length,
      directRouteLength: routes.length,
      hint: v3PoolsWithValidPrice.length === 0 && v2PoolsWithReserves.length === 0
        ? 'No pool passed V3 sqrtPrice or V2 reserves filter; check unifiedDataSource for this pair.'
        : 'Quote calculation returned 0 (e.g. V3 liquidity/sqrtPrice or amount).',
    })

    // Classic multi-hop may return V2/V3/V4 hops (same union as ClassicQuoteData.route / OpenAPI).
    const multiHopRoutePromise2: Promise<MultiHopRouteResult> = findMultiHopRoute(
      tokenInChainId,
      routeAddrIn,
      tokenInDecimals,
      tokenInSymbol,
      routeAddrOut,
      tokenOutDecimals,
      tokenOutSymbol,
      amountBN.toString(),
      isExactInput,
      config.maxHops
    )
    let timeoutIdMh2: NodeJS.Timeout | null = null

    try {
      const timeoutPromiseMh2 = new Promise<never>((_, reject) => {
        timeoutIdMh2 = setTimeout(() => {
          reject(new Error(`Route building timeout after ${config.routeTimeout}ms`))
        }, config.routeTimeout)
      })

      void multiHopRoutePromise2.catch(() => {})

      const multiHopResult = await Promise.race([
        multiHopRoutePromise2.catch((error) => {
          // 如果 findMultiHopRoute 失败，记录但不抛出（让超时处理）
          getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'Multi-hop route failed', {
            error: error instanceof Error ? error.message : String(error),
          })
          throw error
        }),
        timeoutPromiseMh2,
      ])

      // ✅ 清理定时器（如果路由成功完成）
      // Clean up timer (if route completed successfully)
      if (timeoutIdMh2) {
        clearTimeout(timeoutIdMh2)
        timeoutIdMh2 = null
      }

      if (multiHopResult.route.length > 0 && multiHopResult.quote !== '0') {
        const multiHopQuoteBN = BigNumber.from(multiHopResult.quote)

        // 如果多跳路由的报价更好，使用多跳路由 - 使用统一的 isPositive 函数
        if (isPositive(multiHopQuoteBN)) {
          getLogger().info('quoteService.routeUtils', 'buildRouteAndQuote', 'Multi-hop route found with better quote', {
            tokenIn,
            tokenOut,
            tokenInChainId,
            directQuote: totalQuote.toString(),
            multiHopQuote: multiHopResult.quote,
            hops: multiHopResult.route[0]?.length || 0,
          })
          const sanitized = { ...multiHopResult, route: sanitizeRouteTokenDecimals(multiHopResult.route) }
          if (config.enableRouteCache) {
            setRouteCached(routeCacheKey, sanitized, skipRouteCache ? getRouteTTLMsLive() : undefined)
          }
          return sanitized
        }
      }
    } catch (error) {
      if (timeoutIdMh2) {
        clearTimeout(timeoutIdMh2)
        timeoutIdMh2 = null
      }
      const errorMessage = getErrorMessage(error)
      if (errorMessage.includes('timeout')) {
        getLogger().warn('quoteService.routeUtils', 'buildRouteAndQuote', 'Multi-hop route building timeout when direct quote is zero', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          timeout: config.routeTimeout,
        })
      } else {
        getLogger().warn('quoteService.routeUtils', 'buildRouteAndQuote', 'Failed to find multi-hop route when direct quote is zero', {
          tokenIn,
          tokenOut,
          tokenInChainId,
          error: errorMessage,
        })
      }

      // ✅ 确保 findMultiHopRoute 的后续 rejection 不会导致未处理的 rejection
      // Ensure subsequent rejections from findMultiHopRoute don't cause unhandled rejections
      void multiHopRoutePromise2.catch(() => {
        // 静默处理，因为我们已经处理了错误
        // Silently handle, as we've already handled the error
      })
    }
  }

  const result = {
    route: routes,
    quote: totalQuote.toString(),
    quoteDecimals: (isExactInput ? tokenOutDecimals : tokenInDecimals).toString(),
  }

  if (config.enableRouteCache && routes.length > 0 && isPositive(totalQuote)) {
    const ttlMs = skipRouteCache ? getRouteTTLMsLive() : undefined
    // 根因修复：写入缓存前修正 route 内 decimals，避免后续命中时返回错误数据
    setRouteCached(routeCacheKey, { ...result, route: sanitizeRouteTokenDecimals(result.route) }, ttlMs)
    if (skipRouteCache) {
      getLogger().debug('quoteService.routeUtils', 'buildRouteAndQuote', 'Route cache WRITE (live)', {
        routeCacheKey,
        routeLength: routes.length,
        quote: result.quote,
        // 缓存键与请求参数一致（tokenIn/tokenOut 仅小写）
        actualTokenIn: tokenIn,
        actualTokenOut: tokenOut,
      })
    }
  }

  // ✅ 性能监控：记录路由构建耗时
  // Performance monitoring: Log route building duration
  const duration = getCurrentTimestamp() - startTime
  const slowRouteThresholdMs = getSlowRouteBuildingWarnThresholdMs()
  if (duration > slowRouteThresholdMs) {
    getLogger().warn('quoteService.routeUtils', 'buildRouteAndQuote', 'Slow route building detected', {
      duration,
      thresholdMs: slowRouteThresholdMs,
      tokenIn,
      tokenOut,
      tokenInChainId,
      routeLength: routes.length,
    })
  }

  // 根因修复：未命中缓存时返回的 route 也统一做 decimals 修正，避免前端显示「1 ETH = 306591000 USDC」
  return { ...result, route: sanitizeRouteTokenDecimals(result.route) }
}

/**
 * 生成路由字符串
 */
export function generateRouteString(route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>): string {
  return route
    .map((path) =>
      path
        .map((pool) => {
          if (pool.type === 'v3-pool') {
            const feePercent = formatToString(safeToNumber(pool.fee, 0) / 10000, 2) // 使用 safeToNumber 和 formatToString 统一格式化
            return `${pool.tokenIn.symbol} -> ${pool.tokenOut.symbol} (${feePercent}%)`
          }
          if (pool.type === 'v4-pool') {
            const feePercent = formatToString(safeToNumber(pool.fee, 0) / 10000, 2)
            return `${pool.tokenIn.symbol} -> ${pool.tokenOut.symbol} (V4 ${feePercent}%)`
          }
          return `${pool.tokenIn.symbol} -> ${pool.tokenOut.symbol} (V2)`
        })
        .join(' -> ')
    )
    .join(', ')
}


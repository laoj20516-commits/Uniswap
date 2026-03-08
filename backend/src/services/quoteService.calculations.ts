/**
 * Quote Service Calculations
 *
 * Calculation utilities for quote service
 * Handles V3/V2 output calculations, single-hop quote, sqrtPrice derivation, Dutch auction amounts, priority fees, and gas costs
 */

import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits } from '@ethersproject/units'
import JSBI from 'jsbi'
import { FeeAmount, SwapMath, TickMath } from '@laotl5342/v3-sdk'
import { logger } from '../utils/logger.js'
import { safeToNumber } from './math-helpers/index.js'
import { getErrorMessage } from './error-helpers.js'
import { getChainFromChainId, getNativeAddress, getWrappedNativeAddressByChainIdSync } from '../constants/chainAddresses.js'
import type { PoolInfo, V2PairFromSubgraph } from './quoteService.types.js'

/** 池内代币地址是否等价（native DEFAULT_NATIVE_ADDRESS 与 wrapped WETH 视为同一代币，与 quoteService.multihop 一致） */
function poolAddressesEqual(a: string, b: string, chainId: number): boolean {
  const la = a.toLowerCase()
  const lb = b.toLowerCase()
  if (la === lb) return true
  const chain = getChainFromChainId(chainId)
  if (!chain) return false
  const nativeAddr = getNativeAddress(chain).toLowerCase()
  const wrappedAddr = getWrappedNativeAddressByChainIdSync(chainId).toLowerCase()
  return (la === nativeAddr && lb === wrappedAddr) || (la === wrappedAddr && lb === nativeAddr)
}

// 常量定义
const BASIS_POINTS = 10000 // 基点：1% = 100 bps
const V2_FEE_NUMERATOR = 997 // Uniswap V2 手续费分子（0.3% 手续费）
const V2_FEE_DENOMINATOR = 1000 // Uniswap V2 手续费分母
const Q96 = BigNumber.from(2).pow(96) // Uniswap V3 sqrtPriceX96 常量
const ETH_DECIMALS = 18
const MILLION_SCALAR = 6 // 百万单位换算（10^6）
const CENTS_PER_DOLLAR = 100 // 美分/美元转换

// ============================================================================
// 辅助函数
// ============================================================================

/**
 * 验证 sqrtPriceX96 格式是否有效（空、0、0x0 视为无效，无法用于报价计算）
 * 导出供 routeUtils / multihop 过滤本地池数据使用。
 */
export function isValidSqrtPriceX96(sqrtPriceX96: string | undefined): boolean {
  return !!(sqrtPriceX96 && sqrtPriceX96.trim() !== '' && sqrtPriceX96.trim() !== '0' && sqrtPriceX96.trim() !== '0x0')
}

/**
 * 将 sqrtRatioX96 / liquidity 等字段转为前端 BigInt 可接受的整数字符串，
 * 避免前端 "Cannot convert x.xx to a BigInt"（BigInt 不接受小数）。
 * 后端若返回浮点或带小数的字符串，前端 parseV3PoolApi 会抛错。
 */
export function toBigIntSafeString(value: string | number | undefined): string {
  if (value === null || value === undefined) return '0'
  const s = typeof value === 'string' ? value.trim() : String(value)
  if (s === '' || s === '-') return '0'
  const dot = s.indexOf('.')
  if (dot >= 0) return s.slice(0, dot) || '0'
  if (/^\d+$/.test(s)) return s
  const num = parseFloat(s)
  if (!Number.isFinite(num) || num < 0) return '0'
  return Math.floor(num).toString()
}

/**
 * 验证 BigNumber 是否为正数
 * 导出为公共函数，供其他模块使用
 */
export function isPositive(value: BigNumber): boolean {
  return value.gt(0)
}

/** 请求中的 decimals 合法范围（与前端一致）；0 为有效值（部分代币） */
export function isValidRequestDecimals(d: number): boolean {
  return typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 255 && !Number.isNaN(d)
}

// 推导 sqrtPriceX96 时使用的缩放，避免 sqrt(price)*1e18 超过 Number.MAX_SAFE_INTEGER（本地 token0Price 常为数千）
const SQRT_PRICE_SCALE = 1e12

/**
 * 从 token0Price 推导 sqrtPriceX96，供本地无 sqrtPrice 的 V3 池报价使用。
 * token0Price = 池子中 token0 以 token1 计的价格；unifiedDataSource 中为 number（如 3261.67）。
 * 使用 SQRT_PRICE_SCALE 避免大价格时溢出，保证本地数据（localDataService / unifiedDataSource.json）可正确推导。
 */
export function deriveSqrtPriceX96FromToken0Price(token0PriceStr: string | undefined): string {
  try {
    const raw = token0PriceStr?.trim()
    if (!raw || raw === '0') return '0'
    const priceNum = parseFloat(raw)
    if (!Number.isFinite(priceNum) || priceNum <= 0) return '0'
    const sqrtPriceNum = Math.sqrt(priceNum)
    if (!Number.isFinite(sqrtPriceNum) || sqrtPriceNum <= 0) return '0'
    const scaled = Math.floor(sqrtPriceNum * SQRT_PRICE_SCALE)
    if (!Number.isFinite(scaled) || scaled <= 0 || scaled > Number.MAX_SAFE_INTEGER) return '0'
    return BigNumber.from(scaled)
      .mul(Q96)
      .div(SQRT_PRICE_SCALE)
      .toString()
  } catch {
    return '0'
  }
}

/**
 * 从 token1Price 推导 sqrtPriceX96（price = 1/token1Price => sqrtPrice = Q96/sqrt(token1Price)）。
 * 当 token0Price 缺失或为 0 时，可用此函数作为回退。与 unifiedDataSource 的 token1Price 兼容。
 */
export function deriveSqrtPriceX96FromToken1Price(token1PriceStr: string | undefined): string {
  try {
    const raw = token1PriceStr?.trim()
    if (!raw || raw === '0') return '0'
    const priceNum = parseFloat(raw)
    if (!Number.isFinite(priceNum) || priceNum <= 0) return '0'
    const sqrtPriceNum = Math.sqrt(priceNum)
    const sqrtPriceScaled = Math.floor(sqrtPriceNum * SQRT_PRICE_SCALE)
    if (!Number.isFinite(sqrtPriceScaled) || sqrtPriceScaled <= 0 || sqrtPriceScaled > Number.MAX_SAFE_INTEGER) return '0'
    return Q96.mul(BigNumber.from(SQRT_PRICE_SCALE)).div(BigNumber.from(sqrtPriceScaled)).toString()
  } catch {
    return '0'
  }
}

// ============================================================================
// V3 输出计算
// ============================================================================

/**
 * 使用精确计算公式计算 V3 池子的输出金额(EXACT_INPUT)时，需要使用正向计算公式计算输出金额然后扣除手续费
 * 使用精确计算公式计算 V3 池子的输入金额(EXACT_OUTPUT)时，需要使用反向计算公式计算输入金额，然后需要加上手续费再反向计算输出金额然后扣除手续费
 */
/** 将 fee/feeTier 规范为基点整数字符串，避免 BigNumber.from('0.05') 抛错 */
function normalizeFeeBps(fee: string | number | undefined): string {
  if (fee === undefined || fee === null) return '3000'
  const n = typeof fee === 'number' ? fee : parseFloat(String(fee).trim())
  if (!Number.isFinite(n) || n < 0) return '3000'
  if (n <= 0) return '0'
  if (n < 1) return String(Math.round(n * 10000))
  return String(Math.round(n))
}

/** 将 fee 映射到 v3-sdk FeeAmount 枚举（100/500/3000/10000），供 SwapMath.computeSwapStep 使用 */
function feeToFeeAmount(fee: string | number | undefined): FeeAmount {
  const n = typeof fee === 'number' ? fee : parseFloat(String(fee ?? '3000').trim())
  if (!Number.isFinite(n) || n <= 0) return FeeAmount.MEDIUM
  const rounded = Math.round(n)
  if (rounded <= 100) return FeeAmount.LOWEST
  if (rounded <= 500) return FeeAmount.LOW
  if (rounded <= 3000) return FeeAmount.MEDIUM
  return FeeAmount.HIGH
}

/** 将字符串解析为可传给 JSBI.BigInt 的整数字符串；无效时返回 null（与 v3-sdk/jsbi 一致） */
function parseToBigIntString(s: string | undefined): string | null {
  const t = (s ?? '').trim()
  if (!t || t === '0') return null
  try {
    if (/^\d+$/.test(t)) return t
    const num = parseFloat(t)
    if (!Number.isFinite(num) || num <= 0) return null
    return Math.floor(num).toString()
  } catch {
    return null
  }
}

const _JSBI = JSBI as typeof JSBI & {
  BigInt: (v: number | string) => unknown
  greaterThan: (a: unknown, b: unknown) => boolean
  multiply: (a: unknown, b: unknown) => unknown
  add: (a: unknown, b: unknown) => unknown
  subtract: (a: unknown, b: unknown) => unknown
}

/** 将整数字符串转为 JSBI，供 TickMath.getTickAtSqrtRatio 等使用；避免直接使用 JSBI.BigInt 的 TS 类型解析问题 */
export function stringToJSBIForTickMath(s: string): Parameters<typeof TickMath.getTickAtSqrtRatio>[0] {
  return _JSBI.BigInt(s) as Parameters<typeof TickMath.getTickAtSqrtRatio>[0]
}

/**
 * 使用 v3-sdk SwapMath.computeSwapStep 基于 liquidity 计算一步 swap（与 packages/v3-sdk Pool.swap 一致）。
 * sqrtPriceLimit 使用 MIN_SQRT_RATIO+1 / MAX_SQRT_RATIO-1，与 v3-sdk entities/pool.ts 一致，避免 RATIO_CURRENT 等 invariant。
 */
function calculateV3OutputWithSwapMath(
  amountIn: BigNumber,
  sqrtPriceX96: string,
  liquidity: string,
  fee: string,
  isExactInput: boolean,
  zeroForOne: boolean
): BigNumber | null {
  const sqrtStr = parseToBigIntString(sqrtPriceX96)
  const liqStr = parseToBigIntString(liquidity)
  if (!sqrtStr || !liqStr) return null
  const sqrtCurrent = _JSBI.BigInt(sqrtStr)
  const liquidityJSBI = _JSBI.BigInt(liqStr)
  const zero = _JSBI.BigInt(0)
  const one = _JSBI.BigInt(1)
  if (!_JSBI.greaterThan(sqrtCurrent, zero) || !_JSBI.greaterThan(liquidityJSBI, zero)) return null

  const feeAmount = feeToFeeAmount(fee)
  const sqrtTarget = zeroForOne
    ? _JSBI.add(TickMath.MIN_SQRT_RATIO, one)
    : _JSBI.subtract(TickMath.MAX_SQRT_RATIO, one)
  const amountRemaining = isExactInput
    ? _JSBI.BigInt(amountIn.toString())
    : _JSBI.multiply(_JSBI.BigInt(amountIn.toString()), _JSBI.BigInt(-1))

  try {
    const [, stepAmountIn, stepAmountOut] = SwapMath.computeSwapStep(
      sqrtCurrent as Parameters<typeof SwapMath.computeSwapStep>[0],
      sqrtTarget as Parameters<typeof SwapMath.computeSwapStep>[1],
      liquidityJSBI as Parameters<typeof SwapMath.computeSwapStep>[2],
      amountRemaining as Parameters<typeof SwapMath.computeSwapStep>[3],
      feeAmount
    )
    const result = isExactInput ? stepAmountOut : stepAmountIn
    if (!result || !_JSBI.greaterThan(result, zero)) return null
    return BigNumber.from(result.toString())
  } catch {
    return null
  }
}

export function calculateV3Output(
  amountIn: BigNumber,
  sqrtPriceX96: string,
  liquidity: string,
  fee: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
  isExactInput: boolean,
  zeroForOne?: boolean
): BigNumber {
  try {
    if (!isPositive(amountIn)) {
      logger.warn('quoteService.calculations', 'calculateV3Output', 'amountIn is zero or negative', {
        amountIn: amountIn.toString(),
      })
      return BigNumber.from(0)
    }

    if (!isValidSqrtPriceX96(sqrtPriceX96)) {
      logger.warn('quoteService.calculations', 'calculateV3Output', 'sqrtPriceX96 is invalid', {
        sqrtPriceX96,
      })
      return BigNumber.from(0)
    }

    if (typeof zeroForOne === 'boolean' && liquidity && liquidity.trim() !== '' && liquidity.trim() !== '0') {
      const swapMathResult = calculateV3OutputWithSwapMath(
        amountIn,
        sqrtPriceX96,
        liquidity,
        fee,
        isExactInput,
        zeroForOne
      )
      if (swapMathResult !== null && swapMathResult.gt(0)) {
        return swapMathResult
      }
    }

    const feeBpsStr = normalizeFeeBps(fee)

    // 使用 sqrtPriceX96 计算价格
    // price = (sqrtPriceX96 / 2^96)^2
    // 解析为整数，避免 BigNumber.from('1.5' | '1e50') 抛错或行为不一致
    const sqrtPriceStr = sqrtPriceX96.trim()
    let sqrtPrice: BigNumber
    try {
      if (/^\d+$/.test(sqrtPriceStr)) {
        sqrtPrice = BigNumber.from(sqrtPriceStr)
      } else {
        const num = parseFloat(sqrtPriceStr)
        if (!Number.isFinite(num) || num <= 0 || num > Number.MAX_SAFE_INTEGER) {
          logger.warn('quoteService.calculations', 'calculateV3Output', 'sqrtPriceX96 out of range', {
            sqrtPriceX96: sqrtPriceStr.slice(0, 40),
          })
          return BigNumber.from(0)
        }
        sqrtPrice = BigNumber.from(Math.floor(num).toString())
      }
    } catch {
      logger.warn('quoteService.calculations', 'calculateV3Output', 'sqrtPriceX96 parse failed', {
        sqrtPriceX96: sqrtPriceStr.slice(0, 40),
      })
      return BigNumber.from(0)
    }

    if (sqrtPrice.eq(0)) {
      logger.warn('quoteService.calculations', 'calculateV3Output', 'sqrtPrice is zero', {
        sqrtPriceX96,
      })
      return BigNumber.from(0)
    }

    // price = (sqrtPriceX96/2^96)^2；整数运算下若 sqrtPrice 过小则 price 会向下取整为 0（常见于池价 token1/token0 极低或 SwapMath 未命中时的回退路径）
    const price = sqrtPrice.mul(sqrtPrice).div(Q96).div(Q96)
    if (!price.gt(0)) {
      logger.warn('quoteService.calculations', 'calculateV3Output', 'price rounded to zero (sqrtPrice too small for fixed-point)', {
        sqrtPriceX96: sqrtPriceX96?.slice(0, 50),
        sqrtPriceDecimal: sqrtPrice.toString().slice(0, 30),
      })
      return BigNumber.from(0)
    }

    // 调整小数位数差异（限制范围避免 10^decimalsDiff 溢出 256 位）
    const decimalsDiff = tokenInDecimals - tokenOutDecimals
    const safeDecimalsDiff = Math.max(0, Math.min(60, decimalsDiff))
    const decimalsAdjustment = safeDecimalsDiff > 0
      ? BigNumber.from(10).pow(safeDecimalsDiff)
      : BigNumber.from(1)

    const feeBps = BigNumber.from(feeBpsStr)
    const basisPoints = BigNumber.from(BASIS_POINTS)

    try {
      if (isExactInput) {
        let amountOut = amountIn.mul(price).div(decimalsAdjustment)
        const feeAmount = amountOut.mul(feeBps).div(basisPoints)
        amountOut = amountOut.sub(feeAmount)
        return isPositive(amountOut) ? amountOut : BigNumber.from(0)
      } else {
        const feeMultiplier = basisPoints.add(feeBps)
        const amountInWithFee = amountIn.mul(feeMultiplier).div(basisPoints)
        const amountInAdjusted = amountInWithFee.mul(decimalsAdjustment).div(price)
        return isPositive(amountInAdjusted) ? amountInAdjusted : BigNumber.from(0)
      }
    } catch (arithmeticError) {
      logger.warn('quoteService.calculations', 'calculateV3Output', 'V3 arithmetic overflow or error', {
        error: getErrorMessage(arithmeticError),
        isExactInput,
      })
      return BigNumber.from(0)
    }
  } catch (error) {
    const errMsg = getErrorMessage(error)
    logger.error('quoteService.calculations', 'calculateV3Output', 'Failed to calculate V3 output', {
      error: errMsg,
      sqrtPriceX96: typeof sqrtPriceX96 === 'string' ? sqrtPriceX96.slice(0, 50) : sqrtPriceX96,
      fee,
    })
    return BigNumber.from(0)
  }
}

// ============================================================================
// V2 输出计算
// ============================================================================

/**
 * 使用恒定乘积公式计算 V2 池子的输出金额(EXACT_INPUT)时，需要使用正向计算公式计算输出金额然后扣除手续费再反向计算输入金额
 * 使用恒定乘积公式计算 V2 池子的输入金额(EXACT_OUTPUT)时，需要使用反向计算公式计算输入金额，然后需要加上手续费再正向计算输出金额再扣除手续费
 */
export function calculateV2Output(
  amountIn: BigNumber,
  reserveIn: BigNumber,
  reserveOut: BigNumber,
  isExactInput: boolean
): BigNumber {
  try {
    // 输入验证
    if (!isPositive(amountIn)) {
      logger.warn('quoteService.calculations', 'calculateV2Output', 'amountIn is zero or negative', {
        amountIn: amountIn.toString(),
      })
      return BigNumber.from(0)
    }

    if (!isPositive(reserveIn) || !isPositive(reserveOut)) {
      logger.warn('quoteService.calculations', 'calculateV2Output', 'Reserves are zero or negative', {
        reserveIn: reserveIn.toString(),
        reserveOut: reserveOut.toString(),
      })
      return BigNumber.from(0)
    }

    if (isExactInput) {
      // EXACT_INPUT: 使用恒定乘积公式
      // amountOut = (reserveOut * amountIn * 997) / (reserveIn * 1000 + amountIn * 997)
      const amountInWithFee = amountIn.mul(V2_FEE_NUMERATOR)
      const numerator = reserveOut.mul(amountInWithFee)
      const denominator = reserveIn.mul(V2_FEE_DENOMINATOR).add(amountInWithFee)

      if (denominator.eq(0)) {
        logger.warn('quoteService.calculations', 'calculateV2Output', 'Denominator is zero in EXACT_INPUT calculation')
        return BigNumber.from(0)
      }

      const result = numerator.div(denominator)
      return isPositive(result) ? result : BigNumber.from(0)
    } else {
      // EXACT_OUTPUT: 使用反向计算公式计算需要的输入金额
      // 公式: amountIn = (reserveIn * amountOut * 1000) / ((reserveOut - amountOut) * 997) + 1
      // 对应 UniswapV2 源码逻辑: https://github.com/Uniswap/v2-periphery/blob/master/contracts/libraries/UniswapV2Library.sol#L43
      // 注意：在 EXACT_OUTPUT 模式下，amountIn 参数实际上是期望的输出金额（amountOut）
      const amountOut = amountIn // 在 EXACT_OUTPUT 模式下，amountIn 参数表示期望的输出金额

      // 注意 amountOut 必须 < reserveOut
      if (!amountOut || amountOut.gte(reserveOut)) {
        return BigNumber.from(0)
      }

      const numerator = reserveIn.mul(amountOut).mul(V2_FEE_DENOMINATOR)
      const denominator = reserveOut.sub(amountOut).mul(V2_FEE_NUMERATOR)
      if (denominator.isZero()) {
        return BigNumber.from(0)
      }
      const amountInRequired = numerator.div(denominator).add(1) // +1 向上取整

      return isPositive(amountInRequired) ? amountInRequired : BigNumber.from(0)
    }
  } catch (error) {
    logger.error('quoteService.calculations', 'calculateV2Output', 'Failed to calculate V2 output', {
      error: getErrorMessage(error),
    })
    return BigNumber.from(0)
  }
}

// ============================================================================
// 单跳报价计算（供 multihop / routeUtils 使用）
// ============================================================================

/**
 * 计算单跳报价：根据池子与 tokenIn/tokenOut 确定方向，优先使用请求的 decimals，再调用 V3/V2 核心公式。
 * 与 multihop 一致：通过 chainId 将 native(DEFAULT_NATIVE_ADDRESS) 与 wrapped(WETH) 视为等价，池子中任一种表示均可匹配。
 */
export function calculateSingleHopQuote(
  pool: PoolInfo | V2PairFromSubgraph,
  isV3: boolean,
  tokenIn: string,
  tokenInDecimals: number,
  tokenOut: string,
  tokenOutDecimals: number,
  amountIn: BigNumber,
  isExactInput: boolean,
  chainId: number
): BigNumber {
  const lowerTokenIn = tokenIn.toLowerCase()
  const lowerTokenOut = tokenOut.toLowerCase()

  if (isV3) {
    const v3Pool = pool as PoolInfo
    const poolToken0 = v3Pool.token0.id.toLowerCase()
    const poolToken1 = v3Pool.token1.id.toLowerCase()

    const isToken0In = poolAddressesEqual(poolToken0, lowerTokenIn, chainId)
    const isToken1In = poolAddressesEqual(poolToken1, lowerTokenIn, chainId)
    const isToken0Out = poolAddressesEqual(poolToken0, lowerTokenOut, chainId)
    const isToken1Out = poolAddressesEqual(poolToken1, lowerTokenOut, chainId)

    if (!isToken0In && !isToken1In) {
      logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'tokenIn not found in V3 pool', {
        tokenIn,
        poolToken0: v3Pool.token0.id,
        poolToken1: v3Pool.token1.id,
      })
      return BigNumber.from(0)
    }

    if (!isToken0Out && !isToken1Out) {
      logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'tokenOut not found in V3 pool', {
        tokenOut,
        poolToken0: v3Pool.token0.id,
        poolToken1: v3Pool.token1.id,
      })
      return BigNumber.from(0)
    }

    const isForwardSwap = isToken0In && isToken1Out
    const isReverseSwap = isToken1In && isToken0Out

    if (!isForwardSwap && !isReverseSwap) {
      logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'Invalid swap direction in V3 pool', {
        tokenIn,
        tokenOut,
        poolToken0: v3Pool.token0.id,
        poolToken1: v3Pool.token1.id,
        isToken0In,
        isToken1In,
        isToken0Out,
        isToken1Out,
      })
      return BigNumber.from(0)
    }

    const poolTokenInDecimals = isToken0In ? v3Pool.token0.decimals : v3Pool.token1.decimals
    const poolTokenOutDecimals = isToken0Out ? v3Pool.token0.decimals : v3Pool.token1.decimals

    const actualTokenInDecimals = isValidRequestDecimals(tokenInDecimals) ? tokenInDecimals : poolTokenInDecimals
    const actualTokenOutDecimals = isValidRequestDecimals(tokenOutDecimals) ? tokenOutDecimals : poolTokenOutDecimals

    if (process.env.NODE_ENV === 'development' &&
        (tokenInDecimals !== poolTokenInDecimals || tokenOutDecimals !== poolTokenOutDecimals)) {
      logger.debug('quoteService.calculations', 'calculateSingleHopQuote', 'Decimals: using request or pool fallback', {
        tokenIn,
        tokenOut,
        requestTokenInDecimals: tokenInDecimals,
        requestTokenOutDecimals: tokenOutDecimals,
        poolTokenInDecimals,
        poolTokenOutDecimals,
        actualTokenInDecimals,
        actualTokenOutDecimals,
      })
    }

    let sqrtPriceToUse = v3Pool.sqrtPrice
    if (isReverseSwap) {
      const sqrtPriceBN = BigNumber.from(v3Pool.sqrtPrice)
      if (isPositive(sqrtPriceBN)) {
        const Q96_SQUARED = Q96.mul(Q96)
        sqrtPriceToUse = Q96_SQUARED.div(sqrtPriceBN).toString()
        if (!isPositive(BigNumber.from(sqrtPriceToUse))) {
          logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'Reversed sqrtPrice is zero', {
            originalSqrtPrice: v3Pool.sqrtPrice,
            reversedSqrtPrice: sqrtPriceToUse,
          })
          return BigNumber.from(0)
        }
      } else {
        logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'sqrtPrice is zero, cannot reverse', {
          sqrtPrice: v3Pool.sqrtPrice,
        })
        return BigNumber.from(0)
      }
    }

    if (!isValidSqrtPriceX96(sqrtPriceToUse)) {
      return BigNumber.from(0)
    }

    if (process.env.NODE_ENV === 'development') {
      logger.debug('quoteService.calculations', 'calculateSingleHopQuote', 'V3 price calculation', {
        tokenIn,
        tokenOut,
        isForwardSwap,
        isReverseSwap,
        originalSqrtPrice: v3Pool.sqrtPrice,
        sqrtPriceToUse,
        actualTokenInDecimals,
        actualTokenOutDecimals,
        isExactInput,
      })
    }

    return calculateV3Output(
      amountIn,
      sqrtPriceToUse,
      v3Pool.liquidity,
      v3Pool.feeTier,
      actualTokenInDecimals,
      actualTokenOutDecimals,
      isExactInput,
      isToken0In
    )
  }

  const v2Pair = pool as V2PairFromSubgraph
  const poolToken0 = v2Pair.token0.id.toLowerCase()
  const poolToken1 = v2Pair.token1.id.toLowerCase()

  const isToken0In = poolAddressesEqual(poolToken0, lowerTokenIn, chainId)
  const isToken1In = poolAddressesEqual(poolToken1, lowerTokenIn, chainId)
  const isToken0Out = poolAddressesEqual(poolToken0, lowerTokenOut, chainId)
  const isToken1Out = poolAddressesEqual(poolToken1, lowerTokenOut, chainId)

  if (!isToken0In && !isToken1In) {
    logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'tokenIn not found in V2 pair', {
      tokenIn,
      poolToken0: v2Pair.token0.id,
      poolToken1: v2Pair.token1.id,
    })
    return BigNumber.from(0)
  }

  if (!isToken0Out && !isToken1Out) {
    logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'tokenOut not found in V2 pair', {
      tokenOut,
      poolToken0: v2Pair.token0.id,
      poolToken1: v2Pair.token1.id,
    })
    return BigNumber.from(0)
  }

  const reserveIn = isToken0In ? BigNumber.from(v2Pair.reserve0) : BigNumber.from(v2Pair.reserve1)
  const reserveOut = isToken0In ? BigNumber.from(v2Pair.reserve1) : BigNumber.from(v2Pair.reserve0)

  if ((isToken0In && !isToken1Out) || (isToken1In && !isToken0Out)) {
    logger.warn('quoteService.calculations', 'calculateSingleHopQuote', 'Token direction mismatch in V2 pair', {
      tokenIn,
      tokenOut,
      poolToken0: v2Pair.token0.id,
      poolToken1: v2Pair.token1.id,
    })
    return BigNumber.from(0)
  }

  const poolTokenInDecimals = isToken0In
    ? safeToNumber(v2Pair.token0.decimals, 18)
    : safeToNumber(v2Pair.token1.decimals, 18)
  const poolTokenOutDecimals = isToken0Out
    ? safeToNumber(v2Pair.token0.decimals, 18)
    : safeToNumber(v2Pair.token1.decimals, 18)

  if (process.env.NODE_ENV === 'development' &&
      (tokenInDecimals !== poolTokenInDecimals || tokenOutDecimals !== poolTokenOutDecimals)) {
    logger.debug('quoteService.calculations', 'calculateSingleHopQuote', 'V2: request vs pool decimals', {
      tokenIn,
      tokenOut,
      requestTokenInDecimals: tokenInDecimals,
      requestTokenOutDecimals: tokenOutDecimals,
      poolTokenInDecimals,
      poolTokenOutDecimals,
    })
  }

  return calculateV2Output(amountIn, reserveIn, reserveOut, isExactInput)
}

/**
 * 计算荷兰式拍卖的价格递减
 * 价格从 startAmount 线性递减到 endAmount
 *
 * @param startAmount 起始金额（最佳价格）
 * @param slippagePercent 滑点百分比（例如 0.5 = 0.5%）
 * @returns { startAmount, endAmount } 调整后的金额
 */
export function calculateDutchAuctionAmounts(
  startAmount: BigNumber,
  slippagePercent: number
): { startAmount: BigNumber; endAmount: BigNumber } {
  // 荷兰式拍卖：价格随时间线性递减
  // startAmount: 拍卖开始时的最佳价格
  // endAmount: 拍卖结束时的最低价格，比 startAmount 低 slippagePercent%

  // 计算 endAmount = startAmount * (1 - slippagePercent / 100)
  const slippageBps = Math.floor(slippagePercent * 100) // 将百分比转换为基点

  // 验证滑点范围（应该在 0-100% 之间）
  const validSlippageBps = Math.max(0, Math.min(slippageBps, BASIS_POINTS))

  const slippageMultiplier = BigNumber.from(BASIS_POINTS - validSlippageBps)
  const endAmount = startAmount.mul(slippageMultiplier).div(BigNumber.from(BASIS_POINTS))

  return {
    startAmount,
    endAmount,
  }
}

// ============================================================================
// Gas 成本计算
// ============================================================================

/**
 * 计算 gas 成本（以输出代币计价和 USD）
 * 全部根据实际计算：原生币价、输出代币价均由调用方传入（来自 getPriceInUsdFromChainAndAddress / 池子等），不注入默认值。
 * 链解析在调用方完成（getChainFromChainId + getPriceInUsdFromChainAndAddress），本函数仅做数值计算。
 *
 * @param nativeTokenPriceUSDPerETH - 原生代币 USD 单价（由调用方从 getPriceInUsdFromChainAndAddress(chain, null) 等得到），无则传 undefined，gasCostUSD 按 0 计
 */
export function calculateGasCostInOutputToken(
  gasUseEstimate: BigNumber,
  gasPriceWei: BigNumber,
  tokenOutDecimals: number,
  tokenOutPriceUSD?: string,
  nativeTokenPriceUSDPerETH?: number
): { gasUseEstimateQuote: BigNumber; gasUseEstimateUSD: BigNumber } {
  const totalGasCostWei = gasUseEstimate.mul(gasPriceWei)
  const nativePrice = nativeTokenPriceUSDPerETH != null && Number.isFinite(nativeTokenPriceUSDPerETH) && nativeTokenPriceUSDPerETH > 0 ? nativeTokenPriceUSDPerETH : 0

  const gasCostInETH = safeToNumber(formatUnits(totalGasCostWei, ETH_DECIMALS), 0)
  const gasCostUSD = gasCostInETH * nativePrice
  const gasUseEstimateUSD = BigNumber.from(Math.floor(gasCostUSD * CENTS_PER_DOLLAR))

  let tokenOutPrice = tokenOutPriceUSD ? safeToNumber(tokenOutPriceUSD, 0) : nativePrice
  if (!Number.isFinite(tokenOutPrice) || tokenOutPrice <= 0) tokenOutPrice = nativePrice
  if (tokenOutPrice <= 0) {
    return { gasUseEstimateQuote: BigNumber.from(0), gasUseEstimateUSD }
  }

  const gasCostUSDBN = BigNumber.from(Math.floor(gasCostUSD * CENTS_PER_DOLLAR))
  const tokenOutPriceBN = BigNumber.from(Math.floor(tokenOutPrice * CENTS_PER_DOLLAR))
  const gasCostInOutputTokenScaled = gasCostUSDBN
    .mul(BigNumber.from(10).pow(tokenOutDecimals))
    .div(tokenOutPriceBN)
  const gasUseEstimateQuote = isPositive(gasCostInOutputTokenScaled) ? gasCostInOutputTokenScaled : BigNumber.from(0)

  return { gasUseEstimateQuote, gasUseEstimateUSD }
}

// ============================================================================
// Priority 订单计算
// ============================================================================

/**
 * 计算 mpsPerPriorityFeeWei（每秒百万单位每优先级费用 wei的值）用于 Priority 订单的优先级计算逻辑
 * mpsPerPriorityFeeWei = "millions per second per priority fee wei" - 每秒百万单位每优先级费用 wei的值格式
 *
 * @param amount 代币数量（wei）
 * @param priorityFeeWei 优先级费用（wei）
 * @returns mpsPerPriorityFeeWei 值
 */
export function calculateMpsPerPriorityFeeWei(amount: BigNumber, priorityFeeWei: BigNumber): BigNumber {
  if (priorityFeeWei.eq(0)) {
    logger.warn('quoteService.calculations', 'calculateMpsPerPriorityFeeWei', 'priorityFeeWei is zero, returning 0', {
      amount: amount.toString(),
    })
    return BigNumber.from(0)
  }

  if (amount.eq(0)) {
    logger.debug('quoteService.calculations', 'calculateMpsPerPriorityFeeWei', 'amount is zero, returning 0')
    return BigNumber.from(0)
  }

  try {
    // 计算 mpsPerPriorityFeeWei（每秒百万单位每优先级费用 wei的值）
    // 公式：mpsPerPriorityFeeWei = amount * 10^6 / (priorityFeeWei * 10^18)
    // 为了避免精度损失，先计算 amount * 10^6，然后除以 priorityFeeWei * 10^18
    const amountScaled = amount.mul(BigNumber.from(10).pow(MILLION_SCALAR))
    const priorityFeeScaled = priorityFeeWei.mul(BigNumber.from(10).pow(ETH_DECIMALS))

    if (priorityFeeScaled.eq(0)) {
      logger.warn('quoteService.calculations', 'calculateMpsPerPriorityFeeWei', 'priorityFeeScaled is zero after scaling', {
        amount: amount.toString(),
        priorityFeeWei: priorityFeeWei.toString(),
      })
      return BigNumber.from(0)
    }

    const mpsPerPriorityFeeWei = amountScaled.div(priorityFeeScaled)

    return isPositive(mpsPerPriorityFeeWei) ? mpsPerPriorityFeeWei : BigNumber.from(0)
  } catch (error) {
    logger.error('quoteService.calculations', 'calculateMpsPerPriorityFeeWei', 'Failed to calculate mpsPerPriorityFeeWei', {
      error: getErrorMessage(error),
      amount: amount.toString(),
      priorityFeeWei: priorityFeeWei.toString(),
    })
    return BigNumber.from(0)
  }
}

// ============================================================================
// 中间价规范化（返回给前端的可读格式）
// ============================================================================

/**
 * 将链上最小单位金额转为人类可读字符串（供 currencyService / convertDataApiService 等复用）
 * 用于后端返回给前端的展示值，避免 raw 未除 decimals 的问题。
 */
export function formatRawAmountToDisplay(rawAmount: string, decimals: number): string {
  try {
    const bn = BigNumber.from(rawAmount)
    return formatUnits(bn, decimals)
  } catch {
    return '0'
  }
}

/**
 * 计算人类可读的中间价字符串（每 1 单位输入代币对应的输出代币数量）
 * 用于后端返回给前端的限价/报价展示，避免前端拿到 raw 精度（如 306591000）未除 decimals 的问题。
 * 可供 quoteService、convertDataApiService 等复用。
 *
 * @param amountRaw - 输入金额（最小单位，如 wei）
 * @param quoteRaw - 输出金额（最小单位）
 * @param tokenInDecimals - 输入代币小数位
 * @param tokenOutDecimals - 输出代币小数位
 * @returns 例如 "3065.910000" 或 undefined（无效时）
 */
export function computeMidPriceFormatted(
  amountRaw: string,
  quoteRaw: string,
  tokenInDecimals: number,
  tokenOutDecimals: number
): string | undefined {
  try {
    const amountBN = BigNumber.from(amountRaw)
    const quoteBN = BigNumber.from(quoteRaw)
    if (!amountBN.gt(0)) return undefined
    const amountHuman = formatUnits(amountBN, tokenInDecimals)
    const quoteHuman = formatUnits(quoteBN, tokenOutDecimals)
    const amountNum = parseFloat(amountHuman)
    const quoteNum = parseFloat(quoteHuman)
    if (!Number.isFinite(amountNum) || !Number.isFinite(quoteNum) || amountNum <= 0) return undefined
    const ratio = quoteNum / amountNum
    if (!Number.isFinite(ratio)) return undefined
    return ratio.toFixed(6)
  } catch {
    return undefined
  }
}


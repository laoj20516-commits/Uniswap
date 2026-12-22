import { Q96 } from './constants.js'
import { isValidSqrtPriceX96 } from './validation.js'

/**
 * 与 backend 原 `SQRT_PRICE_SCALE` 一致：`floor(sqrt(price) * scale)` 避免 `sqrt(price)*1e18` 超出安全整数。
 */
export const DERIVE_SQRT_PRICE_SCALE = 1_000_000_000_000n // 10^12

const SCALE_NUMBER = 1e12

/**
 * 读取池子 JSON / 子图字段（number / string / `{ value }`）为数值字符串；与 `quoteService.calculations` 中
 * `localPoolFieldNumericString` 行为一致，供链下推导 sqrt 复用。
 */
export function coercePoolNumericString(value: unknown): string {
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
    return coercePoolNumericString((value as { value: unknown }).value)
  }
  return '0'
}

/**
 * 从 token0 以 token1 计价的人类可读价格推导 sqrtPriceX96（Q64.96 整数字符串）。
 * 与历史 `BigNumber` 实现逐位一致：`(floor(sqrt(p)*1e12) * Q96) / 1e12`。
 */
export function deriveSqrtPriceX96FromToken0Price(token0PriceStr: string | undefined): string {
  try {
    const raw = token0PriceStr?.trim()
    if (!raw || raw === '0') return '0'
    const priceNum = parseFloat(raw)
    if (!Number.isFinite(priceNum) || priceNum <= 0) return '0'
    const sqrtPriceNum = Math.sqrt(priceNum)
    if (!Number.isFinite(sqrtPriceNum) || sqrtPriceNum <= 0) return '0'
    const scaled = Math.floor(sqrtPriceNum * SCALE_NUMBER)
    if (!Number.isFinite(scaled) || scaled <= 0 || scaled > Number.MAX_SAFE_INTEGER) return '0'
    const s = BigInt(scaled)
    return ((s * Q96) / DERIVE_SQRT_PRICE_SCALE).toString()
  } catch {
    return '0'
  }
}

/**
 * 从 token1 以 token0 计价（即用到 `token1Price` 字段）推导 sqrtPriceX96：
 * `Q96 * 1e12 / floor(sqrt(token1Price)*1e12)`。
 */
export function deriveSqrtPriceX96FromToken1Price(token1PriceStr: string | undefined): string {
  try {
    const raw = token1PriceStr?.trim()
    if (!raw || raw === '0') return '0'
    const priceNum = parseFloat(raw)
    if (!Number.isFinite(priceNum) || priceNum <= 0) return '0'
    const sqrtPriceNum = Math.sqrt(priceNum)
    const sqrtPriceScaled = Math.floor(sqrtPriceNum * SCALE_NUMBER)
    if (
      !Number.isFinite(sqrtPriceScaled) ||
      sqrtPriceScaled <= 0 ||
      sqrtPriceScaled > Number.MAX_SAFE_INTEGER
    ) {
      return '0'
    }
    const s = BigInt(sqrtPriceScaled)
    return ((Q96 * DERIVE_SQRT_PRICE_SCALE) / s).toString()
  } catch {
    return '0'
  }
}

/** 不依赖 backend 类型的池字段子集；用于 `deriveSqrtRatioX96FromPoolFields`。 */
export type PoolSqrtPriceSourceFields = {
  sqrtPrice?: unknown
  token0Price?: unknown
  token1Price?: unknown
  token0Supply?: unknown
  token1Supply?: unknown
}

/**
 * 从池字段推导 V3 风格 sqrtPriceX96（与 `deriveV3SqrtRatioX96FromLocalPoolData` 逻辑一致，无 `LocalPoolDataSource` 依赖）。
 */
export function deriveSqrtRatioX96FromPoolFields(pool: PoolSqrtPriceSourceFields): string {
  try {
    const fromPool = coercePoolNumericString(pool.sqrtPrice)
    if (isValidSqrtPriceX96(fromPool)) return fromPool

    const token0PriceStr = coercePoolNumericString(pool.token0Price)
    const fromToken0 = deriveSqrtPriceX96FromToken0Price(token0PriceStr)
    if (isValidSqrtPriceX96(fromToken0)) return fromToken0

    const token1PriceStr = coercePoolNumericString(pool.token1Price)
    const fromToken1 = deriveSqrtPriceX96FromToken1Price(token1PriceStr)
    if (isValidSqrtPriceX96(fromToken1)) return fromToken1

    const supply0 = coercePoolNumericString(pool.token0Supply)
    const supply1 = coercePoolNumericString(pool.token1Supply)
    if (supply0 && supply1 && parseFloat(supply0) > 0 && parseFloat(supply1) > 0) {
      const ratio = parseFloat(supply1) / parseFloat(supply0)
      if (Number.isFinite(ratio) && ratio > 0) {
        const derived = deriveSqrtPriceX96FromToken0Price(String(ratio))
        if (isValidSqrtPriceX96(derived)) return derived
      }
    }
  } catch {
    return '0'
  }
  return '0'
}

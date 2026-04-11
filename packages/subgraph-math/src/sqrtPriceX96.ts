import { Q192 } from './constants.js'

const TEN = 10n

function assertDecimals(label: string, d: number): void {
  if (!Number.isInteger(d) || d < 0 || d > 255) {
    throw new RangeError(`${label}: decimals must be integer in [0, 255], got ${d}`)
  }
}

/**
 * 将 sqrtPriceX96 解析为 bigint；非法时抛错（与 {@link tryParseSqrtPriceX96} 相对）。
 */
export function parseSqrtPriceX96(s: string | bigint): bigint {
  if (typeof s === 'bigint') {
    if (s <= 0n) throw new RangeError('sqrtPriceX96 must be positive')
    return s
  }
  const t = s.trim()
  if (!t) throw new RangeError('sqrtPriceX96 is empty')
  try {
    const n = BigInt(t)
    if (n <= 0n) throw new RangeError('sqrtPriceX96 must be positive')
    return n
  } catch (e) {
    if (e instanceof RangeError) throw e
    throw new RangeError(`Invalid sqrtPriceX96: ${s}`)
  }
}

export function tryParseSqrtPriceX96(s: string | undefined): bigint | null {
  if (s === undefined) return null
  const t = s.trim()
  if (!t || t === '0' || t === '0x0') return null
  try {
    const n = BigInt(t)
    return n > 0n ? n : null
  } catch {
    return null
  }
}

/**
 * 将 ratio = numerator/denominator 格式化为十进制字符串，保留至多 `fractionDigits` 位小数（去尾部 0）。
 */
export function formatBigRatio(numerator: bigint, denominator: bigint, fractionDigits: number): string {
  if (denominator === 0n) return '0'
  if (numerator === 0n) return '0'
  const fd = Math.min(78, Math.max(0, Math.floor(fractionDigits)))
  const scale = TEN ** BigInt(fd)
  const neg = numerator < 0n
  const num = neg ? -numerator : numerator
  const scaled = (num * scale) / denominator
  let ip = scaled / scale
  let fp = scaled % scale
  if (neg) ip = -ip
  if (fd === 0) return ip.toString()
  let frac = fp.toString().padStart(fd, '0').replace(/0+$/, '')
  if (frac.length === 0) return ip.toString()
  return `${ip.toString()}.${frac}`
}

export type SqrtPriceX96TokenPrices = {
  /** 1 个 token0 值多少 token1（人类单位，含 decimals） */
  token1PerToken0: string
  /** 1 个 token1 值多少 token0 */
  token0PerToken1: string
}

/**
 * 与 `packages/uniswap-v3-subgraph/src/common/pricing.ts` 中 `sqrtPriceX96ToTokenPrices` 等价（纯 bigint，无 graph-ts）。
 *
 * - 原始关系：`(amount1/amount0)_raw = sqrtPriceX96² / 2^192`
 * - 人类价格：`token1PerToken0 = (amount1/10^d1)/(amount0/10^d0) = ratio_raw × 10^(d0-d1)`
 */
export function sqrtPriceX96ToTokenPrices(
  sqrtPriceX96: string | bigint,
  decimalsToken0: number,
  decimalsToken1: number,
  options?: { maxFractionDigits?: number },
): SqrtPriceX96TokenPrices {
  assertDecimals('decimalsToken0', decimalsToken0)
  assertDecimals('decimalsToken1', decimalsToken1)
  const maxFrac = options?.maxFractionDigits ?? 18

  const sqrt = parseSqrtPriceX96(sqrtPriceX96)
  const num = sqrt * sqrt
  if (num === 0n) {
    return { token1PerToken0: '0', token0PerToken1: '0' }
  }

  const d0 = BigInt(decimalsToken0)
  const d1 = BigInt(decimalsToken1)

  // token1PerToken0 = num * 10^d0 / (Q192 * 10^d1)
  const n1 = num * TEN ** d0
  const den1 = Q192 * TEN ** d1
  const token1PerToken0 = formatBigRatio(n1, den1, maxFrac)

  // token0PerToken1 = Q192 * 10^d1 / (num * 10^d0)
  const n0 = Q192 * TEN ** d1
  const den0 = num * TEN ** d0
  const token0PerToken1 = formatBigRatio(n0, den0, maxFrac)

  return { token1PerToken0, token0PerToken1 }
}

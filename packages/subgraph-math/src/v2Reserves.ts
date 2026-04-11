import { formatBigRatio } from './sqrtPriceX96.js'
import { formatPositiveFloatPlain } from './v4Display.js'

function assertDecimals(label: string, d: number): void {
  if (!Number.isInteger(d) || d < 0 || d > 255) {
    throw new RangeError(`${label}: decimals must be integer in [0, 255], got ${d}`)
  }
}

function toBigPositive(v: string | bigint): bigint {
  if (typeof v === 'bigint') {
    if (v <= 0n) throw new RangeError('reserve must be positive')
    return v
  }
  const t = v.trim()
  if (!t) throw new RangeError('reserve is empty')
  const n = BigInt(t)
  if (n <= 0n) throw new RangeError('reserve must be positive')
  return n
}

/**
 * Uniswap V2 `Pair` 上 `token0Price` / `token1Price`（与 subgraph 人类储备字段一致）。
 *
 * 对齐 `uniswap-v2-subgraph` `core.ts`：`token0Price = reserve0 / reserve1`，`token1Price = reserve1 / reserve0`
 *（储备已为按 decimals 缩放后的十进制量时）。
 *
 * 传入 **链上 raw 储备（wei）** 时，边际价比为：
 * - `token0Price` = `(reserve0 / 10^d0) / (reserve1 / 10^d1)` = `reserve0 × 10^d1 / (reserve1 × 10^d0)`
 * - `token1Price` 为上述倒数关系（由对称公式直接算，避免浮点）
 */
export function v2PairPricesFromRawReserves(
  reserve0: string | bigint,
  reserve1: string | bigint,
  decimals0: number,
  decimals1: number,
  options?: { maxFractionDigits?: number },
): { token0Price: string; token1Price: string } {
  assertDecimals('decimals0', decimals0)
  assertDecimals('decimals1', decimals1)
  const maxFrac = options?.maxFractionDigits ?? 18

  let r0: bigint
  let r1: bigint
  try {
    r0 = toBigPositive(reserve0)
    r1 = toBigPositive(reserve1)
  } catch {
    return { token0Price: '0', token1Price: '0' }
  }

  const TEN = 10n
  const d0 = BigInt(decimals0)
  const d1 = BigInt(decimals1)

  const nTp0 = r0 * TEN ** d1
  const denTp0 = r1 * TEN ** d0
  const token0Price = formatBigRatio(nTp0, denTp0, maxFrac)

  const nTp1 = r1 * TEN ** d0
  const denTp1 = r0 * TEN ** d1
  const token1Price = formatBigRatio(nTp1, denTp1, maxFrac)

  return { token0Price, token1Price }
}

/**
 * 储备为**人类十进制量**（与子图 `Pair.reserve0` / `PairDayData.reserve0` 一致，已由 `convertTokenToDecimal` 缩放）时的池价。
 *
 * `token0Price` = reserve0 / reserve1，`token1Price` = reserve1 / reserve0（与 v2 `core.ts` 一致）。使用 IEEE double，仅用于展示/历史 K 线兜底。
 */
export function v2PairPricesFromHumanDecimalReserves(
  reserve0: string | number,
  reserve1: string | number,
  options?: { maxFractionDigits?: number },
): { token0Price: string; token1Price: string } {
  const r0 = typeof reserve0 === 'number' ? reserve0 : parseFloat(String(reserve0).trim())
  const r1 = typeof reserve1 === 'number' ? reserve1 : parseFloat(String(reserve1).trim())
  const maxFrac = options?.maxFractionDigits ?? 18
  if (!Number.isFinite(r0) || !Number.isFinite(r1) || r0 <= 0 || r1 <= 0) {
    return { token0Price: '0', token1Price: '0' }
  }
  const tp0 = r0 / r1
  const tp1 = r1 / r0
  return {
    token0Price: formatPositiveFloatPlain(tp0, maxFrac),
    token1Price: formatPositiveFloatPlain(tp1, maxFrac),
  }
}

import { sqrtPriceX96ToTokenPrices } from './sqrtPriceX96.js'

/** 与 Uniswap v3 / v4 常用 tick 上下界一致（子图 `tickIdx` 为 i32 量级） */
export const UNISWAP_V3_MIN_TICK = -887272
export const UNISWAP_V3_MAX_TICK = 887272

const BASE_1_0001 = 1.0001

/**
 * 与 `uniswap-v4-subgraph` `utils/index.ts` 中 `fastExponentiation` 相同的求幂顺序（底为 IEEE double）。
 * 与链上索引器里 `graph-ts` BigDecimal 的十进制字符串可能末位有差异；适合前端展示与近似校验。
 */
export function fastExponentiationFloat(value: number, power: number): number {
  if (!Number.isFinite(value)) {
    throw new RangeError('value must be finite')
  }
  if (!Number.isInteger(power)) {
    throw new RangeError('power must be an integer')
  }
  if (power < 0) {
    const pos = fastExponentiationFloat(value, -power)
    if (pos === 0) {
      return Number.POSITIVE_INFINITY
    }
    return 1 / pos
  }
  if (power === 0) {
    return 1
  }
  if (power === 1) {
    return value
  }
  const halfPower = Math.floor(power / 2)
  const halfResult = fastExponentiationFloat(value, halfPower)
  let result = halfResult * halfResult
  if (power % 2 === 1) {
    result *= value
  }
  return result
}

function trimTrailingZeros(s: string): string {
  if (!s.includes('.')) {
    return s
  }
  return s.replace(/\.?0+$/, '')
}

/**
 * 将正有限数格式化为普通十进制字符串（尽量避免科学计数法），并截断到至多 `maxFractionDigits` 位小数。
 */
export function formatPositiveFloatPlain(n: number, maxFractionDigits: number): string {
  if (!Number.isFinite(n) || n <= 0) {
    return '0'
  }
  const fd = Math.min(78, Math.max(0, Math.floor(maxFractionDigits)))
  const useFd = Math.min(fd, 80)
  const s = trimTrailingZeros(n.toFixed(useFd))
  return s === '' ? '0' : s
}

function assertTokenDecimals(label: string, d: number): void {
  if (!Number.isInteger(d) || d < 0 || d > 255) {
    throw new RangeError(`${label}: decimals must be integer in [0, 255], got ${d}`)
  }
}

function parseTickIdxStrict(tick: string | number | bigint): number {
  if (typeof tick === 'number') {
    if (!Number.isInteger(tick)) {
      throw new RangeError('tickIdx must be an integer')
    }
    if (tick < UNISWAP_V3_MIN_TICK || tick > UNISWAP_V3_MAX_TICK) {
      throw new RangeError(`tickIdx out of range [${UNISWAP_V3_MIN_TICK}, ${UNISWAP_V3_MAX_TICK}]`)
    }
    return tick
  }
  const bi = typeof tick === 'bigint' ? tick : BigInt(String(tick).trim())
  if (bi < BigInt(UNISWAP_V3_MIN_TICK) || bi > BigInt(UNISWAP_V3_MAX_TICK)) {
    throw new RangeError(`tickIdx out of range [${UNISWAP_V3_MIN_TICK}, ${UNISWAP_V3_MAX_TICK}]`)
  }
  const n = Number(bi)
  if (!Number.isSafeInteger(n)) {
    throw new RangeError('tickIdx is not a safe integer')
  }
  return n
}

/**
 * 子图 `Pool.token0Price` / `token1Price`（由 `sqrtPrice` 推导），与 v4 `utils/pricing.sqrtPriceX96ToTokenPrices` 语义一致。
 *
 * - `token0Price`：token0 per token1（人类单位）
 * - `token1Price`：token1 per token0
 *
 * 若某侧为链上 native 占位地址，请在外层把 `decimalsToken0` / `decimalsToken1` 换成与子图一致的 native decimals（见 v4 `NativeTokenDetails`）。
 */
/**
 * 由 tick 推导与 {@link v4PoolHumanPricesFromSqrtPriceX96} 同语义的池子人类价（token0 per token1 / token1 per token0）。
 *
 * 使用 `1.0001^tick = (token1/token0)_raw` 与 `sqrtPriceX96ToTokenPrices` 相同的 decimals 缩放；底数为 IEEE double，
 * 与 {@link v4TickEntityPricesFromTickIdx} 一致，极端 tick 下与链上 sqrt 路径可能有舍入差。优先用 sqrt 分支时应用 {@link v4PoolHumanPricesFromSqrtPriceX96}。
 */
export function v4PoolHumanPricesFromTickIdx(
  tickIdx: string | number | bigint,
  decimalsToken0: number,
  decimalsToken1: number,
  options?: { maxFractionDigits?: number },
): { token0Price: string; token1Price: string } {
  assertTokenDecimals('decimalsToken0', decimalsToken0)
  assertTokenDecimals('decimalsToken1', decimalsToken1)
  const t = parseTickIdxStrict(tickIdx)
  const maxFrac = options?.maxFractionDigits ?? 18
  const R = fastExponentiationFloat(BASE_1_0001, t)
  const human1PerToken0 = R * Math.pow(10, decimalsToken0 - decimalsToken1)
  if (!Number.isFinite(human1PerToken0) || human1PerToken0 <= 0) {
    return { token0Price: '0', token1Price: '0' }
  }
  const human0PerToken1 = 1 / human1PerToken0
  return {
    token0Price: formatPositiveFloatPlain(human0PerToken1, maxFrac),
    token1Price: formatPositiveFloatPlain(human1PerToken0, maxFrac),
  }
}

export function v4PoolHumanPricesFromSqrtPriceX96(
  sqrtPriceX96: string | bigint,
  decimalsToken0: number,
  decimalsToken1: number,
  options?: { maxFractionDigits?: number },
): { token0Price: string; token1Price: string } {
  const { token0PerToken1, token1PerToken0 } = sqrtPriceX96ToTokenPrices(
    sqrtPriceX96,
    decimalsToken0,
    decimalsToken1,
    options,
  )
  return { token0Price: token0PerToken1, token1Price: token1PerToken0 }
}

export type V4TickEntityPrices = {
  /**
   * 子图 `Tick.price0`：`uniswap-v4-subgraph` `createTick` 中 `fastExponentiation(1.0001, tickIdx)`。
   * 注释约定为原始比 token1/token0（与 tick 几何定义一致）；字段名仍按 schema 为 `price0`。
   */
  price0: string
  /** 子图 `Tick.price1`：`1 / price0`（与 `safeDiv(ONE_BD, price0)` 一致） */
  price1: string
}

/**
 * 对齐 v4 子图 `Tick` 实体上的 `price0` / `price1`（`src/utils/tick.ts`）。
 *
 * **实现说明：** 使用与 `fastExponentiation` 相同的 double 求幂顺序；字符串可能与索引器 BigDecimal 在极高位或极低价位有舍入差。需要与链上 sqrt/tick 严格一致时应用 `sqrtPrice` + {@link v4PoolHumanPricesFromSqrtPriceX96} 或 v3-sdk `TickMath`。
 */
export function v4TickEntityPricesFromTickIdx(
  tickIdx: string | number | bigint,
  options?: { maxFractionDigits?: number },
): V4TickEntityPrices {
  const t = parseTickIdxStrict(tickIdx)
  const maxFrac = options?.maxFractionDigits ?? 18
  const price0Float = fastExponentiationFloat(BASE_1_0001, t)
  const price1Float = price0Float === 0 ? 0 : 1 / price0Float
  return {
    price0: formatPositiveFloatPlain(price0Float, maxFrac),
    price1: formatPositiveFloatPlain(price1Float, maxFrac),
  }
}

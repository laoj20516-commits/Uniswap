import { isValidSqrtPriceX96 } from './validation.js'
import { UNISWAP_V3_MIN_TICK, UNISWAP_V3_MAX_TICK, v4PoolHumanPricesFromSqrtPriceX96, v4PoolHumanPricesFromTickIdx } from './v4Display.js'
import {
  DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE,
  parseLooseFiniteNumber,
  stringPairToNumbers,
  subgraphDualPriceColumnsUsable,
} from './pricingRowCommon.js'

export { DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE } from './pricingRowCommon.js'

export type PoolHourDayPriceSnapshot = {
  token0Price?: unknown
  token1Price?: unknown
  sqrtPrice?: unknown
  tick?: unknown
}

export type ResolvePoolHourDayHumanPricesOptions = {
  /** 覆盖 {@link DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE} */
  minSubgraphPrice?: number
  maxFractionDigits?: number
}

function tryParseSubgraphTickIdx(raw: unknown): number | null {
  if (raw === undefined || raw === null) {
    return null
  }
  const s = String(raw).trim()
  if (!s) {
    return null
  }
  try {
    const bi = BigInt(s)
    if (bi < BigInt(UNISWAP_V3_MIN_TICK) || bi > BigInt(UNISWAP_V3_MAX_TICK)) {
      return null
    }
    const n = Number(bi)
    return Number.isSafeInteger(n) ? n : null
  } catch {
    return null
  }
}

/**
 * V3 / V4 子图 `poolHourDatas` / `poolDayDatas` 单行 → 与 schema 一致的人类 `token0Price` / `token1Price`（number，供 GraphQL Float）。
 *
 * 顺序：① 两价列均存在且均 > `minSubgraphPrice`；② 否则合法 `sqrtPrice` → bigint 路径；③ 否则合法 `tick`；④ 回退为解析后的子图价（可为 0）。
 */
export function resolvePoolHourDayHumanPricesFromSubgraphRow(
  row: PoolHourDayPriceSnapshot,
  decimalsToken0: number,
  decimalsToken1: number,
  options?: ResolvePoolHourDayHumanPricesOptions,
): { token0Price: number; token1Price: number } {
  const minP = options?.minSubgraphPrice ?? DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE
  const maxFrac = options?.maxFractionDigits ?? 18

  const t0Raw =
    row && typeof row === 'object' && 'token0Price' in row && row.token0Price !== undefined && row.token0Price !== null
      ? parseLooseFiniteNumber(row.token0Price)
      : NaN
  const t1Raw =
    row && typeof row === 'object' && 'token1Price' in row && row.token1Price !== undefined && row.token1Price !== null
      ? parseLooseFiniteNumber(row.token1Price)
      : NaN

  const t0 = Number.isFinite(t0Raw) ? t0Raw : 0
  const t1 = Number.isFinite(t1Raw) ? t1Raw : 0

  const rowObj = row && typeof row === 'object' ? row : {}
  if (subgraphDualPriceColumnsUsable(rowObj, t0, t1, minP)) {
    return { token0Price: t0, token1Price: t1 }
  }

  const sqrtRaw = row && typeof row === 'object' && 'sqrtPrice' in row ? row.sqrtPrice : undefined
  const sqrtStr =
    sqrtRaw !== undefined && sqrtRaw !== null && String(sqrtRaw).trim() !== '' ? String(sqrtRaw).trim() : ''

  if (sqrtStr && isValidSqrtPriceX96(sqrtStr)) {
    try {
      const { token0Price, token1Price } = v4PoolHumanPricesFromSqrtPriceX96(sqrtStr, decimalsToken0, decimalsToken1, {
        maxFractionDigits: maxFrac,
      })
      return stringPairToNumbers(token0Price, token1Price)
    } catch {
      // fall through
    }
  }

  const tickN = tryParseSubgraphTickIdx(row && typeof row === 'object' && 'tick' in row ? row.tick : undefined)
  if (tickN !== null) {
    try {
      const { token0Price, token1Price } = v4PoolHumanPricesFromTickIdx(tickN, decimalsToken0, decimalsToken1, {
        maxFractionDigits: maxFrac,
      })
      return stringPairToNumbers(token0Price, token1Price)
    } catch {
      // fall through
    }
  }

  return { token0Price: t0, token1Price: t1 }
}

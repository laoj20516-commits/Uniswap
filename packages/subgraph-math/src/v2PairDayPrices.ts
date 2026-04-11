import {
  DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE,
  parseLooseFiniteNumber,
  stringPairToNumbers,
  subgraphDualPriceColumnsUsable,
} from './pricingRowCommon.js'
import { v2PairPricesFromHumanDecimalReserves } from './v2Reserves.js'

export type V2PairDayPriceSnapshot = {
  token0Price?: unknown
  token1Price?: unknown
  reserve0?: unknown
  reserve1?: unknown
}

export type ResolveV2PairDayHumanPricesOptions = {
  minSubgraphPrice?: number
  maxFractionDigits?: number
}

/**
 * V2 子图 `pairDayDatas` 单行 → `TimestampedPoolPrice` 用的 `token0Price` / `token1Price`（number）。
 *
 * 顺序：① 两价列均存在且均 > `minSubgraphPrice`；② 否则 `reserve0`/`reserve1`（人类十进制储备）→ {@link v2PairPricesFromHumanDecimalReserves}；③ 回退解析后的价列（可为 0）。
 */
export function resolveV2PairDayHumanPricesFromSubgraphRow(
  row: V2PairDayPriceSnapshot,
  options?: ResolveV2PairDayHumanPricesOptions,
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

  const res0 = row && typeof row === 'object' && 'reserve0' in row ? row.reserve0 : undefined
  const res1 = row && typeof row === 'object' && 'reserve1' in row ? row.reserve1 : undefined
  if (res0 !== undefined && res0 !== null && res1 !== undefined && res1 !== null) {
    const r0In: string | number =
      typeof res0 === 'string' || typeof res0 === 'number' ? res0 : typeof res0 === 'bigint' ? res0.toString() : String(res0)
    const r1In: string | number =
      typeof res1 === 'string' || typeof res1 === 'number' ? res1 : typeof res1 === 'bigint' ? res1.toString() : String(res1)
    const { token0Price, token1Price } = v2PairPricesFromHumanDecimalReserves(r0In, r1In, { maxFractionDigits: maxFrac })
    const nums = stringPairToNumbers(token0Price, token1Price)
    if (nums.token0Price > 0 && nums.token1Price > 0) {
      return nums
    }
  }

  return { token0Price: t0, token1Price: t1 }
}

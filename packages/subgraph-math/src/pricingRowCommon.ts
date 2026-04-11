/** 子图价列默认可信下限（resolver 可传入更大值覆盖，如 1e-6） */
export const DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE = 1e-12

export function parseLooseFiniteNumber(v: unknown): number {
  if (v === undefined || v === null) {
    return NaN
  }
  if (typeof v === 'number') {
    return Number.isFinite(v) ? v : NaN
  }
  const n = parseFloat(String(v).trim())
  return Number.isFinite(n) ? n : NaN
}

export function priceColumnPresent(row: object, key: 'token0Price' | 'token1Price'): boolean {
  const o = row as Record<string, unknown>
  return key in o && o[key] !== undefined && o[key] !== null
}

export function subgraphDualPriceColumnsUsable(row: object, t0: number, t1: number, minP: number): boolean {
  if (!row || typeof row !== 'object') {
    return false
  }
  if (!priceColumnPresent(row, 'token0Price') || !priceColumnPresent(row, 'token1Price')) {
    return false
  }
  return Number.isFinite(t0) && Number.isFinite(t1) && t0 > minP && t1 > minP
}

export function stringPairToNumbers(token0Price: string, token1Price: string): { token0Price: number; token1Price: number } {
  const a = parseFloat(token0Price)
  const b = parseFloat(token1Price)
  return {
    token0Price: Number.isFinite(a) ? a : 0,
    token1Price: Number.isFinite(b) ? b : 0,
  }
}

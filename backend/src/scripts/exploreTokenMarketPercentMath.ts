/**
 * Explore / local token 涨跌幅相关的纯函数（供 enrichLocalTokensMarketFromSources、consolidate、单测共用）
 */

export type HistPricePoint = { timestamp?: number; price?: number }

export function pctChangeBetweenPrices(newer: number, older: number): number | null {
  if (!Number.isFinite(newer) || !Number.isFinite(older) || older <= 0) {return null}
  const pct = ((newer - older) / older) * 100
  return Number.isFinite(pct) ? pct : null
}

/** 涨跌幅：缺失或非有限数才补（0% 视为已填） */
export function needsFillPercentField(market: Record<string, unknown>, field: string): boolean {
  const cur = market[field]
  if (cur == null) {return true}
  if (typeof cur === 'object' && 'value' in cur) {
    const v = (cur as { value: unknown }).value
    if (v == null) {return true}
    if (typeof v === 'number') {return !Number.isFinite(v)}
    if (typeof v === 'string') {
      const n = parseFloat(v)
      return !Number.isFinite(n)
    }
    return true
  }
  return true
}

export function needsFillTopLevelNumberField(token: Record<string, unknown>, key: string): boolean {
  const v = token[key]
  if (v == null) {return true}
  if (typeof v === 'number') {return !Number.isFinite(v)}
  return true
}

export function percentChangeFromHistoricalWindow(
  hist: Record<string, Record<string, HistPricePoint[]>> | null,
  chainId: number,
  addressLower: string,
  windowSec: number
): number | null {
  if (!hist) {return null}
  const series = hist[String(chainId)]?.[addressLower]
  if (!Array.isArray(series) || series.length < 2) {return null}
  const sorted = [...series]
    .filter(
      (p): p is HistPricePoint & { timestamp: number; price: number } =>
        p != null &&
        typeof p === 'object' &&
        typeof p.timestamp === 'number' &&
        typeof p.price === 'number' &&
        Number.isFinite(p.timestamp) &&
        Number.isFinite(p.price) &&
        p.price > 0
    )
    .sort((a, b) => a.timestamp - b.timestamp)
  if (sorted.length < 2) {return null}
  const last = sorted[sorted.length - 1]
  const latestTs = last.timestamp
  const latestPr = last.price
  const targetTs = latestTs - windowSec
  let refPrice: number | null = null
  for (let i = sorted.length - 2; i >= 0; i--) {
    if (sorted[i].timestamp <= targetTs) {
      refPrice = sorted[i].price
      break
    }
  }
  if (refPrice == null || refPrice <= 0) {return null}
  return pctChangeBetweenPrices(latestPr, refPrice)
}

/** 仅当相邻两点间隔 ≤2h 时用其推算 1h 涨跌幅（避免日级序列误当 1h） */
export function percentChange1hFromGranularHistorical(
  hist: Record<string, Record<string, HistPricePoint[]>> | null,
  chainId: number,
  addressLower: string
): number | null {
  if (!hist) {return null}
  const series = hist[String(chainId)]?.[addressLower]
  if (!Array.isArray(series) || series.length < 2) {return null}
  const sorted = [...series]
    .filter(
      (p): p is HistPricePoint & { timestamp: number; price: number } =>
        p != null &&
        typeof p === 'object' &&
        typeof p.timestamp === 'number' &&
        typeof p.price === 'number' &&
        Number.isFinite(p.timestamp) &&
        Number.isFinite(p.price) &&
        p.price > 0
    )
    .sort((a, b) => a.timestamp - b.timestamp)
  if (sorted.length < 2) {return null}
  const last = sorted[sorted.length - 1]
  const prev = sorted[sorted.length - 2]
  const dt = last.timestamp - prev.timestamp
  if (dt <= 0 || dt > 7200) {return null}
  return pctChangeBetweenPrices(last.price, prev.price)
}

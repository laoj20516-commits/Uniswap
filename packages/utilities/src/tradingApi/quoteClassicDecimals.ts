/**
 * Classic quote decimals for limit `limitPrice` / `midPriceFormatted` (shared web + backend).
 * Route shape: `ClassicRouteGrid` from `classicQuoteAlignment`.
 */
import type { ClassicRouteGrid } from 'utilities/src/tradingApi/classicQuoteAlignment.js'

function parsePoolTokenDecimals(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === null) {
    return undefined
  }
  const n = parseInt(String(raw), 10)
  if (!Number.isFinite(n) || n < 0 || n > 255) {
    return undefined
  }
  return n
}

function parseLimitDecimals(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === '') {
    return fallback
  }
  const n = parseInt(String(raw), 10)
  if (!Number.isFinite(n) || n < 0 || n > 255) {
    return fallback
  }
  return n
}

export type ClassicQuoteDecimalsSource = {
  amountDecimals?: string
  quoteDecimals?: string
  route?: ClassicRouteGrid
}

/**
 * `buildRouteAndQuote` / SOR classic 的 `quote` raw 对应代币精度：
 * EXACT_INPUT → 末跳 `tokenOut`；EXACT_OUTPUT → 首跳 `tokenIn`。
 */
export function quoteDecimalsFromRouteHops(
  route: ClassicRouteGrid,
  isExactInput: boolean,
): number | undefined {
  const seg = route?.[0]
  if (!seg?.length) {
    return undefined
  }
  if (isExactInput) {
    const last = seg[seg.length - 1]
    return parsePoolTokenDecimals(last?.tokenOut?.decimals)
  }
  const first = seg[0]
  return parsePoolTokenDecimals(first?.tokenIn?.decimals)
}

/**
 * Classic `amountDecimals` / `quoteDecimals` + 路由 hop 对齐。
 * 仅用于从 SOR/URA classic 的 **amount/quote 固定腿轴** 计算整数 `limitPrice`；
 * **不要**用于 `midPriceFormatted`（展示 mid 用 tokenIn/tokenOut → `computeLimitMarketMidStrings`）。
 */
export function resolveClassicQuoteDecimalsForLimitPrice(
  classic: ClassicQuoteDecimalsSource,
  tradeType: 'EXACT_INPUT' | 'EXACT_OUTPUT',
  tokenInDecimalsFallback: number,
  tokenOutDecimalsFallback: number,
): { dIn: number; dOut: number } {
  const isExactInput = tradeType === 'EXACT_INPUT'
  const hopDec = quoteDecimalsFromRouteHops(classic.route ?? [], isExactInput)
  const dIn = parseLimitDecimals(
    classic.amountDecimals,
    isExactInput ? tokenInDecimalsFallback : tokenOutDecimalsFallback,
  )
  let dOut = parseLimitDecimals(
    classic.quoteDecimals,
    isExactInput ? tokenOutDecimalsFallback : tokenInDecimalsFallback,
  )
  if (hopDec != null) {
    if (isExactInput) {
      dOut = hopDec
    } else {
      // EXACT_OUTPUT: quote raw 为 tokenIn；优先 classic.quoteDecimals（与 getTokenInfo 一致），勿用 SOR hop 误标 18（如 WBTC）。
      const dInFromMeta = parseLimitDecimals(classic.quoteDecimals, tokenInDecimalsFallback)
      const dOutFromMeta = parseLimitDecimals(classic.amountDecimals, tokenOutDecimalsFallback)
      if (classic.quoteDecimals !== undefined && classic.quoteDecimals !== '') {
        return { dIn: dInFromMeta, dOut: dOutFromMeta }
      }
      return { dIn: hopDec, dOut: dOutFromMeta }
    }
  }
  return { dIn, dOut }
}

/**
 * Production-aligned Token chart warmup catalog (apps/web TokenPrice / tokenCharts.graphql).
 * Targets wrapped native, spot stablecoins, and high-traffic TDP tokens per chain.
 */

import {
  ERC20_ADDRESSES,
  STABLECOIN_ADDRESSES,
  getWrappedNativeAddressByChain,
} from '../../constants/chainAddresses.js'
import { Chain } from '../../types/chain.js'
import { HistoryDuration } from '../../types/graphql.js'

/** Durations aligned with frontend TDP charts and cacheWarmup token chart warmup. */
export const TOKEN_CHART_WARMUP_DURATIONS: readonly HistoryDuration[] = [
  HistoryDuration.Day,
  HistoryDuration.Week,
  HistoryDuration.Month,
] as const

/** Startup-critical subset (DAY is the default chart range in logs / TDP). */
export const TOKEN_CHART_CRITICAL_WARMUP_DURATIONS: readonly HistoryDuration[] = [
  HistoryDuration.Day,
] as const

export type TokenChartWarmupTarget = {
  chain: Chain
  address: string
  symbol?: string
}

/** Official interface TokenPrice serves cbBTC on Base, not legacy WBTC_BASE (gateway probe). */
export const OFFICIAL_UPSTREAM_CBBTC_BASE_ADDRESS =
  '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf' as const

/**
 * Catalog symbols with no TokenPrice rows on the official gateway (`token: null`).
 * Keep in sync with `yarn workspace backend probe:upstream-token-price` when upstream coverage changes.
 */
const OFFICIAL_UPSTREAM_CHART_SKIP_SYMBOLS: Partial<Record<Chain, ReadonlySet<string>>> = {
  [Chain.Optimism]: new Set(['UNI']),
  [Chain.Avalanche]: new Set(['USDT_AVALANCHE']),
  [Chain.Base]: new Set(['WBTC_BASE']),
  [Chain.Solana]: new Set(['USDC_SOLANA', 'USDC']),
}

/** Extra chart targets the official gateway serves but local ERC20 maps omit or replace. */
const OFFICIAL_UPSTREAM_CHART_EXTRA_TARGETS: Partial<
  Record<Chain, ReadonlyArray<{ address: string; symbol: string }>>
> = {
  [Chain.Base]: [{ address: OFFICIAL_UPSTREAM_CBBTC_BASE_ADDRESS, symbol: 'cbBTC' }],
}

export function shouldSkipOfficialUpstreamChartTarget(chain: Chain, symbol?: string): boolean {
  if (!symbol) {
    return false
  }
  const skip = OFFICIAL_UPSTREAM_CHART_SKIP_SYMBOLS[chain]
  return skip?.has(symbol) === true
}

const CURATED_SYMBOL_RE =
  /^(USDC|USDT|DAI|USDP|FRAX|LUSD|WETH|WBTC|CBBTC|UNI|LINK|AAVE|MKR|ARB|OP|POL|MATIC|WMATIC|BNB|WBNB|AVAX|WAVAX|SOL|WSOL)/i

export function isCuratedChartSymbol(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase()
  if (!upper) {
    return false
  }
  if (CURATED_SYMBOL_RE.test(upper)) {
    return true
  }
  return upper.includes('USDC') || upper.includes('WETH') || upper.includes('WBTC')
}

function normalizeChartAddress(chain: Chain, address: string): string {
  const trimmed = address.trim()
  return chain === Chain.Solana ? trimmed : trimmed.toLowerCase()
}

/**
 * Curated chart tokens for a chain (wrapped native + stablecoins + Explore/TDP ERC20).
 */
export function getTokenChartWarmupTargets(chain: Chain, maxTokens = 40): TokenChartWarmupTarget[] {
  const seen = new Set<string>()
  const out: TokenChartWarmupTarget[] = []

  const push = (address: string, symbol?: string): void => {
    if (!address || out.length >= maxTokens) {
      return
    }
    if (shouldSkipOfficialUpstreamChartTarget(chain, symbol)) {
      return
    }
    const norm = normalizeChartAddress(chain, address)
    const key = `${chain}:${norm}`
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    out.push({ chain, address: norm, symbol })
  }

  const wrapped = getWrappedNativeAddressByChain(chain)
  if (wrapped) {
    push(wrapped, chain === Chain.Solana ? 'WSOL' : 'WETH')
  }

  const stables = STABLECOIN_ADDRESSES[chain]
  if (stables) {
    for (const [symbol, address] of Object.entries(stables)) {
      if (out.length >= maxTokens) {
        break
      }
      push(address, symbol)
    }
  }

  const erc20 = ERC20_ADDRESSES[chain]
  if (erc20) {
    for (const [symbol, address] of Object.entries(erc20)) {
      if (out.length >= maxTokens) {
        break
      }
      if (!isCuratedChartSymbol(symbol)) {
        continue
      }
      push(address, symbol)
    }
  }

  const extras = OFFICIAL_UPSTREAM_CHART_EXTRA_TARGETS[chain]
  if (extras) {
    for (const extra of extras) {
      if (out.length >= maxTokens) {
        break
      }
      push(extra.address, extra.symbol)
    }
  }

  return out
}

/** Catalog first, then supplemental pool/local tokens, deduped. */
export function mergeTokenChartWarmupTargets(
  catalog: TokenChartWarmupTarget[],
  supplemental: Array<{ chain: Chain; address: string }>,
  maxTokens: number,
): TokenChartWarmupTarget[] {
  const seen = new Set<string>()
  const out: TokenChartWarmupTarget[] = []
  const push = (chain: Chain, address: string, symbol?: string): void => {
    if (!address || out.length >= maxTokens) {
      return
    }
    const norm = chain === Chain.Solana ? address.trim() : address.trim().toLowerCase()
    if (!norm && chain !== Chain.Solana) {
      return
    }
    const key = `${chain}:${norm}`
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    out.push({ chain, address: norm, symbol })
  }

  for (const t of catalog) {
    push(t.chain, t.address, t.symbol)
  }
  for (const t of supplemental) {
    push(t.chain, t.address)
  }
  return out
}

import { USDT_UNICHAIN } from 'uniswap/src/constants/tokens'
import { getAddress, isAddress } from 'viem'

/**
 * Structure must match Statsig Dynamic Config `quick_select_excluded_tokens` → `excludedTokens`.
 */
export type QuickSelectExcludedTokenItem = {
  chainId: number
  address: string
}

export type QuickSelectExcludedTokensValType = QuickSelectExcludedTokenItem[]

/**
 * WEB-6284: USDT on Unichain excluded from Token Selector quick-select at launch (insufficient liquidity).
 * Single source for frontend defaults and backend Statsig proxy (`gatingConfigs.ts`).
 */
export const DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS: QuickSelectExcludedTokenItem[] = [
  {
    chainId: USDT_UNICHAIN.chainId,
    address: USDT_UNICHAIN.address,
  },
]

/**
 * Sanitize Statsig / env `excludedTokens` payloads: valid checksummed addresses only, dedupe by chainId+address.
 * Empty array is valid (remote intentionally re-enables quick-select for all listed tokens).
 */
export function normalizeQuickSelectExcludedTokens(raw: unknown): QuickSelectExcludedTokenItem[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS
  }

  const out: QuickSelectExcludedTokenItem[] = []
  const seen = new Set<string>()

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) {
      continue
    }
    const chainId = (item as QuickSelectExcludedTokenItem).chainId
    const address = (item as QuickSelectExcludedTokenItem).address
    if (typeof chainId !== 'number' || !Number.isFinite(chainId)) {
      continue
    }
    if (typeof address !== 'string' || !isAddress(address)) {
      continue
    }
    const normalizedAddress = getAddress(address)
    const key = `${chainId}:${normalizedAddress.toLowerCase()}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    out.push({ chainId, address: normalizedAddress })
  }

  return out
}

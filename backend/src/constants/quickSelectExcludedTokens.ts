/**
 * WEB-6284 — keep in sync with packages/uniswap/src/features/gating/quickSelectExcludedTokens.ts
 * and packages/uniswap/src/constants/tokens.ts (USDT_UNICHAIN).
 */
import { getAddress, isAddress } from 'viem'

export type QuickSelectExcludedTokenItem = {
  chainId: number
  address: string
}

/** Unichain (130) USDT — excluded from Token Selector quick-select at launch. */
export const DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS: QuickSelectExcludedTokenItem[] = [
  {
    chainId: 130,
    address: getAddress('0x588CE4F028D8E7B53B687865D6A67B3A54C75518'),
  },
]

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

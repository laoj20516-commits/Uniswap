import { USDT_UNICHAIN } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS,
  normalizeQuickSelectExcludedTokens,
} from 'uniswap/src/features/gating/quickSelectExcludedTokens'

describe('quickSelectExcludedTokens (WEB-6284)', () => {
  it('DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS should reference USDT_UNICHAIN', () => {
    expect(DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS).toEqual([
      {
        chainId: UniverseChainId.Unichain,
        address: USDT_UNICHAIN.address,
      },
    ])
  })

  describe('normalizeQuickSelectExcludedTokens', () => {
    it('should fall back to default when payload is not an array', () => {
      expect(normalizeQuickSelectExcludedTokens(null)).toEqual(DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS)
    })

    it('should drop invalid entries, dedupe, and checksum valid addresses', () => {
      const result = normalizeQuickSelectExcludedTokens([
        {
          chainId: UniverseChainId.Unichain,
          address: '0x588ce4f028d8e7b53b687865d6a67b3a54c75518',
        },
        { chainId: UniverseChainId.Unichain, address: 'not-an-address' },
        { chainId: UniverseChainId.Unichain, address: USDT_UNICHAIN.address },
      ])
      expect(result).toHaveLength(1)
      expect(result[0]?.chainId).toBe(UniverseChainId.Unichain)
      expect(result[0]?.address).toBe(USDT_UNICHAIN.address)
    })

    it('should allow empty array (remote re-enable quick-select)', () => {
      expect(normalizeQuickSelectExcludedTokens([])).toEqual([])
    })
  })
})

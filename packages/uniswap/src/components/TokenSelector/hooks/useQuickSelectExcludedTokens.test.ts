import { isTokenExcludedFromQuickSelect } from 'uniswap/src/components/TokenSelector/hooks/useQuickSelectExcludedTokens'
import { USDT_UNICHAIN } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS } from 'uniswap/src/features/gating/configs'
import type { QuickSelectExcludedTokenItem } from 'uniswap/src/features/gating/quickSelectExcludedTokens'
import { isQuickSelectExcludedTokensValType } from 'uniswap/src/features/gating/typeGuards'

describe('WEB-6284 quick-select excluded tokens', () => {
  describe('DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS', () => {
    it('should match Unichain + USDT_UNICHAIN', () => {
      expect(DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS).toEqual([
        {
          chainId: UniverseChainId.Unichain,
          address: USDT_UNICHAIN.address,
        },
      ])
    })
  })

  describe('isQuickSelectExcludedTokensValType', () => {
    it('should accept valid remote-config payloads', () => {
      const payload: unknown = DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS
      expect(isQuickSelectExcludedTokensValType(payload)).toBe(true)
    })

    it('should reject invalid addresses (runtime hardening)', () => {
      const bad: unknown = [{ chainId: UniverseChainId.Unichain, address: 'not-an-address' }]
      expect(isQuickSelectExcludedTokensValType(bad)).toBe(false)
    })
  })

  describe('isTokenExcludedFromQuickSelect', () => {
    const list: QuickSelectExcludedTokenItem[] = DEFAULT_QUICK_SELECT_EXCLUDED_TOKENS

    it('should match checksum-insensitive address on Unichain', () => {
      expect(
        isTokenExcludedFromQuickSelect(
          UniverseChainId.Unichain,
          '0x588CE4F028D8E7B53B687865D6A67B3A54C75518',
          list,
        ),
      ).toBe(true)
    })

    it('should not match the same address on a different chain', () => {
      expect(
        isTokenExcludedFromQuickSelect(
          UniverseChainId.Mainnet,
          '0x588ce4f028d8e7b53b687865d6a67b3a54c75518',
          list,
        ),
      ).toBe(false)
    })

    it('should return false when address is missing', () => {
      expect(isTokenExcludedFromQuickSelect(UniverseChainId.Unichain, undefined, list)).toBe(false)
    })
  })
})

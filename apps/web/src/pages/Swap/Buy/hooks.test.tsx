import { fallbackCurrencyInfo } from 'pages/Swap/Buy/hooks'

/**
 * Buy hooks `useMeldFiatCurrencyInfo` / `useFiatOnRampSupportedTokens` hit RTK + live FOR endpoints.
 * Production contract: always pass `rampDirection: RampDirection.ONRAMP` (see `FOR_API_CONTRACT.md` §3–4),
 * implemented in `hooks.ts`. Integration coverage belongs with gateway/e2e; this file asserts stable exports.
 */
describe('pages/Swap/Buy/hooks', () => {
  describe('fallbackCurrencyInfo', () => {
    it('should expose stable USD fallback metadata for Buy UI', () => {
      expect(fallbackCurrencyInfo.code).toBe('USD')
      expect(fallbackCurrencyInfo.shortName).toBe('USD')
      expect(fallbackCurrencyInfo.symbol).toBe('$')
    })
  })
})

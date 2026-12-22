import { Token } from '@uniswap/sdk-core'
import { ZERO_ADDRESS } from 'constants/misc'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { getTokenPageTitle, isNativeTokenUrlParam } from 'pages/TokenDetails/utils'
import i18n from 'uniswap/src/i18n'

describe('pages/TokenDetails/util', () => {
  describe('isNativeTokenUrlParam', () => {
    it('should be true for NATIVE and DEFAULT_NATIVE_ADDRESS', () => {
      expect(isNativeTokenUrlParam(NATIVE_CHAIN_ID)).toBe(true)
      expect(isNativeTokenUrlParam(DEFAULT_NATIVE_ADDRESS)).toBe(true)
      expect(isNativeTokenUrlParam(DEFAULT_NATIVE_ADDRESS.toUpperCase())).toBe(true)
    })

    it('should be false for WETH', () => {
      expect(isNativeTokenUrlParam('0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2')).toBe(false)
    })
  })

  describe('getTokenPageTitle', () => {
    it('should return the correct title when tokenName and tokenSymbol are undefined', () => {
      const result = getTokenPageTitle(i18n.t, new Token(1, ZERO_ADDRESS, 18))
      expect(result).toBe('Buy and sell on Uniswap')
    })

    it('should return the correct title when only tokenName is defined', () => {
      const result = getTokenPageTitle(
        i18n.t,
        new Token(1, ZERO_ADDRESS, 18, undefined, 'Baby Doge Token'),
      )
      expect(result).toBe('Baby Doge Token: Buy and sell on Uniswap')
    })

    it('should return the correct title when only tokenSymbol is defined', () => {
      const result = getTokenPageTitle(i18n.t, new Token(1, ZERO_ADDRESS, 18, 'BDT', undefined))
      expect(result).toBe('BDT: Buy and sell on Uniswap')
    })

    it('should return the correct title when tokenName and tokenSymbol are defined', () => {
      const result = getTokenPageTitle(
        i18n.t,
        new Token(1, ZERO_ADDRESS, 18, 'BDT', 'Baby Doge Token'),
      )
      expect(result).toBe('Baby Doge Token (BDT): Buy and sell on Uniswap')
    })
  })
})

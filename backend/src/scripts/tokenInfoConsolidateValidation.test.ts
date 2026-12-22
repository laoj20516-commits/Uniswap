import { describe, expect, it } from '@jest/globals'
import {
  classifyTokenInfoFieldReject,
  isSpamLikeTokenMetadata,
  normalizeTokenInfoFields,
  resolveNonCompliantTokenMetadata,
} from './tokenInfoConsolidateValidation.js'

describe('tokenInfoConsolidateValidation', () => {
  it('should accept standard TokenInfo symbol/name', () => {
    expect(classifyTokenInfoFieldReject('USD Coin', 'USDC')).toBeNull()
    expect(classifyTokenInfoFieldReject('USD//C', 'USDC')).toBeNull()
  })

  it('should reject colon in symbol and normalize to hyphen', () => {
    expect(classifyTokenInfoFieldReject('RootKit [Wrapped ETH]', 'RK:ETH')).toBe('invalid_symbol')
    expect(normalizeTokenInfoFields('RK:ETH', 'RootKit [Wrapped ETH]')).toEqual({
      symbol: 'RK-ETH',
      name: 'RootKit [Wrapped ETH]',
    })
  })

  it('should normalize curly apostrophe in name', () => {
    const badName = 'USDM - Missed Token\u2019s USD'
    expect(classifyTokenInfoFieldReject(badName, 'USDM')).toBe('invalid_name')
    expect(normalizeTokenInfoFields('USDM', badName)).toEqual({
      symbol: 'USDM',
      name: "USDM - Missed Token's USD",
    })
  })

  it('should normalize hash and underscore metadata', () => {
    expect(normalizeTokenInfoFields('JOOS#3', 'JOOS CreatorShare #3')).toEqual({
      symbol: 'JOOS3',
      name: 'JOOS CreatorShare 3',
    })
    expect(normalizeTokenInfoFields('W3T_01', 'W3_test')).toEqual({
      symbol: 'W3T01',
      name: 'W3_test',
    })
  })

  it('should flag spam-like metadata', () => {
    expect(isSpamLikeTokenMetadata('USD0 [www.usual.finance]', '!')).toBe(true)
    expect(isSpamLikeTokenMetadata('Claim: https://aerodrome.supply', '!     AERO')).toBe(true)
    expect(isSpamLikeTokenMetadata('https://wincoin.win/', '999 MATIC')).toBe(true)
    expect(isSpamLikeTokenMetadata('СURIOSITY', 'Сuriosity')).toBe(true)
    expect(isSpamLikeTokenMetadata('川普', '四川普通话')).toBe(true)
  })

  it('should remove spam and normalize fixable rows via resolveNonCompliantTokenMetadata', () => {
    expect(resolveNonCompliantTokenMetadata('USD0 [www.usual.finance]', '!')).toEqual({
      action: 'remove',
      reason: 'spam_metadata',
    })
    expect(resolveNonCompliantTokenMetadata('RK:ETH', 'RootKit [Wrapped ETH]')).toEqual({
      action: 'normalize',
      symbol: 'RK-ETH',
      name: 'RootKit [Wrapped ETH]',
    })
    expect(
      resolveNonCompliantTokenMetadata('RK:ETH', 'RootKit [Wrapped ETH]', {
        officialMetadata: { symbol: 'USDC', name: 'USD Coin' },
      }),
    ).toEqual({
      action: 'resolve_official',
      symbol: 'USDC',
      name: 'USD Coin',
    })
  })
})

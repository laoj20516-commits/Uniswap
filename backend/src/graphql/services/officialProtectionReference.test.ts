import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/graphql.js'
import {
  getOfficialReferenceProtectionInfo,
  officialVerifiedDefaultBlockaidFees,
} from './officialProtectionReference.js'

describe('officialProtectionReference', () => {
  it('should return BENIGN protection for mainnet USDC', () => {
    const info = getOfficialReferenceProtectionInfo(
      Chain.Ethereum,
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )
    expect(info?.result).toBe('BENIGN')
    expect(info?.blockaidFees).toEqual({ buy: 0, sell: 0 })
  })

  it('should return null for unknown address', () => {
    expect(
      getOfficialReferenceProtectionInfo(
        Chain.Ethereum,
        '0x0000000000000000000000000000000000000001',
      ),
    ).toBeNull()
  })

  it('should expose verified default blockaidFees template', () => {
    expect(officialVerifiedDefaultBlockaidFees()).toEqual({ buy: 0, sell: 0 })
  })
})

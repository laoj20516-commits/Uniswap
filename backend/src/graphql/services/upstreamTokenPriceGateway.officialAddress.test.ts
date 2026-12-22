/**
 * Lock official interface `TokenPrice` variable semantics (aligned with currencyIdToGraphQLAddress).
 */
import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/graphql.js'
import { officialInterfaceTokenPriceAddress } from './upstreamTokenPriceGateway.js'

const POLYGON_NATIVE = '0x0000000000000000000000000000000000001010'
const POLYGON_WPOL = '0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270'

describe('officialInterfaceTokenPriceAddress', () => {
  it('should return null for empty / native placeholders on Ethereum', () => {
    expect(officialInterfaceTokenPriceAddress(Chain.Ethereum, '')).toBeNull()
    expect(officialInterfaceTokenPriceAddress(Chain.Ethereum, '   ')).toBeNull()
    expect(officialInterfaceTokenPriceAddress(Chain.Ethereum, 'NATIVE')).toBeNull()
    expect(
      officialInterfaceTokenPriceAddress(
        Chain.Ethereum,
        '0x0000000000000000000000000000000000000000',
      ),
    ).toBeNull()
  })

  it('should return null for wrapped ETH (WETH) on Ethereum — matches TDP native query', () => {
    expect(
      officialInterfaceTokenPriceAddress(
        Chain.Ethereum,
        '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      ),
    ).toBeNull()
    expect(
      officialInterfaceTokenPriceAddress(
        Chain.Ethereum,
        '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
      ),
    ).toBeNull()
  })

  it('should return explicit native and wrapped addresses on Polygon (not null)', () => {
    expect(officialInterfaceTokenPriceAddress(Chain.Polygon, POLYGON_NATIVE)).toBe(POLYGON_NATIVE)
    expect(officialInterfaceTokenPriceAddress(Chain.Polygon, POLYGON_WPOL)).toBe(POLYGON_WPOL)
  })

  it('should return lowercase contract address for non-native ERC-20', () => {
    expect(
      officialInterfaceTokenPriceAddress(
        Chain.Ethereum,
        '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      ),
    ).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })
})

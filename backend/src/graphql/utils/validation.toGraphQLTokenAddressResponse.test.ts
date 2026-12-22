import { describe, expect, it } from '@jest/globals'
import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { Chain } from '../../types/graphql.js'
import { toGraphQLTokenAddressResponse } from './validation.js'

describe('toGraphQLTokenAddressResponse', () => {
  it('should return null for native placeholders and NATIVE standard', () => {
    expect(toGraphQLTokenAddressResponse(Chain.Ethereum, null)).toBe(null)
    expect(toGraphQLTokenAddressResponse(Chain.Ethereum, DEFAULT_NATIVE_ADDRESS)).toBe(null)
    expect(
      toGraphQLTokenAddressResponse(
        Chain.Ethereum,
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        'ERC20',
      ),
    ).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    expect(toGraphQLTokenAddressResponse(Chain.Ethereum, DEFAULT_NATIVE_ADDRESS, 'NATIVE')).toBe(
      null,
    )
  })
})

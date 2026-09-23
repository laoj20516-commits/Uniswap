import { Token } from '@uniswap/sdk-core'
import { DAI, USDC } from 'uniswap/src/test/fixtures'
import { lookupPermissionedSwapPair } from 'features/Liquidity/Create/hooks/usePermissionedSwapPair'
import { findPermissionedToken } from 'uniswap/src/data/permissionedTokens/registry'

const BUIDL = new Token(
  1,
  '0x7712c34205737192402172409a8F7ccef8aA2AEc',
  6,
  'BUIDL',
  'BlackRock USD Institutional Digital Liquidity Fund',
)

describe('findPermissionedToken', () => {
  it('should match BUIDL on mainnet regardless of address casing', () => {
    expect(findPermissionedToken(1, BUIDL.address.toUpperCase())?.symbol).toBe('BUIDL')
  })

  it('should not match BUIDL on another chain', () => {
    expect(findPermissionedToken(8453, BUIDL.address)).toBeUndefined()
  })
})

describe('lookupPermissionedSwapPair', () => {
  it('should mark a BUIDL pair as permissioned', () => {
    expect(lookupPermissionedSwapPair({ inputCurrency: BUIDL, outputCurrency: USDC })).toEqual({
      isPermissioned: true,
      inputAdapterAddress: undefined,
      outputAdapterAddress: undefined,
    })
  })

  it('should not mark a standard pair as permissioned', () => {
    expect(lookupPermissionedSwapPair({ inputCurrency: USDC, outputCurrency: DAI })).toEqual({
      isPermissioned: false,
      inputAdapterAddress: undefined,
      outputAdapterAddress: undefined,
    })
  })
})

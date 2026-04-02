/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toHaveLength: (expected: number) => void
}
declare const beforeEach: (fn: () => void | Promise<void>) => void
declare const jest: {
  fn: () => any
  mock: (moduleName: string, factory: () => any) => void
}

jest.mock('./localDataService.js', () => ({
  getLocalPoolsForTokenPair: jest.fn(),
  getLocalPoolsByChainId: jest.fn(),
  getLocalToken: jest.fn(),
  getLocalTokenForLookup: jest.fn(),
}))

jest.mock('./poolService.subgraph.js', () => ({
  fetchPoolsFromSubgraph: jest.fn(),
}))

jest.mock('../utils/currencyResolver.js', () => ({
  currencyFromChainAndAddress: jest.fn(),
  isNativeCurrency: jest.fn(),
}))

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../utils/currencyResolver.js'
import { getPoolsFromLocalData } from './poolService.js'
import {
  getLocalPoolsForTokenPair,
  getLocalPoolsByChainId,
  getLocalToken,
  getLocalTokenForLookup,
} from './localDataService.js'

describe('poolService', () => {
  const mockGetLocalPoolsForTokenPair = getLocalPoolsForTokenPair as any
  const mockGetLocalPoolsByChainId = getLocalPoolsByChainId as any
  const mockGetLocalToken = getLocalToken as any
  const mockGetLocalTokenForLookup = getLocalTokenForLookup as any
  const mockCurrencyFromChainAndAddress = currencyFromChainAndAddress as any
  const mockIsNativeCurrency = isNativeCurrency as any

  const WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
  const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
  const POOL = '0x1111111111111111111111111111111111111111'

  beforeEach(() => {
    mockGetLocalPoolsForTokenPair.mockReset()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalToken.mockReset()
    mockGetLocalTokenForLookup.mockReset()
    mockCurrencyFromChainAndAddress.mockReset()
    mockIsNativeCurrency.mockReset()

    mockCurrencyFromChainAndAddress.mockImplementation((_chain: string, address?: string) => {
      if (typeof address === 'string' && address.toLowerCase() === DEFAULT_NATIVE_ADDRESS) {
        return { isNative: true }
      }
      return null
    })
    mockIsNativeCurrency.mockImplementation((currency: { isNative?: boolean } | null) => currency?.isNative === true)
  })

  it('should resolve ETH native display when local pool token is WETH (API maps wrapped to native)', async () => {
    const localPool = {
      id: POOL,
      address: POOL,
      protocolVersion: 'V3',
      token0: {
        address: WETH,
        symbol: '',
        name: '',
        decimals: 18,
      },
      token1: {
        address: USDC,
        symbol: '',
        name: '',
        decimals: 6,
      },
      feeTier: 500,
      liquidity: '1000',
      sqrtPrice: '123',
      tick: '10',
      token0Price: '3000',
      token1Price: '0.000333',
      totalValueLockedUSD: { value: 999, currency: 'USD' },
    }

    mockGetLocalPoolsForTokenPair.mockReturnValue([localPool])
    mockGetLocalPoolsByChainId.mockReturnValue([localPool])
    mockGetLocalToken.mockImplementation((chain: string, address?: string) => {
      if (chain !== 'ETHEREUM') return null
      if (address === undefined || address.toLowerCase() === DEFAULT_NATIVE_ADDRESS) {
        return { symbol: 'ETH', name: 'Ethereum' }
      }
      if (address.toLowerCase() === USDC) {
        return { symbol: 'USDC', name: 'USD Coin' }
      }
      if (address.toLowerCase() === WETH) {
        return { symbol: 'WETH', name: 'Wrapped Ether' }
      }
      return null
    })
    mockGetLocalTokenForLookup.mockImplementation((chain: string, address?: string) => mockGetLocalToken(chain, address))

    const result = await getPoolsFromLocalData(1, DEFAULT_NATIVE_ADDRESS, USDC)

    expect(result.v2Pools).toHaveLength(0)
    expect(result.v3Pools).toHaveLength(1)
    expect(result.v3Pools[0].token0).toEqual({
      id: DEFAULT_NATIVE_ADDRESS,
      symbol: 'ETH',
      name: 'Ethereum',
      decimals: 18,
      priceUSD: '0',
    })
    expect(result.v3Pools[0].token1).toEqual({
      id: USDC,
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
      priceUSD: '0',
    })
    expect(result.v3Pools[0].poolAddress).toBe(POOL)
    expect(result.v3Pools[0].feeTier).toBe('500')
  })
})

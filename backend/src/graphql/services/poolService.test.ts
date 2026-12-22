// @ts-nocheck — jest.Mock mockImplementation 与 UnknownFunction 在 ESM 下推断冲突
/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'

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

import * as localData from './localDataService.js'
import { loadLocalPoolsFixture } from './localPoolsFixture.js'
import * as currencyResolver from '../utils/currencyResolver.js'
import { getPoolsFromLocalData } from './poolService.js'

const mockGetLocalPoolsForTokenPair = localData.getLocalPoolsForTokenPair as jest.MockedFunction<
  typeof localData.getLocalPoolsForTokenPair
>
const mockGetLocalPoolsByChainId = localData.getLocalPoolsByChainId as jest.MockedFunction<
  typeof localData.getLocalPoolsByChainId
>
const mockGetLocalToken = localData.getLocalToken as jest.MockedFunction<typeof localData.getLocalToken>
const mockGetLocalTokenForLookup = localData.getLocalTokenForLookup as jest.MockedFunction<
  typeof localData.getLocalTokenForLookup
>
const mockCurrencyFromChainAndAddress = currencyResolver.currencyFromChainAndAddress as jest.MockedFunction<
  typeof currencyResolver.currencyFromChainAndAddress
>
const mockIsNativeCurrency = currencyResolver.isNativeCurrency as jest.MockedFunction<
  typeof currencyResolver.isNativeCurrency
>

describe('poolService', () => {
  const WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
  const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
  const POOL = '0x1111111111111111111111111111111111111111'

  beforeEach(() => {
    mockGetLocalPoolsForTokenPair.mockReset()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsByChainId.mockImplementation((id: string | number) => loadLocalPoolsFixture(id))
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
      if (chain !== 'ETHEREUM') {return null}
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

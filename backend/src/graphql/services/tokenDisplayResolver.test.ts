// @ts-nocheck — jest.requireActual spread + partial mocks; align with previous integration-style test typing
/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.mock('../../constants/chainAddresses.js', () => ({
  __esModule: true,
  ...(jest.requireActual('../../constants/chainAddresses.js') as object),
  getChainFromChainId: jest.fn(),
}))

jest.mock('../utils/currencyResolver.js', () => ({
  currencyFromChainAndAddress: jest.fn(),
  isNativeCurrency: jest.fn(),
}))

jest.mock('../utils/validation.js', () => ({
  AddressValidator: {
    normalizeToken: jest.fn(),
    normalizeNative: jest.fn(),
    isChainOnlyForLookup: jest.fn(),
  },
}))

jest.mock('../utils/CacheKeyBuilder.js', () => ({
  CacheKeys: {
    token: jest.fn(),
  },
}))

jest.mock('../utils/graphQLcache.js', () => ({
  getCached: jest.fn(),
  hasCached: jest.fn(),
}))

jest.mock('./localDataService.js', () => ({
  getLocalTokenForLookup: jest.fn(),
}))

import * as chainAddresses from '../../constants/chainAddresses.js'
import * as currencyResolver from '../utils/currencyResolver.js'
import { AddressValidator } from '../utils/validation.js'
import * as cacheKeyBuilder from '../utils/CacheKeyBuilder.js'
import * as graphQLcache from '../utils/graphQLcache.js'
import * as localData from './localDataService.js'
import { resolveTokenDisplayInfo } from './tokenDisplayResolver.js'

const mockGetChainFromChainId = chainAddresses.getChainFromChainId as jest.MockedFunction<
  typeof chainAddresses.getChainFromChainId
>
const mockCurrencyFromChainAndAddress = currencyResolver.currencyFromChainAndAddress as jest.MockedFunction<
  typeof currencyResolver.currencyFromChainAndAddress
>
const mockIsNativeCurrency = currencyResolver.isNativeCurrency as jest.MockedFunction<
  typeof currencyResolver.isNativeCurrency
>
const mockCacheToken = cacheKeyBuilder.CacheKeys.token as jest.MockedFunction<
  typeof cacheKeyBuilder.CacheKeys.token
>
const mockHasCached = graphQLcache.hasCached as jest.MockedFunction<typeof graphQLcache.hasCached>
const mockGetCached = graphQLcache.getCached as jest.MockedFunction<typeof graphQLcache.getCached>
const mockGetLocalTokenForLookup = localData.getLocalTokenForLookup as jest.MockedFunction<
  typeof localData.getLocalTokenForLookup
>
const mockAddressValidator = AddressValidator as {
  normalizeToken: jest.Mock
  normalizeNative: jest.Mock
  isChainOnlyForLookup: jest.Mock
}

describe('tokenDisplayResolver', () => {
  beforeEach(() => {
    mockGetChainFromChainId.mockReset()
    mockCurrencyFromChainAndAddress.mockReset()
    mockIsNativeCurrency.mockReset()
    mockCacheToken.mockReset()
    mockHasCached.mockReset()
    mockGetCached.mockReset()
    mockGetLocalTokenForLookup.mockReset()
    mockAddressValidator.normalizeToken.mockReset()
    mockAddressValidator.normalizeNative.mockReset()
    mockAddressValidator.isChainOnlyForLookup.mockReset()

    mockGetChainFromChainId.mockReturnValue('ETHEREUM')
    mockCurrencyFromChainAndAddress.mockReturnValue(null)
    mockIsNativeCurrency.mockReturnValue(false)
    mockAddressValidator.normalizeToken.mockReturnValue(undefined)
    mockAddressValidator.normalizeNative.mockReturnValue(undefined)
    mockAddressValidator.isChainOnlyForLookup.mockReturnValue(false)
    mockCacheToken.mockReturnValue('token-cache-key')
    mockHasCached.mockReturnValue(false)
    mockGetCached.mockReturnValue(null)
    mockGetLocalTokenForLookup.mockReturnValue(null)
  })

  it('should return symbol and name from GraphQL token cache when available', () => {
    mockHasCached.mockReturnValue(true)
    mockGetCached.mockReturnValue({
      symbol: 'WETH',
      name: 'Wrapped Ether',
    })

    const result = resolveTokenDisplayInfo('0xabc123', 'ETH', 'Ether', 1)

    expect(result).toEqual({
      symbol: 'WETH',
      name: 'Wrapped Ether',
    })
  })

  it('should fall back to local token data when cache is empty', () => {
    mockGetLocalTokenForLookup.mockReturnValue({
      symbol: 'UNI',
      name: 'Uniswap',
    })

    const result = resolveTokenDisplayInfo('0xdef456', '', '', 1)

    expect(result).toEqual({
      symbol: 'UNI',
      name: 'Uniswap',
    })
  })

  it('should use empty cache address key for native token lookups', () => {
    mockCurrencyFromChainAndAddress.mockReturnValue({ currency: 'ETH' })
    mockIsNativeCurrency.mockReturnValue(true)

    resolveTokenDisplayInfo('0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', 'ETH', 'Ether', 1)

    expect(mockCacheToken.mock.calls[0][0]).toEqual({
      chain: 'ETHEREUM',
      address: '',
    })
  })

  it('should use chain-only local token lookup for native tokens', () => {
    mockCurrencyFromChainAndAddress.mockReturnValue({ currency: 'ETH' })
    mockIsNativeCurrency.mockReturnValue(true)
    mockGetLocalTokenForLookup.mockReturnValue({
      symbol: 'ETH',
      name: 'Ether',
    })

    const result = resolveTokenDisplayInfo('0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', '', '', 1)

    expect(result).toEqual({
      symbol: 'ETH',
      name: 'Ether',
    })
    expect(mockGetLocalTokenForLookup.mock.calls[0]).toEqual(['ETHEREUM', undefined])
  })

  it('should distinguish native ETH cache lookup from wrapped WETH lookup', () => {
    mockCurrencyFromChainAndAddress
      .mockReturnValueOnce({ currency: 'ETH' })
      .mockReturnValueOnce(null)
    mockIsNativeCurrency.mockReturnValueOnce(true).mockReturnValueOnce(false)
    mockAddressValidator.normalizeToken.mockReturnValue('0xweth')

    resolveTokenDisplayInfo('native-eth', 'ETH', 'Ether', 1)
    resolveTokenDisplayInfo('0xweth', 'WETH', 'Wrapped Ether', 1)

    expect(mockCacheToken.mock.calls[0][0]).toEqual({
      chain: 'ETHEREUM',
      address: '',
    })
    expect(mockCacheToken.mock.calls[1][0]).toEqual({
      chain: 'ETHEREUM',
      address: '0xweth',
    })
  })

  it('should use name as symbol when symbol is empty and no cache or local token exists', () => {
    const result = resolveTokenDisplayInfo('0xabcabc', '', 'Only Name', 1)

    expect(result).toEqual({
      symbol: 'Only Name',
      name: 'Only Name',
    })
  })

  it('should fall back to address suffix when cache and local token are missing', () => {
    const result = resolveTokenDisplayInfo('0x0000000000000000000000000000000000abcdef', '', '', 1)

    expect(result).toEqual({
      symbol: 'ABCDEF',
      name: 'Token ABCDEF',
    })
  })
})

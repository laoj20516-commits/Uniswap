/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

let resolveTokenDisplayInfo: typeof import('./tokenDisplayResolver.js').resolveTokenDisplayInfo
let mockGetChainFromChainId: jest.Mock
let mockCurrencyFromChainAndAddress: jest.Mock
let mockIsNativeCurrency: jest.Mock
let mockCacheToken: jest.Mock
let mockHasCached: jest.Mock
let mockGetCached: jest.Mock
let mockGetLocalTokenForLookup: jest.Mock
let mockAddressValidator: {
  normalizeToken: jest.Mock
  normalizeNative: jest.Mock
  isChainOnlyForLookup: jest.Mock
}

beforeAll(async () => {
  mockGetChainFromChainId = jest.fn()
  mockCurrencyFromChainAndAddress = jest.fn()
  mockIsNativeCurrency = jest.fn()
  mockCacheToken = jest.fn()
  mockHasCached = jest.fn()
  mockGetCached = jest.fn()
  mockGetLocalTokenForLookup = jest.fn()
  mockAddressValidator = {
    normalizeToken: jest.fn(),
    normalizeNative: jest.fn(),
    isChainOnlyForLookup: jest.fn(),
  }

  const chainActual = await import('../../constants/chainAddresses.js')
  await jest.unstable_mockModule('../../constants/chainAddresses.js', () => ({
    __esModule: true,
    ...chainActual,
    getChainFromChainId: mockGetChainFromChainId,
  }))

  await jest.unstable_mockModule('../utils/currencyResolver.js', () => ({
    currencyFromChainAndAddress: mockCurrencyFromChainAndAddress,
    isNativeCurrency: mockIsNativeCurrency,
  }))

  await jest.unstable_mockModule('../utils/validation.js', () => ({
    AddressValidator: mockAddressValidator,
  }))

  await jest.unstable_mockModule('../utils/CacheKeyBuilder.js', () => ({
    CacheKeys: {
      token: mockCacheToken,
    },
  }))

  await jest.unstable_mockModule('../utils/graphQLcache.js', () => ({
    getCached: mockGetCached,
    hasCached: mockHasCached,
  }))

  await jest.unstable_mockModule('./localDataService.js', () => ({
    getLocalTokenForLookup: mockGetLocalTokenForLookup,
  }))

  ;({ resolveTokenDisplayInfo } = await import('./tokenDisplayResolver.js'))
})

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

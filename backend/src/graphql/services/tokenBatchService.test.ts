/**
 * tokenBatchService — singleflight coalesce for concurrent Query.token cold paths.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { DEFAULT_NATIVE_ADDRESS } from '../../constants/addressSentinels.js'
import { Chain } from '../../types/chain.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { clearCache } from '../utils/graphQLcache.js'

jest.mock('./localDataService.js', () => ({
  __esModule: true,
  getLocalTokenForLookup: jest.fn(),
  getLocalTokens: jest.fn(() => []),
}))

import * as localData from './localDataService.js'
import { batchQueryTokens, batchQueryTokensSimple } from './tokenBatchService.js'

const getLocalTokenForLookup = localData.getLocalTokenForLookup as jest.MockedFunction<
  typeof localData.getLocalTokenForLookup
>

describe('tokenBatchService singleflight', () => {
  beforeEach(() => {
    clearCache()
    getLocalTokenForLookup.mockReset()
  })

  afterEach(() => {
    clearCache()
  })

  it('should coalesce concurrent lookups for the same chain+address into one local fetch', async () => {
    getLocalTokenForLookup.mockImplementation(
      (_chain, address) =>
        ({
          id: `ETHEREUM:${String(address ?? '')}`,
          chain: Chain.Ethereum,
          address: address ?? undefined,
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
        } as never),
    )

    const input = {
      chain: Chain.Ethereum,
      address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    }

    const results = await Promise.all([
      batchQueryTokensSimple([input], { enableCache: false }),
      batchQueryTokensSimple([input], { enableCache: false }),
      batchQueryTokensSimple([input], { enableCache: false }),
    ])

    expect(getLocalTokenForLookup).toHaveBeenCalledTimes(1)
    expect(results).toHaveLength(3)
    for (const batch of results) {
      expect(batch[0]).toMatchObject({
        symbol: 'USDC',
        address: input.address,
      })
    }
  })

  it('should not coalesce lookups for different addresses', async () => {
    getLocalTokenForLookup.mockImplementation(
      (_chain, address) =>
        ({
          id: `ETHEREUM:${String(address ?? '')}`,
          chain: Chain.Ethereum,
          address: address ?? undefined,
          symbol: String(address).slice(0, 4),
          name: 'Token',
          decimals: 18,
        } as never),
    )

    const a = { chain: Chain.Ethereum, address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' }
    const b = { chain: Chain.Ethereum, address: '0xdac17f958d2ee523a2206206994597c13d831ec7' }

    await Promise.all([
      batchQueryTokensSimple([a], { enableCache: false }),
      batchQueryTokensSimple([b], { enableCache: false }),
    ])

    expect(getLocalTokenForLookup).toHaveBeenCalledTimes(2)
  })

  it('should coalesce native address variants onto one inflight key and clear after failure', async () => {
    expect(CacheKeys.token({ chain: Chain.Ethereum, address: '' })).toBe(
      CacheKeys.token({ chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS }),
    )

    getLocalTokenForLookup
      .mockImplementationOnce(() => {
        throw new Error('temporary local miss')
      })
      .mockImplementation(
        () =>
          ({
            id: 'ETHEREUM:native',
            chain: Chain.Ethereum,
            // Use a non-placeholder address so cleanTokenData accepts the row; inflight key still collapses natives.
            address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
            symbol: 'ETH',
            name: 'Ether',
            decimals: 18,
          } as never),
      )

    const nativeEmpty = { chain: Chain.Ethereum, address: '' as string | null }
    const nativeSentinel = { chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS }

    const first = await batchQueryTokens([nativeEmpty], { enableCache: false })
    expect(first[0]?.token).toBeNull()
    expect(first[0]?.error).toMatch(/temporary local miss/)

    const second = await Promise.all([
      batchQueryTokens([nativeEmpty], { enableCache: false }),
      batchQueryTokens([nativeSentinel], { enableCache: false }),
    ])

    // First failure + one coalesced retry (empty + 0xeeee share CacheKeys.token / inflight)
    expect(getLocalTokenForLookup).toHaveBeenCalledTimes(2)
    expect(second[0][0]?.token?.symbol).toBe('ETH')
    expect(second[1][0]?.token).toBe(second[0][0]?.token)
  })
})

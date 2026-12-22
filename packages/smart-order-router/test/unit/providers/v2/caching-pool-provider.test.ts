import { describe, expect, it, jest } from '@jest/globals'
import type { Pair } from '@laotl5342/v2-sdk'
import { ChainId, Token } from '@uniswap/sdk-core'

import { CachingV2PoolProvider } from '../../../../src/providers/v2/caching-pool-provider'
import type { IV2PoolProvider } from '../../../../src/providers/v2/pool-provider'

describe('CachingV2PoolProvider', () => {
  const tokenA = new Token(ChainId.MAINNET, '0x00000000000000000000000000000000000000aa', 18, 'TKA', 'Token A')
  const tokenB = new Token(ChainId.MAINNET, '0x00000000000000000000000000000000000000bb', 18, 'TKB', 'Token B')
  const poolAddress = '0x00000000000000000000000000000000000000cc'
  const cachedPair = { token0: tokenA, token1: tokenB } as unknown as Pair

  it('uses batchGet with composite key when blockNumber is provided', async () => {
    const get = jest.fn(async () => undefined)
    type BatchKey = string | { cacheKey: string; block: number }
    type CacheValue = { pair: Pair; block: number } | undefined
    const batchGet = jest.fn(
      async (_keys: Set<BatchKey>): Promise<Record<string, CacheValue>> => ({
        [`pool-1-${poolAddress}:123`]: {
          pair: cachedPair,
          block: 123,
        },
      })
    )
    const set = jest.fn(async () => true)
    const has = jest.fn(async () => false)

    const cache = { get, batchGet, set, has }
    const poolProvider: IV2PoolProvider = {
      getPoolAddress: () => ({ poolAddress, token0: tokenA, token1: tokenB }),
      getPools: jest.fn(async () => ({
        getPool: () => undefined,
        getPoolByAddress: () => undefined,
        getAllPools: () => [],
      })),
    }

    const provider = new CachingV2PoolProvider(ChainId.MAINNET, poolProvider, cache)
    const accessor = await provider.getPools([[tokenA, tokenB]], { blockNumber: 123 })

    expect(batchGet).toHaveBeenCalledTimes(1)
    expect(batchGet).toHaveBeenCalledWith(expect.any(Set))
    const firstBatchGetCall = batchGet.mock.calls[0]
    if (!firstBatchGetCall) {
      throw new Error('batchGet should have been called exactly once')
    }
    const batchGetArg = firstBatchGetCall[0]
    const compositeKey = Array.from(batchGetArg)[0] as { cacheKey: string; block: number }
    expect(compositeKey).toBeDefined()
    expect(compositeKey).toEqual({
      cacheKey: `pool-1-${poolAddress}`,
      block: 123,
    })

    expect(get).not.toHaveBeenCalled()
    expect((poolProvider.getPools as jest.Mock).mock.calls.length).toBe(0)
    expect(accessor.getPoolByAddress(poolAddress)).toBe(cachedPair)
  })

  it('uses plain key batchGet path when blockNumber is not provided', async () => {
    const get = jest.fn(async () => undefined)
    type BatchKey = string | { cacheKey: string; block: number }
    type CacheValue = { pair: Pair; block?: number } | undefined
    const plainKey = `pool-1-${poolAddress}`
    const batchGet = jest.fn(
      async (_keys: Set<BatchKey>): Promise<Record<string, CacheValue>> => ({
        [plainKey]: {
          pair: cachedPair,
        },
      })
    )
    const set = jest.fn(async () => true)
    const has = jest.fn(async () => false)

    const cache = { get, batchGet, set, has }
    const poolProvider: IV2PoolProvider = {
      getPoolAddress: () => ({ poolAddress, token0: tokenA, token1: tokenB }),
      getPools: jest.fn(async () => ({
        getPool: () => undefined,
        getPoolByAddress: () => undefined,
        getAllPools: () => [],
      })),
    }

    const provider = new CachingV2PoolProvider(ChainId.MAINNET, poolProvider, cache)
    const accessor = await provider.getPools([[tokenA, tokenB]])

    expect(batchGet).toHaveBeenCalledTimes(1)
    const firstBatchGetCall = batchGet.mock.calls[0]
    if (!firstBatchGetCall) {
      throw new Error('batchGet should have been called exactly once')
    }
    const batchGetArg = firstBatchGetCall[0]
    const keyFromBatch = Array.from(batchGetArg)[0]
    expect(typeof keyFromBatch).toBe('string')
    expect(keyFromBatch).toBe(plainKey)

    expect(get).not.toHaveBeenCalled()
    expect((poolProvider.getPools as jest.Mock).mock.calls.length).toBe(0)
    expect(accessor.getPoolByAddress(poolAddress)).toBe(cachedPair)
  })
})

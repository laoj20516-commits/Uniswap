import { describe, expect, it } from '@jest/globals'

import { getPoolTvlUsd } from './poolTvl.js'

describe('getPoolTvlUsd', () => {
  it('should read totalValueLockedUSD number', () => {
    expect(getPoolTvlUsd({ totalValueLockedUSD: 1234.5 })).toBe(1234.5)
  })

  it('should read nested pool.totalLiquidity Amount', () => {
    expect(
      getPoolTvlUsd({
        pool: { totalLiquidity: { value: 99 } },
      }),
    ).toBe(99)
  })

  it('should return null for missing or non-positive TVL', () => {
    expect(getPoolTvlUsd(undefined)).toBeNull()
    expect(getPoolTvlUsd({ totalValueLockedUSD: 0 })).toBeNull()
  })
})

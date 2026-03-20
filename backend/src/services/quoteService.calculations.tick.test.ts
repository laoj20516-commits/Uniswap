declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: any

import { TickMath } from '@laotl5342/v3-sdk'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import type { Chain } from '../types/chain.js'
import {
  getTickAtSqrtRatioX96Safe,
  stringToJSBIForTickMath,
  normalizeLocalPoolV3V4TickInPlace,
} from './quoteService.calculations.js'

describe('getTickAtSqrtRatioX96Safe', () => {
  it('should return 0 for sqrtRatio at tick 0 (2^96)', () => {
    const sqrtAt0 = TickMath.getSqrtRatioAtTick(0).toString()
    expect(getTickAtSqrtRatioX96Safe(sqrtAt0)).toBe(0)
  })

  it('should return tick consistent with TickMath.getTickAtSqrtRatio for a non-zero tick', () => {
    const tick = 100_000
    const sqrt = TickMath.getSqrtRatioAtTick(tick).toString()
    expect(getTickAtSqrtRatioX96Safe(sqrt)).toBe(TickMath.getTickAtSqrtRatio(stringToJSBIForTickMath(sqrt)))
  })

  it('should return null for invalid sqrt strings', () => {
    expect(getTickAtSqrtRatioX96Safe('')).toBeNull()
    expect(getTickAtSqrtRatioX96Safe('0')).toBeNull()
    expect(getTickAtSqrtRatioX96Safe('not-a-number')).toBeNull()
  })
})

describe('normalizeLocalPoolV3V4TickInPlace', () => {
  it('should overwrite tick with value derived from sqrtPrice for V3 pool', () => {
    const sqrtStr = TickMath.getSqrtRatioAtTick(0).toString()
    const pool = {
      context: undefined,
      id: 'test',
      chain: 'ETHEREUM' as Chain,
      chainId: 1,
      protocolVersion: 'V3' as const,
      token0: { address: '0x1', symbol: 'A', decimals: 18 },
      token1: { address: '0x2', symbol: 'B', decimals: 18 },
      token0Supply: '1',
      token1Supply: '1',
      sqrtPrice: sqrtStr,
      tick: 999999,
    } as unknown as LocalPoolDataSource

    normalizeLocalPoolV3V4TickInPlace(pool)
    expect(pool.tick).toBe(0)
  })

  it('should not change V2 pools', () => {
    const pool = {
      context: undefined,
      id: 'v2',
      chain: 'ETHEREUM' as Chain,
      chainId: 1,
      protocolVersion: 'V2' as const,
      token0: { address: '0x1', symbol: 'A', decimals: 18 },
      token1: { address: '0x2', symbol: 'B', decimals: 18 },
      token0Supply: '1',
      token1Supply: '1',
      tick: 123,
    } as unknown as LocalPoolDataSource

    normalizeLocalPoolV3V4TickInPlace(pool)
    expect(pool.tick).toBe(123)
  })
})

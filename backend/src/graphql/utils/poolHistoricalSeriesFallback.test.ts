import { describe, expect, it } from '@jest/globals'
import { HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'
import {
  coercePoolHistoricalVolumeForChartDuration,
  coercePoolPriceHistoryForChartDuration,
  extractPoolVolume24hUsd,
  poolHistoricalVolumeUsesHourBuckets,
  sliceHistoricalSeriesByUnixDays,
  synthesizePoolHistoricalVolumeFromVolume24h,
} from './poolHistoricalSeriesFallback.js'

describe('poolHistoricalSeriesFallback', () => {
  it('uses hour buckets for DAY duration (PDP 1D volume chart)', () => {
    expect(poolHistoricalVolumeUsesHourBuckets(HistoryDurationEnum.Day)).toBe(true)
  })

  it('extracts volume24h from Amount-shaped parent fields', () => {
    expect(
      extractPoolVolume24hUsd({
        volume24h: { value: '12345.67' },
        totalLiquidity: { value: '1000000' },
      }),
    ).toBe(12345.67)
  })

  it('rejects mislabeled cumulative volumeUSD as 24h when turnover exceeds plausibility', () => {
    expect(
      extractPoolVolume24hUsd({
        totalLiquidity: { value: '227616566' },
        volumeUSD: { value: '60137057484' },
      }),
    ).toBeNull()
  })

  it('synthesizes at least 24 hourly points for DAY from volume24h', () => {
    const nowSec = 1_700_000_000
    const points = synthesizePoolHistoricalVolumeFromVolume24h(
      2400,
      HistoryDurationEnum.Day,
      nowSec,
    )
    expect(points.length).toBe(24)
    expect(points[0]?.value).toBeCloseTo(100, 5)
    expect(points[points.length - 1]?.timestamp).toBe(nowSec)
  })

  it('synthesizes at least 3 daily points for WEEK from volume24h', () => {
    const points = synthesizePoolHistoricalVolumeFromVolume24h(
      5000,
      HistoryDurationEnum.Week,
      1_700_000_000,
    )
    expect(points.length).toBeGreaterThanOrEqual(3)
  })

  it('sliceHistoricalSeriesByUnixDays keeps all synthesized DAY hourly points', () => {
    const nowSec = 1_700_000_000
    const synthesized = synthesizePoolHistoricalVolumeFromVolume24h(
      2400,
      HistoryDurationEnum.Day,
      nowSec,
    )
    const sliced = sliceHistoricalSeriesByUnixDays(synthesized, 1, nowSec)
    expect(sliced.length).toBe(24)
  })

  it('coercePoolHistoricalVolumeForChartDuration expands single daily point to 24 hourly points for DAY', () => {
    const nowSec = 1_700_000_000
    const daily = [{ timestamp: nowSec - 3600, value: 2400 }]
    const coerced = coercePoolHistoricalVolumeForChartDuration(
      daily,
      HistoryDurationEnum.Day,
      1,
      nowSec,
    )
    expect(coerced.length).toBe(24)
    expect(coerced[0]?.value).toBeCloseTo(100, 5)
  })

  it('coercePoolPriceHistoryForChartDuration expands single daily price point to 24 hourly points for DAY', () => {
    const nowSec = 1_700_000_000
    const daily = [{ timestamp: nowSec - 3600, token0Price: 0.0005, token1Price: 2000 }]
    const coerced = coercePoolPriceHistoryForChartDuration(
      daily,
      HistoryDurationEnum.Day,
      1,
      nowSec,
    )
    expect(coerced.length).toBe(24)
    expect(coerced[0]?.token1Price).toBe(2000)
  })
})

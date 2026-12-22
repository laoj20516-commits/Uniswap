import { describe, expect, it } from '@jest/globals'
import { HistoryDuration as HistoryDurationEnum } from '../../types/graphql.js'
import {
  cumulativeVolumeFromLocalHistoricalVolume,
  getCumulativeVolumeFromParent,
} from './V2PairResolver.js'

describe('getCumulativeVolumeFromParent', () => {
  it('should return volume30d when duration is MONTH', () => {
    const parent = {
      volume30d: { value: 42.5, currency: 'USD', __typename: 'Amount' as const },
    }
    const r = getCumulativeVolumeFromParent(parent, HistoryDurationEnum.Month)
    expect(r).not.toBeNull()
    expect(r?.value).toBe(42.5)
    expect(r?.__typename).toBe('Amount')
  })
})

describe('cumulativeVolumeFromLocalHistoricalVolume', () => {
  it('should return null for empty or invalid input', () => {
    expect(cumulativeVolumeFromLocalHistoricalVolume(undefined, 7)).toBeNull()
    expect(cumulativeVolumeFromLocalHistoricalVolume([], 7)).toBeNull()
  })

  it('should sum the last N points by timestamp', () => {
    const hv = [
      { timestamp: 100, value: 1 },
      { timestamp: 200, value: 2 },
      { timestamp: 300, value: 10 },
    ]
    const r = cumulativeVolumeFromLocalHistoricalVolume(hv, 2)
    expect(r).not.toBeNull()
    expect(r?.value).toBe(12)
  })
})

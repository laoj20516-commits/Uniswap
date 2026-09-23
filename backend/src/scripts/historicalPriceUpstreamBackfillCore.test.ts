import { describe, expect, it } from '@jest/globals'
import {
  defaultUpstreamBackfillDurations,
  upstreamDurationsForMaxDays,
} from './historicalPriceUpstreamBackfillCore.js'
import { HistoryDuration } from '../types/graphql.js'

describe('historicalPriceUpstreamBackfillCore', () => {
  it('should include DAY only when maxDays < 7', () => {
    expect(upstreamDurationsForMaxDays(1)).toEqual([HistoryDuration.Day])
  })

  it('should add WEEK when maxDays >= 7', () => {
    expect(upstreamDurationsForMaxDays(7)).toContain(HistoryDuration.Week)
  })

  it('should add MONTH and YEAR when maxDays >= 365', () => {
    const d = upstreamDurationsForMaxDays(365)
    expect(d).toEqual([
      HistoryDuration.Day,
      HistoryDuration.Week,
      HistoryDuration.Month,
      HistoryDuration.Year,
    ])
  })

  it('defaultUpstreamBackfillDurations should match TOKEN_CHART_WARMUP_DURATIONS', () => {
    expect(defaultUpstreamBackfillDurations()).toEqual([
      HistoryDuration.Day,
      HistoryDuration.Week,
      HistoryDuration.Month,
    ])
  })
})

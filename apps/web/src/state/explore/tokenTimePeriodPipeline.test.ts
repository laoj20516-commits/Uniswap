import type { PartialMessage } from '@bufbuild/protobuf'
import { TokenStats } from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'
import { TimePeriod } from 'graphql/data/util'
import {
  createExploreAmount,
  createSampleTokenStats,
} from 'state/explore/exploreStatsTestFixtures'
import {
  EXPLORE_TOKEN_ORDERED_TIME_PERIODS,
  EXPLORE_TOKEN_TIME_PERIOD_PIPELINE,
  convertTokenStatsToTokenStat,
  getExploreAvailableTimePeriods,
  getExploreTokenPricePercentChange,
  getExploreTokenVolume,
  hasExploreVolumeField,
  normalizeExploreTimePeriod,
} from 'state/explore/tokenTimePeriodPipeline'

function sampleTokenStats(overrides: PartialMessage<TokenStats> = {}): TokenStats {
  return createSampleTokenStats(overrides)
}

describe('tokenTimePeriodPipeline', () => {
  it('should map every ordered TimePeriod to Explore Stats volume fields', () => {
    for (const period of EXPLORE_TOKEN_ORDERED_TIME_PERIODS) {
      expect(EXPLORE_TOKEN_TIME_PERIOD_PIPELINE[period].volume).toMatch(/^volume1/)
    }
  })

  it('should convert TokenStats volume and price history for the selected period', () => {
    const token = sampleTokenStats()
    const stat = convertTokenStatsToTokenStat(token, TimePeriod.DAY)
    expect(stat.volume?.value).toBe(2)
    expect(stat.priceHistory).toHaveLength(3)
  })

  it('should return all periods when sample token has full pipeline fields', () => {
    expect(getExploreAvailableTimePeriods(sampleTokenStats())).toEqual(EXPLORE_TOKEN_ORDERED_TIME_PERIODS)
  })

  it('should omit periods missing volume on the sample token', () => {
    const token = sampleTokenStats({
      volume1Year: undefined,
    })
    const available = getExploreAvailableTimePeriods(token)
    expect(available).not.toContain(TimePeriod.YEAR)
    expect(available).toContain(TimePeriod.DAY)
  })

  it('should normalize invalid selection to DAY when available', () => {
    const available = [TimePeriod.DAY, TimePeriod.WEEK]
    expect(normalizeExploreTimePeriod(TimePeriod.YEAR, available)).toBe(TimePeriod.DAY)
  })

  it('should read price percent change for the active period', () => {
    const token = sampleTokenStats({
      pricePercentChange1Week: createExploreAmount(-1.2),
    })
    expect(getExploreTokenPricePercentChange(token, TimePeriod.WEEK)).toBe(-1.2)
  })

  it('should detect volume field presence', () => {
    const token = sampleTokenStats({ volume1Hour: undefined })
    expect(hasExploreVolumeField(token, TimePeriod.HOUR)).toBe(false)
    expect(hasExploreVolumeField(token, TimePeriod.DAY)).toBe(true)
    expect(getExploreTokenVolume(token, TimePeriod.DAY)?.value).toBe(2)
  })
})

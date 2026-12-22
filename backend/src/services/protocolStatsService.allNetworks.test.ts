import { describe, expect, it } from '@jest/globals'
import { aggregateCurrentStatsFromHistoricalLatest } from './protocolStatsService.js'
import { DEFAULT_PROTOCOL_STATS_CONFIG } from './config/protocolStatsConfig.js'

describe('aggregateCurrentStatsFromHistoricalLatest', () => {
  it('should sum latest historical points per chain', () => {
    const historical = {
      '1': [
        { timestamp: 1, tvl: { v2: 1, v3: 2, v4: 3 }, volume: { v2: 10, v3: 20, v4: 30 }, currency: 'USD' },
        { timestamp: 2, tvl: { v2: 4, v3: 5, v4: 6 }, volume: { v2: 40, v3: 50, v4: 60 }, currency: 'USD' },
      ],
      '10': [
        { timestamp: 1, tvl: { v2: 0.5, v3: 0, v4: 0 }, volume: { v2: 1, v3: 0, v4: 0 }, currency: 'USD' },
      ],
    }
    const stats = aggregateCurrentStatsFromHistoricalLatest(historical, ['1', '10'], DEFAULT_PROTOCOL_STATS_CONFIG)
    expect(stats.tvl.v2).toBe(4.5)
    expect(stats.tvl.v3).toBe(5)
    expect(stats.volume.v4).toBe(60)
  })
})

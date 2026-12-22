import { describe, expect, it } from '@jest/globals'
import {
  extractPlausiblePoolDayVolumeUsd,
  isPlausiblePoolVolume24hUsd,
  readLatestSubgraphDayVolumeUsd,
  readSubgraphEntityVolume24hUsd,
} from './poolVolumeUsd.js'

describe('poolVolumeUsd', () => {
  it('rejects cumulative volumeUSD mislabeled as 24h when TVL implies impossible turnover', () => {
    const pool = {
      totalLiquidity: { value: 227_616_566 },
      volume24h: { value: 60_137_057_484 },
      volumeUSD: { value: 60_137_057_484 },
    }
    expect(extractPlausiblePoolDayVolumeUsd(pool)).toBeNull()
  })

  it('accepts plausible volume24h relative to TVL', () => {
    const pool = {
      totalLiquidity: { value: 227_616_566 },
      volume24h: { value: 450_000_000 },
    }
    expect(extractPlausiblePoolDayVolumeUsd(pool)).toBe(450_000_000)
  })

  it('reads latest subgraph day bucket volume', () => {
    expect(readLatestSubgraphDayVolumeUsd([{ volumeUSD: '1234567.89', date: 1_700_000_000 }])).toBe(
      1234567.89,
    )
    expect(readLatestSubgraphDayVolumeUsd([{ dailyVolumeUSD: '99.5' }])).toBe(99.5)
  })

  it('sums V2 pairHourData buckets into 24h volume', () => {
    expect(
      readSubgraphEntityVolume24hUsd({
        pairHourData: [{ hourlyVolumeUSD: '100' }, { hourlyVolumeUSD: '250' }],
      }),
    ).toBe(350)
  })

  it('validates plausibility against TVL', () => {
    expect(isPlausiblePoolVolume24hUsd(500_000_000, 227_616_566)).toBe(true)
    expect(isPlausiblePoolVolume24hUsd(60_000_000_000, 227_616_566)).toBe(false)
  })

  it('does not treat lifetime volumeUSD as 24h when volume24h is absent', () => {
    const pool = {
      totalLiquidity: { value: 16_732_245 },
      volumeUSD: { value: 272_930_580 },
    }
    expect(extractPlausiblePoolDayVolumeUsd(pool)).toBeNull()
  })

  it('resolvePlausiblePoolDayVolumeUsdFromSources prefers plausible parent over implausible unified pool', () => {
    const { resolvePlausiblePoolDayVolumeUsdFromSources } =
      require('./poolVolumeUsd.js') as typeof import('./poolVolumeUsd.js')
    const parent = {
      totalLiquidity: { value: 344_000_000 },
      volume24h: { value: 39_500_000 },
    }
    const unifiedStale = {
      totalLiquidity: { value: 344_000_000 },
      volume24h: { value: 592_424_072_056 },
    }
    expect(resolvePlausiblePoolDayVolumeUsdFromSources(unifiedStale, parent)).toBe(39_500_000)
    expect(resolvePlausiblePoolDayVolumeUsdFromSources(parent, unifiedStale)).toBe(39_500_000)
  })
})

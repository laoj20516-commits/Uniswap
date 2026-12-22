import { describe, expect, it } from '@jest/globals'
import {
  buildExploreStatsFixturePayload,
  chainIdToExploreStatsFixtureBasename,
} from './computeAndWarmExploreStats.js'

describe('playwrightExploreWarmup computeAndWarmExploreStats helpers', () => {
  it('should map chain ids to fixture basenames', () => {
    expect(chainIdToExploreStatsFixtureBasename('1')).toBe('ExploreStats.chain1.json')
    expect(chainIdToExploreStatsFixtureBasename('ALL_NETWORKS')).toBe('ExploreStats.ALL_NETWORKS.json')
  })

  it('should wrap computed stats in connect-rest-fixture envelope', () => {
    const payload = buildExploreStatsFixturePayload('42161', { stats: { tokenStats: [] } })
    expect(payload._meta).toMatchObject({
      fixtureId: 'exploreStats.chain42161',
      path: '/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats',
      message: { chainId: '42161' },
      source: 'playwright-explore-warmup-worker-getExploreStats',
    })
    expect(payload.data).toEqual({ stats: { tokenStats: [] } })
  })
})

import { ALL_NETWORKS_ARG } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import { connectRestExploreFixtureFilename } from 'uniswap/src/data/rest/fixtures/connectRestFixtureFilenames'

describe('connectRestExploreFixtureFilename', () => {
  it('should default undefined chainId to chain1', () => {
    expect(connectRestExploreFixtureFilename('ExploreStats', undefined)).toBe(
      'ExploreStats.chain1.json',
    )
    expect(connectRestExploreFixtureFilename('ProtocolStats', undefined)).toBe(
      'ProtocolStats.chain1.json',
    )
    expect(connectRestExploreFixtureFilename('TokenRankings', undefined)).toBe(
      'TokenRankings.chain1.json',
    )
  })

  it('should use chain{id} for numeric string chain ids', () => {
    expect(connectRestExploreFixtureFilename('ExploreStats', '1')).toBe('ExploreStats.chain1.json')
    expect(connectRestExploreFixtureFilename('ExploreStats', '137')).toBe(
      'ExploreStats.chain137.json',
    )
  })

  it('should use ALL_NETWORKS file when chainId is ALL_NETWORKS_ARG', () => {
    expect(connectRestExploreFixtureFilename('TokenRankings', ALL_NETWORKS_ARG)).toBe(
      'TokenRankings.ALL_NETWORKS.json',
    )
  })

  it('should use ALL_NETWORKS file when chainId case-insensitively matches ALL_NETWORKS', () => {
    expect(connectRestExploreFixtureFilename('ExploreStats', 'ALL_NETWORKS')).toBe(
      'ExploreStats.ALL_NETWORKS.json',
    )
    expect(connectRestExploreFixtureFilename('ExploreStats', 'all_networks')).toBe(
      'ExploreStats.ALL_NETWORKS.json',
    )
  })
})

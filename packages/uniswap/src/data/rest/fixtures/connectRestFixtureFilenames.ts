import { ALL_NETWORKS_ARG } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'

export type ConnectRestExploreFixtureService = 'ExploreStats' | 'ProtocolStats' | 'TokenRankings'

/**
 * Matches `connectRestFixtures.manifest.json` output names:
 * - `ExploreStats.chain1.json`, `ExploreStats.ALL_NETWORKS.json`, etc.
 */
export function connectRestExploreFixtureFilename(
  service: ConnectRestExploreFixtureService,
  chainId: string | undefined,
): string {
  const id = (chainId ?? '1').toString()
  if (id === ALL_NETWORKS_ARG || id.toUpperCase() === 'ALL_NETWORKS') {
    return `${service}.ALL_NETWORKS.json`
  }
  return `${service}.chain${id}.json`
}

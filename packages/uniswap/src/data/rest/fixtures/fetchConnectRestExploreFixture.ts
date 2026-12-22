import type { JsonValue } from '@bufbuild/protobuf'
import {
  ExploreStatsResponse,
  ProtocolStatsResponse,
  TokenRankingsResponse,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'

import {
  ALL_NETWORKS_ARG,
  resolveChainIdForExploreRestFixture,
} from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'
import type { ConnectRestExploreFixtureService } from 'uniswap/src/data/rest/fixtures/connectRestFixtureFilenames'
import { connectRestExploreFixtureFilename } from 'uniswap/src/data/rest/fixtures/connectRestFixtureFilenames'
import { fetchConnectRestFixtureWrappedData } from 'uniswap/src/data/rest/fixtures/fetchConnectRestFixtureWrappedData'
import { getDevLogger } from 'utilities/src/logger/logger'

const CHAIN1_FALLBACK = '1'

function isAllNetworksChainId(chainId: string | undefined): boolean {
  const id = (chainId ?? '').toString()
  return id === ALL_NETWORKS_ARG || id.toUpperCase() === 'ALL_NETWORKS'
}

async function fetchWrapped(
  service: ConnectRestExploreFixtureService,
  chainId: string | undefined,
): Promise<JsonValue> {
  const resolved = resolveChainIdForExploreRestFixture(chainId)
  const file = connectRestExploreFixtureFilename(service, resolved)
  try {
    return await fetchConnectRestFixtureWrappedData(file)
  } catch (error) {
    if (!isAllNetworksChainId(resolved)) {
      throw error
    }
    // Defensive fallback for local dev: ALL_NETWORKS snapshots are large and can fail due network/CSP/runtime limits.
    const fallbackFile = connectRestExploreFixtureFilename(service, CHAIN1_FALLBACK)
    getDevLogger().warn(
      'uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture.ts',
      'fetchWrapped',
      `[Connect REST fixture] ${service}: ALL_NETWORKS snapshot failed, using chain1 fallback`,
      {
        primaryFile: file,
        fallbackFile,
        reason: error instanceof Error ? error.message : String(error),
      },
    )
    return fetchConnectRestFixtureWrappedData(fallbackFile)
  }
}

export async function fetchExploreStatsFixture(
  chainId: string | undefined,
): Promise<ExploreStatsResponse> {
  const data = await fetchWrapped('ExploreStats', chainId)
  return ExploreStatsResponse.fromJson(data)
}

export async function fetchProtocolStatsFixture(
  chainId: string | undefined,
): Promise<ProtocolStatsResponse> {
  const data = await fetchWrapped('ProtocolStats', chainId)
  return ProtocolStatsResponse.fromJson(data)
}

export async function fetchTokenRankingsFixture(
  chainId: string | undefined,
): Promise<TokenRankingsResponse> {
  const data = await fetchWrapped('TokenRankings', chainId)
  return TokenRankingsResponse.fromJson(data)
}

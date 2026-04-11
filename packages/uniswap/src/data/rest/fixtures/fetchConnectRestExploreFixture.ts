import {
  ExploreStatsResponse,
  ProtocolStatsResponse,
  TokenRankingsResponse,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'

import type { ConnectRestExploreFixtureService } from 'uniswap/src/data/rest/fixtures/connectRestFixtureFilenames'
import { connectRestExploreFixtureFilename } from 'uniswap/src/data/rest/fixtures/connectRestFixtureFilenames'
import { fetchConnectRestFixtureWrappedData } from 'uniswap/src/data/rest/fixtures/fetchConnectRestFixtureWrappedData'

async function fetchWrapped(service: ConnectRestExploreFixtureService, chainId: string | undefined) {
  const file = connectRestExploreFixtureFilename(service, chainId)
  return fetchConnectRestFixtureWrappedData(file)
}

export async function fetchExploreStatsFixture(chainId: string | undefined): Promise<ExploreStatsResponse> {
  const data = await fetchWrapped('ExploreStats', chainId)
  return ExploreStatsResponse.fromJson(data)
}

export async function fetchProtocolStatsFixture(chainId: string | undefined): Promise<ProtocolStatsResponse> {
  const data = await fetchWrapped('ProtocolStats', chainId)
  return ProtocolStatsResponse.fromJson(data)
}

export async function fetchTokenRankingsFixture(chainId: string | undefined): Promise<TokenRankingsResponse> {
  const data = await fetchWrapped('TokenRankings', chainId)
  return TokenRankingsResponse.fromJson(data)
}

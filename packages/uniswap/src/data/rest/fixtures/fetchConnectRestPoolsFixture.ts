import {
  GetPairResponse,
  GetPoolResponse,
  GetPositionResponse,
  GetRewardsResponse,
  ListPoolsResponse,
  ListPositionsResponse,
} from '@uniswap/client-pools/dist/pools/v1/api_pb'

import { fetchConnectRestFixtureWrappedData } from 'uniswap/src/data/rest/fixtures/fetchConnectRestFixtureWrappedData'

export async function fetchGetPairFixtureByBasename(basename: string): Promise<GetPairResponse> {
  const data = await fetchConnectRestFixtureWrappedData(basename)
  return GetPairResponse.fromJson(data)
}

export async function fetchGetPoolFixtureByBasename(basename: string): Promise<GetPoolResponse> {
  const data = await fetchConnectRestFixtureWrappedData(basename)
  return GetPoolResponse.fromJson(data)
}

export async function fetchListPoolsFixtureByBasename(
  basename: string,
): Promise<ListPoolsResponse> {
  const data = await fetchConnectRestFixtureWrappedData(basename)
  return ListPoolsResponse.fromJson(data)
}

export async function fetchGetRewardsFixtureByBasename(
  basename: string,
): Promise<GetRewardsResponse> {
  const data = await fetchConnectRestFixtureWrappedData(basename)
  return GetRewardsResponse.fromJson(data)
}

export async function fetchGetPositionFixtureByBasename(
  basename: string,
): Promise<GetPositionResponse> {
  const data = await fetchConnectRestFixtureWrappedData(basename)
  return GetPositionResponse.fromJson(data)
}

export async function fetchListPositionsFixtureByBasename(
  basename: string,
): Promise<ListPositionsResponse> {
  const data = await fetchConnectRestFixtureWrappedData(basename)
  return ListPositionsResponse.fromJson(data)
}

import { SearchTokensResponse } from '@uniswap/client-search/dist/search/v1/api_pb'

import { fetchConnectRestFixtureWrappedData } from 'uniswap/src/data/rest/fixtures/fetchConnectRestFixtureWrappedData'

export async function fetchSearchTokensFixtureByBasename(
  basename: string,
): Promise<SearchTokensResponse> {
  const data = await fetchConnectRestFixtureWrappedData(basename)
  return SearchTokensResponse.fromJson(data)
}

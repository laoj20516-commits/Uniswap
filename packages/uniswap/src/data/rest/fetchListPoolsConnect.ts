import { PartialMessage } from '@bufbuild/protobuf'
import { ListPoolsRequest, ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { BASE_UNISWAP_HEADERS } from 'uniswap/src/data/apiClients/createApiClient'
import { getConnectRpcBaseUrl } from 'uniswap/src/data/rest/base'
import { parseListPoolsWireResponse } from 'uniswap/src/data/rest/listPoolsTokenSummary'

/**
 * Fetch ListPools JSON (includes optional token0Summary/token1Summary) and parse to ListPoolsResponse
 * with pair summaries attached for create-position FoT / display (no GraphQL).
 */
export async function fetchListPoolsConnect(
  input: PartialMessage<ListPoolsRequest>,
): Promise<ListPoolsResponse> {
  const request = new ListPoolsRequest(input)
  const baseUrl = getConnectRpcBaseUrl()
  const message = encodeURIComponent(JSON.stringify(request.toJson()))
  const url = `${baseUrl}/pools.v1.PoolsService/ListPools?connect=v1&encoding=json&message=${message}`

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      ...BASE_UNISWAP_HEADERS,
      Accept: 'application/json',
    },
  })

  if (!res.ok) {
    throw new Error(`ListPools failed: ${res.status} ${res.statusText}`)
  }

  const wire: unknown = await res.json()
  return parseListPoolsWireResponse(wire)
}

import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { searchTokens } from '@uniswap/client-search/dist/search/v1/api-searchService_connectquery'
import {
  SearchTokensRequest,
  SearchTokensResponse,
  type Token as SearchToken,
} from '@uniswap/client-search/dist/search/v1/api_pb'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { restQueryEnabled, uniswapPostTransport } from 'uniswap/src/data/rest/base'
import { fetchSearchTokensFixtureByBasename } from 'uniswap/src/data/rest/fixtures/fetchConnectRestSearchFixture'
import { searchFixtureBasenameSearchTokens } from 'uniswap/src/data/rest/fixtures/connectRestSearchFixtureWire'
import { requirePoolsFixtureBasename, usePoolsRestFixtureBranch } from 'uniswap/src/data/rest/restFixtureBranch'
import { CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'
import { parseProtectionInfo, parseSafetyLevel } from 'uniswap/src/data/rest/utils'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { buildCurrency, buildCurrencyInfo, getCurrencySafetyInfo } from 'uniswap/src/features/dataApi/utils'
import { getValidAddress } from 'uniswap/src/utils/addresses'
import { currencyId } from 'uniswap/src/utils/currencyId'

/**
 * ConnectRPC SearchTokens: token search by query and chain.
 * Backend: SearchService (e.g. /search.v1.SearchService/SearchTokens).
 * @param input - SearchTokensRequest (query, chainIds, searchType, page, size, ...)
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 * @returns UseQueryResult<SearchTokensResponse, ConnectError>
 *
 * Client timeout: CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS（connect-rpc-short-timeout-ms.json，默认 30s），非 Explore/pools 长超时。
 *
 * **Fixture:** 与 Explore/Pools 相同开关：`REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` + `getConnectRestFixtureBaseUrl()`；
 * 磁盘文件名为 `SearchTokens.<hash>.json`（`searchFixtureBasenameSearchTokens`），且须出现在 `_fixture-index.json`。
 * 未命中索引时走 live **POST** `/v2/search.v1.SearchService/SearchTokens`。
 */
export function useSearchTokensQuery({
  input,
  enabled = true,
}: {
  input?: PartialMessage<SearchTokensRequest>
  enabled?: boolean
}): UseQueryResult<SearchTokensResponse, ConnectError> {
  const liveEnabled = restQueryEnabled(input, enabled)
  const basename = searchFixtureBasenameSearchTokens(input)
  const { useFixtureBranch, useLiveBranch, missingFixture, missingFixtureMessage } = usePoolsRestFixtureBranch(
    basename,
    liveEnabled,
  )

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'search', 'SearchTokens', basename],
    queryFn: () => fetchSearchTokensFixtureByBasename(requirePoolsFixtureBasename(basename)),
    enabled: useFixtureBranch,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: false,
  })

  const liveQuery = useConnectQuery(searchTokens, input, {
    transport: uniswapPostTransport,
    enabled: useLiveBranch,
    callOptions: { timeoutMs: CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS },
  })

  const missingFixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'search', 'SearchTokens', 'missing', basename],
    queryFn: async () => {
      throw new Error(missingFixtureMessage ?? 'Missing pools fixture file')
    },
    enabled: missingFixture,
    retry: false,
  })

  return (useFixtureBranch ? fixtureQuery : missingFixture ? missingFixtureQuery : liveQuery) as UseQueryResult<
    SearchTokensResponse,
    ConnectError
  >
}

export function searchTokenToCurrencyInfo(token: SearchToken): CurrencyInfo | null {
  const { chainId, address, symbol, name, decimals, logoUrl, feeData } = token
  const safetyLevel = parseSafetyLevel(token.safetyLevel)
  const protectionInfo = parseProtectionInfo(token.protectionInfo)

  if (!chainId || !symbol || !name) {
    return null
  }

  // Backend may return native symbol (e.g. 'ETH'/'BNB') or invalid address for native tokens; resolve to chain native address
  const resolvedAddress = getValidAddress(address) ?? getNativeAddress(chainId)

  const currency = buildCurrency({
    chainId,
    address: resolvedAddress,
    decimals,
    symbol,
    name,
    buyFeeBps: feeData?.buyFeeBps,
    sellFeeBps: feeData?.sellFeeBps,
  })

  const safetyInfo = getCurrencySafetyInfo(safetyLevel, protectionInfo)

  if (!currency) {
    return null
  }

  return buildCurrencyInfo({ currency, currencyId: currencyId(currency), logoUrl, safetyInfo })
}

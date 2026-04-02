import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery } from '@connectrpc/connect-query'
import { UseQueryResult } from '@tanstack/react-query'
import { searchTokens } from '@uniswap/client-search/dist/search/v1/api-searchService_connectquery'
import {
  SearchTokensRequest,
  SearchTokensResponse,
  type Token as SearchToken,
} from '@uniswap/client-search/dist/search/v1/api_pb'
import { getNativeAddress } from 'uniswap/src/constants/addresses'
import { restQueryEnabled, uniswapPostTransport } from 'uniswap/src/data/rest/base'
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
 */
export function useSearchTokensQuery({
  input,
  enabled = true,
}: {
  input?: PartialMessage<SearchTokensRequest>
  enabled?: boolean
}): UseQueryResult<SearchTokensResponse, ConnectError> {
  return useQuery(searchTokens, input, {
    transport: uniswapPostTransport,
    enabled: restQueryEnabled(input, enabled),
    callOptions: { timeoutMs: CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS },
  })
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

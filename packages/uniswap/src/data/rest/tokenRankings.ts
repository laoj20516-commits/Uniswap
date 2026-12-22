import { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useQuery as useConnectQuery } from '@connectrpc/connect-query'
import { UseQueryResult, useQuery } from '@tanstack/react-query'
import { tokenRankings } from '@uniswap/client-explore/dist/uniswap/explore/v1/service-ExploreStatsService_connectquery'
import {
  TokenRankingsRequest,
  TokenRankingsResponse,
  TokenRankingsStat,
} from '@uniswap/client-explore/dist/uniswap/explore/v1/service_pb'

import { restQueryEnabled, uniswapGetTransport } from 'uniswap/src/data/rest/base'
import { fetchTokenRankingsFixture } from 'uniswap/src/data/rest/fixtures/fetchConnectRestExploreFixture'
import { useExploreRestFixtureBranch } from 'uniswap/src/data/rest/restFixtureBranch'
import { parseProtectionInfo, parseSafetyLevel } from 'uniswap/src/data/rest/utils'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import {
  buildCurrency,
  buildCurrencyInfo,
  getCurrencySafetyInfo,
} from 'uniswap/src/features/dataApi/utils'
import { currencyId } from 'uniswap/src/utils/currencyId'
import {
  CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS,
  ONE_MINUTE_MS,
  REACT_QUERY_GC_TIME_FOREVER_MS,
} from 'utilities/src/time/time'

/**
 * ConnectRPC TokenRankings: top tokens pre-sorted by various filters.
 * Backend: /v2/uniswap.explore.v1.ExploreStatsService/TokenRankings
 * @param input - TokenRankingsRequest; chainId optional (omit or use ALL_NETWORKS for aggregated data)
 * @param enabled - whether the query is enabled (default true). Query runs only when restQueryEnabled(input, enabled)
 *
 * **Fixture:** same as {@link useExploreStatsQuery} (`REACT_APP_CONNECT_REST_EXPLORE_FIXTURE` + `/connect-rest-fixtures/TokenRankings.*.json`).
 * Fixture 仅按 `chainId` 选文件；内容与 `connectRestFixtures.manifest.json` 里生成请求一致（当前 `pageSize: 100`），**不**随 `input.pageSize` 变化。
 * **`chainId === ALL_NETWORKS`:** 与 {@link useExploreStatsQuery} 相同：有 `TokenRankings.ALL_NETWORKS.json` 则走 fixture；否则 live；可选 `REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS`。
 */
export function useTokenRankingsQuery(
  input?: PartialMessage<TokenRankingsRequest>,
  enabled = true,
): UseQueryResult<TokenRankingsResponse, ConnectError> {
  const chainKey = input?.chainId ?? ''
  const chainIdForFixture =
    input?.chainId !== undefined && input.chainId !== null ? String(input.chainId) : undefined
  const liveEnabled = restQueryEnabled(input, enabled)
  const { useFixtureBranch, useLiveBranch } = useExploreRestFixtureBranch(
    chainIdForFixture,
    liveEnabled,
  )

  const fixtureQuery = useQuery({
    queryKey: ['connectRestFixture', 'TokenRankings', chainKey],
    queryFn: () => fetchTokenRankingsFixture(input?.chainId),
    enabled: useFixtureBranch && liveEnabled,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: REACT_QUERY_GC_TIME_FOREVER_MS,
    retry: false,
  })

  const liveQuery = useConnectQuery(tokenRankings, input, {
    transport: uniswapGetTransport,
    enabled: useLiveBranch,
    staleTime: ONE_MINUTE_MS,
    callOptions: { timeoutMs: CONNECT_RPC_LONG_REQUEST_TIMEOUT_MS },
  })

  return (useFixtureBranch ? fixtureQuery : liveQuery) as UseQueryResult<
    TokenRankingsResponse,
    ConnectError
  >
}

export function tokenRankingsStatToCurrencyInfo(
  tokenRankingsStat: TokenRankingsStat,
): CurrencyInfo | null {
  const { chain, address, symbol, name, logo, decimals, feeData } = tokenRankingsStat
  const chainId = fromGraphQLChain(chain)
  const protectionInfo = parseProtectionInfo(tokenRankingsStat.protectionInfo)
  const safetyLevel = parseSafetyLevel(tokenRankingsStat.safetyLevel)

  if (!chainId || !symbol || !name) {
    return null
  }

  const currency = buildCurrency({
    chainId,
    address,
    decimals,
    symbol,
    name,
    buyFeeBps: feeData?.buyFeeBps,
    sellFeeBps: feeData?.sellFeeBps,
  })

  if (!currency) {
    return null
  }

  return buildCurrencyInfo({
    currency,
    currencyId: currencyId(currency),
    logoUrl: logo,
    safetyInfo: getCurrencySafetyInfo(safetyLevel, protectionInfo),
  })
}

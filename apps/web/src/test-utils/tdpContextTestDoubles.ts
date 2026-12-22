/**
 * Typed doubles for Token Details page `LoadedTDPContext`.
 *
 * @module test-utils/tdpContextTestDoubles
 */
import type { Currency } from '@uniswap/sdk-core'
import { ChartType, PriceChartType } from 'components/Charts/utils'
import type { TDPChartState } from 'components/Tokens/TokenDetails/ChartSection'
import { DataQuality } from 'components/Tokens/TokenDetails/ChartSection/util'
import { TimePeriod } from 'graphql/data/util'
import type { LoadedTDPContext, TokenWebQueryResult } from 'pages/TokenDetails/TDPContext'
import {
  Chain,
  Exact,
  TokenWebQuery,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { GqlChainId, UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createMockApolloQuerySuccess,
  createMockApolloQueryWithoutData,
} from 'test-utils/apolloQueryTestDoubles'
import { validTokenWebQueryResponse } from 'test-utils/tokens/fixtures'

export function createMockTdpChartState(): TDPChartState {
  return {
    timePeriod: TimePeriod.DAY,
    setTimePeriod: () => {},
    setChartType: () => {},
    priceChartType: PriceChartType.LINE,
    setPriceChartType: () => {},
    activeQuery: {
      chartType: ChartType.PRICE,
      entries: [],
      loading: false,
      dataQuality: DataQuality.INVALID,
    },
    disableCandlestickUI: false,
  }
}

export function createMockTokenWebQueryWithoutData(): TokenWebQueryResult {
  return createMockApolloQueryWithoutData<TokenWebQuery, Exact<{ chain: Chain; address?: string }>>()
}

export function createMockLoadedTdpContext(options: {
  address: string
  currency: Currency
  tokenQuery?: TokenWebQueryResult
  currencyChain?: GqlChainId
  currencyChainId?: UniverseChainId
}): LoadedTDPContext {
  return {
    currencyChain: options.currencyChain ?? Chain.Ethereum,
    currencyChainId: options.currencyChainId ?? UniverseChainId.Mainnet,
    address: options.address,
    currencyWasFetchedOnChain: false,
    tokenQuery: options.tokenQuery ?? validTokenWebQueryResponse,
    chartState: createMockTdpChartState(),
    multiChainMap: {},
    currency: options.currency,
  }
}

export function createMockLoadedTdpContextWithTokenData(options: {
  address: string
  currency: Currency
  data: TokenWebQuery
}): LoadedTDPContext {
  return createMockLoadedTdpContext({
    address: options.address,
    currency: options.currency,
    tokenQuery: createMockApolloQuerySuccess<TokenWebQuery, Exact<{ chain: Chain; address?: string }>>(
      options.data,
    ),
  })
}

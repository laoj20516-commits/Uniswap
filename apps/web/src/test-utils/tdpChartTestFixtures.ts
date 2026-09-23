import type { MockedResponse } from '@apollo/client/testing'
import type { LoadedTDPContext } from 'pages/TokenDetails/TDPContext'
import { createMockTokenWebQueryWithoutData } from 'test-utils/tdpContextTestDoubles'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import {
  Chain,
  HistoryDuration,
  TokenHistoricalTvlsDocument,
  TokenHistoricalVolumesDocument,
  TokenPriceDocument,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/** USDC on Ethereum — matches `test-utils/tokens/fixtures`. */
export const TDP_CHART_TEST_TOKEN_ADDRESS = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

export const TDP_CHART_TEST_CHAIN = Chain.Ethereum

export function recentTimestampedAmounts(count: number, endTs: number, stepSec: number) {
  return Array.from({ length: count }, (_, i) => ({
    __typename: 'TimestampedAmount' as const,
    id: `amt-${i}`,
    value: 1000 + i * 50,
    timestamp: endTs - (count - 1 - i) * stepSec,
  }))
}

export function recentOhlcSeries(count: number, endTs: number, stepSec: number) {
  return Array.from({ length: count }, (_, i) => {
    const base = 1 + i * 0.02
    return {
      __typename: 'TimestampedOhlc' as const,
      id: `ohlc-${i}`,
      timestamp: endTs - (count - 1 - i) * stepSec,
      open: { __typename: 'Amount' as const, id: `o-${i}`, value: base },
      high: { __typename: 'Amount' as const, id: `h-${i}`, value: base + 0.05 },
      low: { __typename: 'Amount' as const, id: `l-${i}`, value: base - 0.03 },
      close: { __typename: 'Amount' as const, id: `c-${i}`, value: base + 0.01 },
    }
  })
}

function tokenChartVariablesMatch(
  address: string,
  duration: HistoryDuration = HistoryDuration.Day,
): (v: Record<string, unknown>) => boolean {
  return (v) =>
    v.chain === TDP_CHART_TEST_CHAIN &&
    String(v.address ?? '').toLowerCase() === address.toLowerCase() &&
    v.duration === duration
}

function tokenMarketPayload(opts: {
  ohlc?: ReturnType<typeof recentOhlcSeries>
  priceHistory?: ReturnType<typeof recentTimestampedAmounts>
  historicalVolume?: ReturnType<typeof recentTimestampedAmounts>
  historicalTvl?: ReturnType<typeof recentTimestampedAmounts>
  /** Omit to avoid hook appending a fresh “current price” point (stale integration tests). */
  currentPrice?: number
  currentTvl?: number
}) {
  return {
    __typename: 'TokenMarket' as const,
    id: 'market-usdc',
    price:
      opts.currentPrice !== undefined
        ? {
            __typename: 'Amount' as const,
            id: 'spot',
            value: opts.currentPrice,
          }
        : null,
    ...(opts.ohlc !== undefined ? { ohlc: opts.ohlc } : {}),
    ...(opts.priceHistory !== undefined ? { priceHistory: opts.priceHistory } : {}),
    ...(opts.historicalVolume !== undefined ? { historicalVolume: opts.historicalVolume } : {}),
    ...(opts.historicalTvl !== undefined ? { historicalTvl: opts.historicalTvl } : {}),
    ...(opts.currentTvl !== undefined
      ? {
          totalValueLocked: {
            __typename: 'Amount' as const,
            id: 'tvl',
            value: opts.currentTvl,
            currency: 'USD',
          },
        }
      : {}),
  }
}

function tokenEntity(
  address: string,
  market: ReturnType<typeof tokenMarketPayload>,
) {
  return {
    __typename: 'Token' as const,
    id: `ETHEREUM_${address}`,
    address,
    chain: TDP_CHART_TEST_CHAIN,
    market,
  }
}

export function tokenPriceChartMock(
  address: string,
  ohlc: ReturnType<typeof recentOhlcSeries>,
  opts?: { duration?: HistoryDuration; currentPrice?: number; omitCurrentPrice?: boolean },
): MockedResponse {
  const duration = opts?.duration ?? HistoryDuration.Day
  const match = tokenChartVariablesMatch(address, duration)
  const currentPrice = opts?.omitCurrentPrice
    ? undefined
    : (opts?.currentPrice ?? 1.05)
  return {
    request: { query: TokenPriceDocument },
    variableMatcher: (v) => match(v) && v.fallback === false,
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: {
      data: {
        token: tokenEntity(address, tokenMarketPayload({ ohlc, currentPrice })),
      },
    },
  }
}

export function tokenVolumeChartMock(
  address: string,
  historicalVolume: ReturnType<typeof recentTimestampedAmounts>,
  duration: HistoryDuration = HistoryDuration.Day,
): MockedResponse {
  return {
    request: { query: TokenHistoricalVolumesDocument },
    variableMatcher: tokenChartVariablesMatch(address, duration),
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: {
      data: {
        token: tokenEntity(address, tokenMarketPayload({ historicalVolume })),
      },
    },
  }
}

export function tokenTvlChartMock(
  address: string,
  historicalTvl: ReturnType<typeof recentTimestampedAmounts>,
  duration: HistoryDuration = HistoryDuration.Day,
  currentTvl?: number,
): MockedResponse {
  return {
    request: { query: TokenHistoricalTvlsDocument },
    variableMatcher: tokenChartVariablesMatch(address, duration),
    maxUsageCount: Number.MAX_SAFE_INTEGER,
    result: {
      data: {
        token: tokenEntity(
          address,
          tokenMarketPayload({ historicalTvl, currentTvl: currentTvl ?? historicalTvl.at(-1)?.value }),
        ),
      },
    },
  }
}

export function tdpChartApolloMocks(
  address: string,
  opts: {
    ohlc?: ReturnType<typeof recentOhlcSeries>
    historicalVolume?: ReturnType<typeof recentTimestampedAmounts>
    historicalTvl?: ReturnType<typeof recentTimestampedAmounts>
    duration?: HistoryDuration
  },
): MockedResponse[] {
  const duration = opts.duration ?? HistoryDuration.Day
  const mocks: MockedResponse[] = []
  if (opts.ohlc) {
    mocks.push(tokenPriceChartMock(address, opts.ohlc, { duration }))
  }
  if (opts.historicalVolume) {
    mocks.push(tokenVolumeChartMock(address, opts.historicalVolume, duration))
  }
  if (opts.historicalTvl) {
    mocks.push(tokenTvlChartMock(address, opts.historicalTvl, duration))
  }
  return mocks
}

/** Minimal `LoadedTDPContext` for mounting `ChartSection` under `TDPProvider`. */
export function buildMinimalTdpContext(
  chartState: LoadedTDPContext['chartState'],
  overrides: Partial<LoadedTDPContext> = {},
): LoadedTDPContext {
  return {
    address: TDP_CHART_TEST_TOKEN_ADDRESS,
    currency: USDC_MAINNET,
    currencyChain: TDP_CHART_TEST_CHAIN,
    currencyChainId: UniverseChainId.Mainnet,
    currencyWasFetchedOnChain: false,
    tokenQuery: createMockTokenWebQueryWithoutData(),
    chartState,
    multiChainMap: {},
    ...overrides,
  }
}

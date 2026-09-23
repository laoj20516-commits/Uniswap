import type { MockedResponse } from '@apollo/client/testing'
import userEvent from '@testing-library/user-event'
import { useLiquidityBarData } from 'features/Liquidity/charts/LiquidityChart'
import ChartSection from 'components/Pools/PoolDetails/ChartSection/index'
import type { PoolData } from 'graphql/data/pools/usePoolData'
import { V2_BIPS } from 'graphql/data/pools/useTopPools'
import {
  GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS,
  GRAPHQL_POOL_CHART_DUMMY_POOL_ID,
} from 'graphql/poolChartQueryConstants'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import {
  installIntersectingIntersectionObserver,
  restoreIntersectionObserver,
} from 'test-utils/intersectionObserverIntersectingPolyfill'
import { createMockUsdcWethPoolData } from 'test-utils/poolDataTestDoubles'
import { validBEPoolToken0, validBEPoolToken1, validParams } from 'test-utils/pools/fixtures'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import {
  Chain,
  HistoryDuration,
  PoolPriceHistoryDocument,
  PoolVolumeHistoryDocument,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('features/Liquidity/charts/LiquidityChart', () => {
  const actual = jest.requireActual('features/Liquidity/charts/LiquidityChart')
  return {
    ...actual,
    useLiquidityBarData: jest.fn(),
  }
})

jest.mock('uniswap/src/data/rest/getPools', () => ({
  useGetPoolsByTokens: () => ({
    data: undefined,
    isLoading: false,
    isFetching: false,
    isError: false,
  }),
}))

const mockedUseLiquidityBarData = useLiquidityBarData as jest.MockedFunction<typeof useLiquidityBarData>

let previousIntersectionObserverCtor: typeof IntersectionObserver

function poolChartVariablesMatch(poolAddressLower: string) {
  return (v: Record<string, unknown>) => {
    const addr = String(v.poolAddress ?? '').toLowerCase()
    return (
      v.chain === Chain.Ethereum &&
      addr === poolAddressLower &&
      addr !== GRAPHQL_POOL_CHART_DUMMY_ETHEREUM_ADDRESS &&
      v.poolId === GRAPHQL_POOL_CHART_DUMMY_POOL_ID &&
      v.duration === HistoryDuration.Day &&
      v.isV2 === true &&
      v.isV3 === false &&
      v.isV4 === false
    )
  }
}

function recentTimestampedAmounts(count: number, endTs: number, stepSec: number) {
  return Array.from({ length: count }, (_, i) => ({
    __typename: 'TimestampedAmount' as const,
    id: `vol-${i}`,
    value: 1000 + i * 50,
    timestamp: endTs - (count - 1 - i) * stepSec,
  }))
}

function recentPoolPrices(count: number, endTs: number, stepSec: number) {
  return Array.from({ length: count }, (_, i) => ({
    __typename: 'TimestampedPoolPrice' as const,
    id: `px-${i}`,
    token0Price: 2000 + i,
    token1Price: 0.0005 + i * 0.00001,
    timestamp: endTs - (count - 1 - i) * stepSec,
  }))
}

function v2PoolChartMocks(poolAddress: string, volumeHistory: unknown[], priceHistory: unknown[]): MockedResponse[] {
  const match = poolChartVariablesMatch(poolAddress.toLowerCase())
  return [
    {
      request: { query: PoolVolumeHistoryDocument },
      variableMatcher: match,
      maxUsageCount: Number.MAX_SAFE_INTEGER,
      result: {
        data: {
          v2Pair: {
            __typename: 'V2Pair' as const,
            id: `${Chain.Ethereum}_${poolAddress}`,
            historicalVolume: volumeHistory,
          },
        },
      },
    },
    {
      request: { query: PoolPriceHistoryDocument },
      variableMatcher: match,
      maxUsageCount: Number.MAX_SAFE_INTEGER,
      result: {
        data: {
          v2Pair: {
            __typename: 'V2Pair' as const,
            id: `${Chain.Ethereum}_${poolAddress}`,
            priceHistory,
          },
        },
      },
    },
  ]
}

function buildV2PoolData(overrides: Partial<PoolData> = {}): PoolData {
  return {
    idOrAddress: validParams.poolAddress,
    feeTier: V2_BIPS,
    protocolVersion: ProtocolVersion.V2,
    token0: validBEPoolToken0,
    token1: validBEPoolToken1,
    ...overrides,
  }
}

describe('ChartSection (PDP)', () => {
  beforeAll(() => {
    previousIntersectionObserverCtor = installIntersectingIntersectionObserver()
  })

  afterAll(() => {
    restoreIntersectionObserver(previousIntersectionObserverCtor)
  })

  beforeEach(() => {
    mockedUseLiquidityBarData.mockReturnValue({
      tickData: undefined,
      loading: false,
      activeTick: undefined,
    })
  })

  it('renders a chart skeleton when pool chain is missing even if pool data exists', async () => {
    await renderAndFlush(
      <ChartSection poolData={buildV2PoolData()} loading={false} isReversed={false} />,
      { apolloMocks: [] },
    )
    await flushMockedApolloMacrotasks()
    const root = screen.getByTestId(TestID.PdpChartContainer)
    expect(root.querySelector('svg')).toBeTruthy()
  })

  it('renders a V2 volume chart from real PoolVolumeHistory / PoolPriceHistory queries (no hook mocks)', async () => {
    const poolAddress = validParams.poolAddress.toLowerCase()
    const endTs = Math.floor(Date.now() / 1000)
    const volumes = recentTimestampedAmounts(5, endTs, 120)
    const prices = recentPoolPrices(5, endTs, 120)
    await renderAndFlush(
      <ChartSection
        poolData={buildV2PoolData()}
        loading={false}
        isReversed={false}
        chain={Chain.Ethereum}
      />,
      { apolloMocks: v2PoolChartMocks(poolAddress, volumes, prices) },
    )
    await flushMockedApolloMacrotasks()
    const root = await waitFor(() => screen.getByTestId(TestID.PdpChartContainer))
    await waitFor(() => {
      expect(root.querySelector('canvas')).toBeTruthy()
    })
    expect(screen.getByText(/Past day/i)).toBeInTheDocument()
    expect(screen.queryByText(/Unable to display historical data for the current pool/i)).not.toBeInTheDocument()
  })

  it('shows pool chart error copy when volume history is empty (invalid data quality)', async () => {
    const poolAddress = validParams.poolAddress.toLowerCase()
    await renderAndFlush(
      <ChartSection
        poolData={buildV2PoolData()}
        loading={false}
        isReversed={false}
        chain={Chain.Ethereum}
      />,
      {
        apolloMocks: v2PoolChartMocks(poolAddress, [], recentPoolPrices(5, Math.floor(Date.now() / 1000), 120)),
      },
    )
    await flushMockedApolloMacrotasks()
    expect(await screen.findByText(/Unable to display historical data for the current pool/i)).toBeInTheDocument()
  })

  it('should not render literal undefined in Liquidity heading when activeRangeData is missing', async () => {
    mockedUseLiquidityBarData.mockReturnValue({
      tickData: {
        barData: [],
        activeRangeData: undefined,
        activeRangePercentage: undefined,
      },
      loading: false,
      activeTick: undefined,
    })

    await renderAndFlush(
      <ChartSection
        poolData={createMockUsdcWethPoolData()}
        loading={false}
        isReversed={false}
        chain={Chain.Ethereum}
      />,
      { apolloMocks: [] },
    )
    await flushMockedApolloMacrotasks()

    // Chart type dropdown label + button both expose "Volume"; open via the first match.
    await userEvent.click(screen.getAllByText(/^Volume$/i)[0])
    const liquidityOptions = await screen.findAllByText(/^Liquidity$/i)
    await userEvent.click(liquidityOptions[liquidityOptions.length - 1])

    expect(await screen.findByText(/1 USDC = — WETH/i)).toBeInTheDocument()
    expect(screen.getByText(/1 WETH = — USDC/i)).toBeInTheDocument()
    expect(screen.queryByText(/undefined/i)).not.toBeInTheDocument()
  })
})

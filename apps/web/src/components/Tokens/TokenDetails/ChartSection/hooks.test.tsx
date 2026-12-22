import { ChartType, PriceChartType } from 'components/Charts/utils'
import {
  isSpotCompatibleWithChartSeries,
  useTDPPriceChartData,
  useTDPTVLChartData,
  useTDPVolumeChartData,
} from 'components/Tokens/TokenDetails/ChartSection/hooks'
import { DataQuality } from 'components/Tokens/TokenDetails/ChartSection/util'
import {
  recentOhlcSeries,
  recentTimestampedAmounts,
  TDP_CHART_TEST_CHAIN,
  TDP_CHART_TEST_TOKEN_ADDRESS,
  tokenPriceChartMock,
  tokenTvlChartMock,
  tokenVolumeChartMock,
} from 'test-utils/tdpChartTestFixtures'
import { flushMockedApolloMacrotasks, waitForInAct } from 'test-utils/apolloMockFlush'
import { renderTdpChartHookAndFlush } from 'test-utils/tdpChartTestRender'
import { HistoryDuration } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

jest.mock('lib/styled-components', () =>
  jest.requireActual<typeof import('test-utils/mockLibStyledComponents')>(
    'test-utils/mockLibStyledComponents',
  ).createLibStyledComponentsMock({
    neutral1: '#FFFFFF',
    neutral3: '#555555',
    surface3: '#333333',
  }),
)

const chartVars = {
  chain: TDP_CHART_TEST_CHAIN,
  address: TDP_CHART_TEST_TOKEN_ADDRESS,
  duration: HistoryDuration.Day,
}

describe('isSpotCompatibleWithChartSeries', () => {
  it('should accept spot within 10x of last close', () => {
    expect(isSpotCompatibleWithChartSeries(1.05, [{ close: 1 }])).toBe(true)
    expect(isSpotCompatibleWithChartSeries(9, [{ close: 1 }])).toBe(true)
  })

  it('should reject ETH-scale spot against stablecoin OHLC', () => {
    expect(isSpotCompatibleWithChartSeries(3500, [{ close: 1 }])).toBe(false)
    expect(isSpotCompatibleWithChartSeries(0.01, [{ close: 1 }])).toBe(false)
  })
})

describe('TDP ChartSection hooks', () => {
  const envWritable = process.env as Record<string, string | undefined>
  const prevFixture = envWritable.REACT_APP_CHART_PRICE_FIXTURE

  beforeEach(() => {
    delete envWritable.REACT_APP_CHART_PRICE_FIXTURE
  })

  afterEach(() => {
    if (prevFixture === undefined) {
      delete envWritable.REACT_APP_CHART_PRICE_FIXTURE
    } else {
      envWritable.REACT_APP_CHART_PRICE_FIXTURE = prevFixture
    }
  })

  describe('useTDPPriceChartData', () => {
    it('should map TokenPrice OHLC into entries with valid data quality when skip is false', async () => {
      const endTs = Math.floor(Date.now() / 1000)
      const ohlc = recentOhlcSeries(5, endTs, 120)
      const { result } = await renderTdpChartHookAndFlush(
        () => useTDPPriceChartData(chartVars, false, PriceChartType.LINE),
        [tokenPriceChartMock(TDP_CHART_TEST_TOKEN_ADDRESS, ohlc)],
      )
      await flushMockedApolloMacrotasks()
      await waitForInAct(() => !result.current.loading && result.current.entries.length >= 3)
      expect(result.current.chartType).toBe(ChartType.PRICE)
      expect(result.current.entries.length).toBeGreaterThanOrEqual(3)
      expect(result.current.dataQuality).toBe(DataQuality.VALID)
      expect(result.current.loading).toBe(false)
    })

    it('should return invalid data quality when fewer than three price points are returned', async () => {
      const endTs = Math.floor(Date.now() / 1000)
      const ohlc = recentOhlcSeries(2, endTs, 120)
      const { result } = await renderTdpChartHookAndFlush(
        () => useTDPPriceChartData(chartVars, false, PriceChartType.LINE),
        [tokenPriceChartMock(TDP_CHART_TEST_TOKEN_ADDRESS, ohlc)],
      )
      await flushMockedApolloMacrotasks()
      await waitForInAct(() => !result.current.loading)
      expect(result.current.entries).toHaveLength(2)
      expect(result.current.dataQuality).toBe(DataQuality.INVALID)
    })

    it('should return stale data quality when the latest point is older than the price staleness threshold', async () => {
      const endTs = Math.floor(Date.now() / 1000) - 3600
      const ohlc = recentOhlcSeries(5, endTs, 120)
      const { result } = await renderTdpChartHookAndFlush(
        () => useTDPPriceChartData(chartVars, false, PriceChartType.LINE),
        [tokenPriceChartMock(TDP_CHART_TEST_TOKEN_ADDRESS, ohlc, { omitCurrentPrice: true })],
      )
      await flushMockedApolloMacrotasks()
      await waitForInAct(() => !result.current.loading && result.current.entries.length >= 3)
      expect(result.current.dataQuality).toBe(DataQuality.STALE)
    })

    it('should not query when skip is true', async () => {
      const { result } = await renderTdpChartHookAndFlush(
        () => useTDPPriceChartData(chartVars, true, PriceChartType.LINE),
        [],
      )
      await flushMockedApolloMacrotasks()
      expect(result.current.entries).toEqual([])
      expect(result.current.loading).toBe(false)
    })
  })

  describe('useTDPVolumeChartData', () => {
    it('should map TokenHistoricalVolumes into histogram entries', async () => {
      const endTs = Math.floor(Date.now() / 1000)
      const volumes = recentTimestampedAmounts(5, endTs, 120)
      const { result } = await renderTdpChartHookAndFlush(
        () => useTDPVolumeChartData(chartVars, false),
        [tokenVolumeChartMock(TDP_CHART_TEST_TOKEN_ADDRESS, volumes)],
      )
      await flushMockedApolloMacrotasks()
      await waitForInAct(() => !result.current.loading)
      expect(result.current.chartType).toBe(ChartType.VOLUME)
      expect(result.current.entries).toHaveLength(5)
      expect(result.current.dataQuality).toBe(DataQuality.VALID)
    })
  })

  describe('useTDPTVLChartData', () => {
    it('should map TokenHistoricalTvls into stacked line entries', async () => {
      const endTs = Math.floor(Date.now() / 1000)
      const tvls = recentTimestampedAmounts(5, endTs, 120)
      const { result } = await renderTdpChartHookAndFlush(
        () => useTDPTVLChartData(chartVars, false),
        [tokenTvlChartMock(TDP_CHART_TEST_TOKEN_ADDRESS, tvls)],
      )
      await flushMockedApolloMacrotasks()
      await waitForInAct(() => !result.current.loading)
      expect(result.current.chartType).toBe(ChartType.TVL)
      expect(result.current.entries).toHaveLength(5)
      expect(result.current.dataQuality).toBe(DataQuality.VALID)
    })
  })
})

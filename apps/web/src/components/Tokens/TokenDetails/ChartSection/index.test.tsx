import { fireEvent } from '@testing-library/react'
import { ChartType } from 'components/Charts/utils'
import ChartSection, { useCreateTDPChartState } from 'components/Tokens/TokenDetails/ChartSection/index'
import {
  buildMinimalTdpContext,
  recentOhlcSeries,
  recentTimestampedAmounts,
  TDP_CHART_TEST_CHAIN,
  TDP_CHART_TEST_TOKEN_ADDRESS,
  tdpChartApolloMocks,
  tokenPriceChartMock,
} from 'test-utils/tdpChartTestFixtures'
import { renderTdpChartSectionAndFlush } from 'test-utils/tdpChartTestRender'
import { TDPProvider } from 'pages/TokenDetails/TDPContext'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import {
  installIntersectingIntersectionObserver,
  restoreIntersectionObserver,
} from 'test-utils/intersectionObserverIntersectingPolyfill'
import { screen, waitFor } from '@testing-library/react'
import { chartShellTestIds } from 'uniswap/src/components/charts/chartShellTestIds'
import { mocked } from 'test-utils/mocked'
import { createMockMediaState } from 'test-utils/mockMediaSize'
import { useMedia } from 'ui/src/tamagui/useMedia'

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

jest.mock('uniswap/src/features/language/hooks', () => ({
  useCurrentLocale: jest.fn(() => 'en-US'),
}))

jest.mock('components/Charts/hooks', () => ({
  useHeaderDateFormatter: () => () => '',
}))

jest.mock('utils/formatNumbers', () => {
  const actual = jest.requireActual<typeof import('utils/formatNumbers')>('utils/formatNumbers')
  const stubFormatter = {
    formatFiatPrice: ({ price }: { price?: number }) => String(price ?? ''),
    formatDelta: () => '0.00%',
    formatNumber: ({ input }: { input?: number }) => String(input ?? ''),
  }
  return {
    ...actual,
    useFormatter: () => stubFormatter,
  }
})

jest.mock('lib/styled-components', () =>
  jest.requireActual<typeof import('test-utils/mockLibStyledComponents')>(
    'test-utils/mockLibStyledComponents',
  ).createLibStyledComponentsMock({
    neutral1: '#FFFFFF',
    neutral2: '#999999',
    neutral3: '#555555',
    surface1: '#000000',
    surface2: '#111111',
    surface3: '#333333',
    accent1: '#FF007A',
    grids: { xs: '4px', sm: '8px', md: '12px', lg: '24px', xl: '32px' },
  }),
)

function TDPChartSectionHarness() {
  const chartState = useCreateTDPChartState(TDP_CHART_TEST_TOKEN_ADDRESS, TDP_CHART_TEST_CHAIN)
  const contextValue = buildMinimalTdpContext(chartState)
  return (
    <TDPProvider contextValue={contextValue}>
      <ChartSection />
    </TDPProvider>
  )
}

function getTdpChartContainer(chartType: ChartType): HTMLElement {
  const node = document.querySelector(`[data-cy="tdp-${chartType}-chart-container"]`)
  if (!node) {
    throw new Error(`Missing [data-cy="tdp-${chartType}-chart-container"]`)
  }
  return node as HTMLElement
}

let previousIntersectionObserverCtor: typeof IntersectionObserver

describe('ChartSection (TDP)', () => {
  const envWritable = process.env as Record<string, string | undefined>
  const prevFixture = envWritable.REACT_APP_CHART_PRICE_FIXTURE

  beforeAll(() => {
    previousIntersectionObserverCtor = installIntersectingIntersectionObserver()
  })

  afterAll(() => {
    restoreIntersectionObserver(previousIntersectionObserverCtor)
  })

  beforeEach(() => {
    delete envWritable.REACT_APP_CHART_PRICE_FIXTURE
    mocked(useMedia).mockReturnValue(createMockMediaState({ lg: false }))
  })

  afterEach(() => {
    if (prevFixture === undefined) {
      delete envWritable.REACT_APP_CHART_PRICE_FIXTURE
    } else {
      envWritable.REACT_APP_CHART_PRICE_FIXTURE = prevFixture
    }
  })

  it('should render a price chart from real TokenPrice query (no hook mocks)', async () => {
    const endTs = Math.floor(Date.now() / 1000)
    const ohlc = recentOhlcSeries(5, endTs, 120)
    await renderTdpChartSectionAndFlush(
      <TDPChartSectionHarness />,
      tdpChartApolloMocks(TDP_CHART_TEST_TOKEN_ADDRESS, { ohlc }),
    )
    await flushMockedApolloMacrotasks()

    const root = await waitFor(() => getTdpChartContainer(ChartType.PRICE))
    await waitFor(() => {
      expect(root.querySelector('canvas')).toBeTruthy()
    })
    expect(screen.getByText('1D')).toBeInTheDocument()
    expect(screen.queryByText(/No price history is available for this token/i)).not.toBeInTheDocument()
  })

  it('should show token price history error when OHLC has fewer than three points', async () => {
    const endTs = Math.floor(Date.now() / 1000)
    const ohlc = recentOhlcSeries(2, endTs, 120)
    await renderTdpChartSectionAndFlush(
      <TDPChartSectionHarness />,
      tdpChartApolloMocks(TDP_CHART_TEST_TOKEN_ADDRESS, { ohlc }),
    )
    await flushMockedApolloMacrotasks()
    expect(
      await screen.findByText(/No price history is available for this token/i),
    ).toBeInTheDocument()
  })

  it('should render stale banner when price data is older than the staleness threshold (WEB-3739)', async () => {
    const endTs = Math.floor(Date.now() / 1000) - 3600
    const ohlc = recentOhlcSeries(5, endTs, 120)
    await renderTdpChartSectionAndFlush(
      <TDPChartSectionHarness />,
      [tokenPriceChartMock(TDP_CHART_TEST_TOKEN_ADDRESS, ohlc, { omitCurrentPrice: true })],
    )
    await flushMockedApolloMacrotasks()
    expect(await screen.findByTestId(chartShellTestIds.staleBanner)).toBeInTheDocument()
    expect(screen.getByText(/Data may be outdated/i)).toBeInTheDocument()
  })

  it('should switch to volume chart when chart type dropdown selects Volume', async () => {
    const endTs = Math.floor(Date.now() / 1000)
    const ohlc = recentOhlcSeries(5, endTs, 120)
    const volumes = recentTimestampedAmounts(5, endTs, 120)
    const mocks = tdpChartApolloMocks(TDP_CHART_TEST_TOKEN_ADDRESS, { ohlc, historicalVolume: volumes })

    await renderTdpChartSectionAndFlush(<TDPChartSectionHarness />, mocks)
    await flushMockedApolloMacrotasks()
    await waitFor(() => getTdpChartContainer(ChartType.PRICE))

    fireEvent.click(screen.getAllByText('Price')[0]!)
    fireEvent.click(screen.getByText('Volume'))

    await waitFor(() => {
      expect(getTdpChartContainer(ChartType.VOLUME)).toBeInTheDocument()
    })
    expect(screen.queryByText(/Unable to display historical data for the current token/i)).not.toBeInTheDocument()
  })
})

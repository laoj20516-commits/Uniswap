/**
 * Chart shell: stale plot styling (WEB-3739) + touch handler typing (TouchableAreaEvent).
 * No-op `Model` 注入见 `test-utils/jestNoOpChartModelTestDoubles`（对齐 `jestNockCompatibleFetch` 透传思路）。
 */

jest.mock('hooks/useOnClickOutside', () => ({
  useOnClickOutside: jest.fn(),
}))

jest.mock('lib/styled-components', () =>
  jest.requireActual<typeof import('test-utils/mockLibStyledComponents')>(
    'test-utils/mockLibStyledComponents',
  ).createLibStyledComponentsMock({
    neutral1: '#FFFFFF',
    neutral2: '#999999',
    surface3: '#333333',
    accent1: '#FF007A',
    background: '#000000',
  }),
)

jest.mock('uniswap/src/features/language/hooks', () => ({
  useCurrentLocale: jest.fn(() => 'en-US'),
}))

jest.mock('utils/formatNumbers', () => ({
  useFormatter: jest.fn(() => ({
    formatFiatPrice: ({ price }: { price: number }) => String(price),
  })),
}))

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import type { UTCTimestamp } from 'lightweight-charts'
import { Chart, type ChartDataParams } from 'components/Charts/ChartModel'
import { CHART_STALE_VISUAL_PROPS } from 'components/Charts/chartStaleVisual'
import { chartShellTestIds } from 'uniswap/src/components/charts/chartShellTestIds'
import { SharedUIUniswapProvider } from 'ui/src/test/render'
import { useMedia } from 'ui/src/tamagui/useMedia'
import {
  asChartModelCtor,
  createNoOpChartModelCtor,
} from 'test-utils/jestNoOpChartModelTestDoubles'
import { createMockMediaState } from 'test-utils/mockMediaSize'
import { mocked } from 'test-utils/mocked'

type TestPoint = { time: UTCTimestamp; value: number }

const NoOpChartModel = createNoOpChartModelCtor<TestPoint>()
const NoOpChartModelForChart = asChartModelCtor(NoOpChartModel)

const sampleParams: ChartDataParams<TestPoint> = {
  data: [
    { time: 1 as UTCTimestamp, value: 10 },
    { time: 2 as UTCTimestamp, value: 20 },
  ],
  stale: false,
}

function renderChart(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('Chart stale UI (WEB-3739)', () => {
  beforeEach(() => {
    mocked(useMedia).mockReturnValue(createMockMediaState({ lg: false }))
  })

  it('should render stale banner and de-emphasize plot when params.stale is true', () => {
    renderChart(
      <Chart
        Model={NoOpChartModelForChart}
        params={{ ...sampleParams, stale: true }}
        height={200}
      />,
    )

    expect(screen.getByTestId(chartShellTestIds.staleBanner)).toBeInTheDocument()
    const plot = screen.getByTestId(chartShellTestIds.plotArea)
    expect(plot.style.opacity).toBe(String(CHART_STALE_VISUAL_PROPS.opacity))
    expect(plot.style.filter).toBe(CHART_STALE_VISUAL_PROPS.filter)
  })

  it('should not render stale banner or plot de-emphasis when params.stale is false', () => {
    renderChart(
      <Chart
        Model={NoOpChartModelForChart}
        params={{ ...sampleParams, stale: false }}
        height={200}
      />,
    )

    expect(screen.queryByTestId(chartShellTestIds.staleBanner)).not.toBeInTheDocument()
    const plot = screen.getByTestId(chartShellTestIds.plotArea)
    expect(plot).not.toHaveStyle({ filter: 'grayscale(1)' })
  })
})

describe('Chart touch panning', () => {
  beforeEach(() => {
    mocked(useMedia).mockReturnValue(createMockMediaState({ lg: false }))
  })

  it('should render plot area when disableChartTouchPanning is enabled', () => {
    renderChart(
      <Chart
        Model={NoOpChartModelForChart}
        params={sampleParams}
        height={200}
        disableChartTouchPanning
      />,
    )

    expect(screen.getByTestId(chartShellTestIds.plotArea)).toBeInTheDocument()
  })
})

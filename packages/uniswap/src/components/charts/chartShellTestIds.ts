import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Shared chart shell locator ids for web (`data-testid`), mobile, and extension (`testID`).
 * Plot + stale banner are owned by the chart shell; chart-type-specific ids (e.g. TDP containers) stay app-local.
 */
export const chartShellTestIds = {
  plotArea: TestID.ChartPlotArea,
  staleBanner: TestID.ChartStaleBanner,
} as const

/** Web chart plot shell (`ChartModel` uses a native `div` for lightweight-charts). */
export function chartShellPlotAreaWebTestProps(): {
  'data-testid': typeof chartShellTestIds.plotArea
} {
  return { 'data-testid': chartShellTestIds.plotArea }
}

/** Native chart plot shell (`testID` only — do not pass to DOM `div`). */
export function chartShellPlotAreaNativeTestProps(): {
  testID: typeof chartShellTestIds.plotArea
} {
  return { testID: chartShellTestIds.plotArea }
}

/** Web `data-testid` + native `testID` for WEB-3739 stale banner. */
export function chartShellStaleBannerTestProps(): {
  testID: typeof chartShellTestIds.staleBanner
  'data-testid': typeof chartShellTestIds.staleBanner
} {
  return {
    testID: chartShellTestIds.staleBanner,
    'data-testid': chartShellTestIds.staleBanner,
  }
}

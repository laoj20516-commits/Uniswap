import type { Locator, Page } from '@playwright/test'
import { chartShellTestIds } from 'uniswap/src/components/charts/chartShellTestIds'

/** Plot container from shared chart shell (`ChartModel` on web). */
export function chartPlotAreaLocator(page: Page): Locator {
  return page.getByTestId(chartShellTestIds.plotArea)
}

/** WEB-3739 stale-data banner on shared chart shell. */
export function chartStaleBannerLocator(page: Page): Locator {
  return page.getByTestId(chartShellTestIds.staleBanner)
}

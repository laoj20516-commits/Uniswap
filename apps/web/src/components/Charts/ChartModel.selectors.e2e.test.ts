import { expect, test } from 'playwright/fixtures'
import { chartShellTestIds } from 'uniswap/src/components/charts/chartShellTestIds'
import {
  chartPlotAreaLocator,
  chartStaleBannerLocator,
} from 'playwright/selectors/chartShell'

/**
 * Exercises Playwright locators against the same ids the chart shell renders (WEB-3739).
 * Static HTML avoids lightweight-charts / GraphQL so selectors stay stable in CI.
 */
test.describe('Chart shell selectors (WEB-3739)', () => {
  test('plot area and stale banner locators resolve', async ({ page }) => {
    await page.setContent(`
      <!DOCTYPE html><html><body>
        <div data-testid="${chartShellTestIds.plotArea}"
          style="opacity: 0.6; filter: grayscale(1);">
          <div data-testid="${chartShellTestIds.staleBanner}">Data may be outdated</div>
        </div>
      </body></html>
    `)

    await expect(chartPlotAreaLocator(page)).toBeVisible()
    await expect(chartStaleBannerLocator(page)).toBeVisible()
    await expect(chartStaleBannerLocator(page)).toHaveText(/Data may be outdated/i)
    await expect(chartPlotAreaLocator(page)).toHaveCSS('opacity', '0.6')
    await expect(chartPlotAreaLocator(page)).toHaveCSS('filter', 'grayscale(1)')
  })

  test('stale banner locator is absent when not rendered', async ({ page }) => {
    await page.setContent(`
      <!DOCTYPE html><html><body>
        <div data-testid="${chartShellTestIds.plotArea}" style="opacity: 1;"></div>
      </body></html>
    `)
    await expect(chartPlotAreaLocator(page)).toBeAttached()
    await expect(chartStaleBannerLocator(page)).toHaveCount(0)
  })
})

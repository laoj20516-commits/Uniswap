import { expect, test } from 'playwright/fixtures'
import { outageBannerCloseTestIds } from 'components/Banner/Outage/outageBannerTestIds'
import {
  outageBannerCloseLegacyLocator,
  outageBannerCloseLocator,
} from 'playwright/selectors/outageBannerClose'

/**
 * Exercises `page.locator(\`[data-testid-close="${…}"]\`)` against the same ids the app renders.
 * Uses minimal static HTML so we do not depend on feature flags / GraphQL outage state.
 */
test.describe('Outage banner close selectors', () => {
  test('uniswap: data-testid-close locator resolves and clicks', async ({ page }) => {
    const { legacy, close } = outageBannerCloseTestIds.uniswap
    await page.setContent(`
      <!DOCTYPE html><html><body>
        <button type="button" data-testid="${legacy}" data-testid-close="${close}"
          onclick="this.setAttribute('data-was-clicked','true')">Close</button>
      </body></html>
    `)

    await expect(outageBannerCloseLocator(page, 'uniswap')).toBeVisible()
    await expect(
      page.locator(`[data-testid-close="${outageBannerCloseTestIds.uniswap.close}"]`),
    ).toBeVisible()

    await outageBannerCloseLocator(page, 'uniswap').click()
    await expect(page.locator('button[data-was-clicked="true"]')).toBeAttached()
  })

  test('monad: data-testid-close locator resolves', async ({ page }) => {
    const { legacy, close } = outageBannerCloseTestIds.monad
    await page.setContent(`
      <!DOCTYPE html><html><body>
        <button type="button" data-testid="${legacy}" data-testid-close="${close}">Close</button>
      </body></html>
    `)
    await expect(outageBannerCloseLocator(page, 'monad')).toBeVisible()
  })

  test('legacy data-testid locator still resolves same node', async ({ page }) => {
    const { legacy, close } = outageBannerCloseTestIds.uniswap
    await page.setContent(`
      <!DOCTYPE html><html><body>
        <button type="button" data-testid="${legacy}" data-testid-close="${close}">Close</button>
      </body></html>
    `)
    await expect(outageBannerCloseLegacyLocator(page, 'uniswap')).toHaveCount(1)
    await expect(outageBannerCloseLocator(page, 'uniswap')).toHaveCount(1)
  })
})

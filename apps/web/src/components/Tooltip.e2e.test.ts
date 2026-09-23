import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { E2E_UI_MICRO_INTERACTION_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { gotoE2eHarness } from 'playwright/utils/e2eAppNavigation'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const TOOLTIP_HARNESS_PATH = '/__playwright__/tooltip'

test.describe('MouseoverTooltip (real react-popper + portal)', () => {
  test.beforeEach(async ({ page }) => {
    await gotoE2eHarness(
      page,
      withEagerlyConnectDisabled(TOOLTIP_HARNESS_PATH),
      TestID.TooltipE2ETrigger,
    )
  })

  test('should show portaled tooltip with popper placement after hover', async ({ page }) => {
    const trigger = page.getByTestId(TestID.TooltipE2ETrigger)
    const body = page.getByTestId(TestID.TooltipE2EBody)

    await expect(body).toBeHidden()
    await trigger.hover()
    await expect(body).toBeVisible({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })

    const popperSurface = page.locator('[data-popper-placement]').first()
    await expect(popperSurface).toBeVisible()
    await expect(popperSurface).toHaveAttribute('data-popper-placement', /./)

    const mountedOutsideRoot = await body.evaluate((el) => {
      const root = document.getElementById('root')
      return root ? !root.contains(el) : true
    })
    expect(mountedOutsideRoot).toBe(true)
  })

  test('should hide tooltip after pointer leaves anchor', async ({ page }) => {
    const trigger = page.getByTestId(TestID.TooltipE2ETrigger)
    const body = page.getByTestId(TestID.TooltipE2EBody)

    await trigger.hover()
    await expect(body).toBeVisible({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })

    await page.mouse.move(0, 0)
    await expect(body).toBeHidden({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })
  })

  test('should keep tooltip open when moving from anchor onto tooltip surface', async ({ page }) => {
    const trigger = page.getByTestId(TestID.TooltipE2ETrigger)
    const body = page.getByTestId(TestID.TooltipE2EBody)

    await trigger.hover()
    await expect(body).toBeVisible({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })

    const bodyBox = await body.boundingBox()
    if (!bodyBox) {
      throw new Error('Tooltip body has no layout box after hover')
    }

    await page.mouse.move(bodyBox.x + bodyBox.width / 2, bodyBox.y + bodyBox.height / 2)
    await expect(body).toBeVisible({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })
  })
})

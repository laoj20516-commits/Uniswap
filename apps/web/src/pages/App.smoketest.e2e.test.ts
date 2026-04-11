import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

// Note: only run critical tests in this file
// this file will block merging PRs if it fails
// More comprehensive tests should be located in web/src/pages/**.e2e.test.ts

test.describe('App', () => {
  test('should load swap page', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/swap'))
    await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible()
  })

  test('statsig is healthy', async ({ page }) => {
    const flagName = getFeatureFlagName(FeatureFlags.DummyFlagTest, FeatureFlagClient.Web)

    await page.goto(withEagerlyConnectDisabled('/swap'))
    await page.getByTestId(TestID.DevFlagsBox).click({ timeout: 25_000 })
    await page.getByTestId(TestID.DevFlagsSettingsToggle).click()
    // FeatureFlagOption uses id `ff-${getFeatureFlagName(...)}` (a11y label htmlFor).
    // Modal + Statsig can lag; Dummy row only renders when `isPlaywrightEnv()` is true.
    const flagSelect = page.locator(`#ff-${flagName}`)
    await expect(flagSelect).toBeVisible({ timeout: 60_000 })
    // dummy flag should be enabled by default
    const isEnabled = await flagSelect.inputValue()
    await expect(isEnabled).toBe('Enabled')
    // disable the flag
    await flagSelect.selectOption('Disabled')
    const isDisabled = await flagSelect.inputValue()
    await expect(isDisabled).toBe('Disabled')
    await expect(page.getByTestId(TestID.DevFlagsBox)).toContainText(`${flagName}: false`, {
      timeout: 10_000,
    })
  })
})

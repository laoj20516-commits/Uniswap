/**
 * Pool / positions smoke (no Anvil). Shares worker `smokePage` with App smoketest when worker=1.
 */
import { expect } from 'playwright/fixtures'
import { smokeTest } from 'playwright/fixtures/smokeSerialPage'
import {
  REDIRECT_E2E_URL_TIMEOUT_MS,
  SMOKE_E2E_NAV_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { expectPositionsEmptyStateSmoke } from 'playwright/utils/e2eSmokeNavigation'

smokeTest.describe('Pool smoke', () => {
  smokeTest.describe.configure({ mode: 'serial' })

  smokeTest('positions empty state, create step, and legacy /pool redirect', async ({ smokePage }) => {
    await expectPositionsEmptyStateSmoke(smokePage)
    await smokePage.goto(withEagerlyConnectDisabled('/positions/create'), { waitUntil: 'domcontentloaded' })
    await expect(smokePage.getByRole('button', { name: /Choose token|选择代币/i })).toBeVisible({
      timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
    })
    await smokePage.goto(withEagerlyConnectDisabled('/pool'), { waitUntil: 'domcontentloaded' })
    await expect(smokePage).toHaveURL(/\/positions/, { timeout: REDIRECT_E2E_URL_TIMEOUT_MS })
  })
})

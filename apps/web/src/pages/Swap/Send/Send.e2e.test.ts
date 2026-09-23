import { expect, test } from 'playwright/fixtures'
import { SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  SEND_E2E_DEFAULT_PATH,
  getSendAmountInput,
  getSendRecipientInput,
} from 'pages/Swap/Send/sendE2e'

const SEND_UI_TIMEOUT_MS = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS

test.describe('Send form (disconnected)', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('loads send tab with amount field and recipient placeholder', async ({ page }) => {
    await page.goto(SEND_E2E_DEFAULT_PATH, { waitUntil: 'domcontentloaded' })

    await expect(page.getByText(/You.re sending/i)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
    await expect(getSendRecipientInput(page)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
    await expect(getSendAmountInput(page)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
    await expect(page.getByRole('button', { name: /^Connect wallet$/i })).toBeVisible({
      timeout: SEND_UI_TIMEOUT_MS,
    })
  })
})

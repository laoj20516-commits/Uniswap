import { expect, testWithAnvil as test } from 'playwright/fixtures/testWithAnvil'
import { SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  SEND_E2E_RECIPIENT_ADDRESS,
  fillSendAmount,
  fillSendRecipient,
  getSendAmountInput,
  getSendPrimaryButton,
  gotoSendPage,
  clickSendPrimary,
  openSendReviewModal,
} from 'pages/Swap/Send/sendE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const SEND_UI_TIMEOUT_MS = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS

test.describe('Send form — review / max / nav', () => {
  test.describe.configure({ timeout: SEND_UI_TIMEOUT_MS * 2 })

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('opens review modal with amount, recipient, and network cost', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)
    await fillSendAmount(page, '0.01')
    await fillSendRecipient(page, SEND_E2E_RECIPIENT_ADDRESS)
    await clickSendPrimary(page)

    await openSendReviewModal(page)
    await expect(page.getByText(/Review send/i)).toBeVisible()
    await expect(page.getByText(/Network cost/i)).toBeVisible()
    await expect(page.getByTestId(TestID.SendReviewModal).getByText(/0\.01/)).toBeVisible()
    await expect(page.getByTestId(TestID.SendReview)).toBeVisible()
  })

  test('max button fills the send amount input', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)
    await expect(page.getByText(/Balance:/i)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
    await expect(page.getByTestId(TestID.SetMaxInput)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
    await page.getByTestId(TestID.SetMaxInput).click()

    const amountInput = getSendAmountInput(page)
    await expect(amountInput).not.toHaveValue('')
    await expect(amountInput).not.toHaveValue('0')
  })

  test('navigates to send from swap trade tabs', async ({ page, anvil }) => {
    await gotoSendPage(page, '/swap', anvil)
    await page.getByRole('heading', { name: /^Send$/i }).click()
    await expect(page).toHaveURL(/\/send/)
    await expect(page.getByText(/You.re sending/i)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
  })

  test('review modal dismiss returns to send form', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)
    await fillSendAmount(page, '0.01')
    await fillSendRecipient(page, SEND_E2E_RECIPIENT_ADDRESS)
    await clickSendPrimary(page)
    await openSendReviewModal(page)

    await page.getByTestId(TestID.SendReviewModal).getByTestId(TestID.ConfirmationCloseIcon).click()
    await expect(page.getByTestId(TestID.SendReviewModal)).not.toBeVisible({
      timeout: SEND_UI_TIMEOUT_MS,
    })
    await expect(page.getByText(/You.re sending/i)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
    await expect(getSendPrimaryButton(page)).toHaveText(/^Send$/i, { timeout: SEND_UI_TIMEOUT_MS })
  })
})

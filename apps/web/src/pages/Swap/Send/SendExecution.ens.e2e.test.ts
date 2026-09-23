import { expect, testWithAnvil as test } from 'playwright/fixtures/testWithAnvil'
import {
  PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  SEND_E2E_ENS_RECIPIENT,
  SEND_E2E_ENS_RECIPIENT_ADDRESS,
  fillSendAmount,
  fillSendEnsRecipient,
  clickSendPrimary,
  gotoSendPage,
  openSendReviewModal,
  sendE2eEnsRecipientShortAddress,
} from 'pages/Swap/Send/sendE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const SEND_UI_TIMEOUT_MS = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS

/**
 * Forward ENS closed loop for Send: browser → `/api/rpc` → Anvil-first (hayden.eth warmup)
 * → useAddressFromEns → autocomplete confirm → review shows ENS + resolved address.
 */
test.describe('Send form — ENS recipient', () => {
  test.describe.configure({ timeout: SEND_UI_TIMEOUT_MS * 3 })

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('resolves hayden.eth and opens review', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)
    await fillSendAmount(page, '0.01')
    await fillSendEnsRecipient(page)

    await clickSendPrimary(page)
    await openSendReviewModal(page)

    await expect(page.getByText(/Review send/i)).toBeVisible()
    const review = page.getByTestId(TestID.SendReviewModal)
    await expect(review.getByText(SEND_E2E_ENS_RECIPIENT)).toBeVisible({
      timeout: PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
    })
    const haydenShort = `${SEND_E2E_ENS_RECIPIENT_ADDRESS.slice(0, 6)}...${SEND_E2E_ENS_RECIPIENT_ADDRESS.slice(-4)}`
    expect(sendE2eEnsRecipientShortAddress()).toBe(haydenShort)
    await expect(review.getByText(haydenShort)).toBeVisible({
      timeout: PORTFOLIO_E2E_ENS_NAME_TIMEOUT_MS,
    })
  })
})

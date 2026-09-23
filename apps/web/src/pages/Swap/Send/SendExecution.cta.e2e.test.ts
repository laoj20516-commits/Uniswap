import { expect, testWithAnvil as test } from 'playwright/fixtures/testWithAnvil'
import { SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { PLAYWRIGHT_MOCK_WALLET as TEST_WALLET_ADDRESS } from 'components/Web3Provider/playwrightMockWallet'
import {
  SEND_E2E_RECIPIENT_ADDRESS,
  fillSendAmount,
  fillSendRecipient,
  getSendPrimaryButton,
  getSendRecipientInput,
  gotoSendPage,
} from 'pages/Swap/Send/sendE2e'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { parseEther } from 'viem'

const SEND_UI_TIMEOUT_MS = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS

test.describe('Send form — load / CTA', () => {
  test.describe.configure({ timeout: SEND_UI_TIMEOUT_MS * 2 })

  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('loads with connected wallet and native balance', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({
      timeout: SEND_UI_TIMEOUT_MS,
    })
    const balance = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })
    await expect(balance).toBeGreaterThanOrEqual(parseEther('1'))
    await expect(page.getByText(/Balance:/i)).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
  })

  test('primary CTA reflects missing amount and recipient', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)

    await expect(getSendPrimaryButton(page)).toHaveText(/^Enter an amount$/i)
    await fillSendAmount(page, '0.01')
    await expect(getSendPrimaryButton(page)).toHaveText(/^Select recipient$/i)

    // Invalid input must not use fillSendRecipient (that helper confirms a valid address).
    const recipientInput = getSendRecipientInput(page)
    await recipientInput.click()
    await recipientInput.fill('not-a-valid-address')
    await expect(getSendPrimaryButton(page)).toHaveText(/^Invalid recipient$/i)
    await expect(getSendPrimaryButton(page)).toBeDisabled()
  })

  test('valid recipient and amount enable Send CTA', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)
    await fillSendAmount(page, '0.01')
    await fillSendRecipient(page, SEND_E2E_RECIPIENT_ADDRESS)

    await expect(getSendPrimaryButton(page)).toHaveText(/^Send$/i, {
      timeout: SEND_UI_TIMEOUT_MS,
    })
    await expect(getSendPrimaryButton(page)).toBeEnabled({ timeout: SEND_UI_TIMEOUT_MS })
  })

  test('defaults input token from URL param', async ({ page, anvil }) => {
    await gotoSendPage(page, '/send?inputCurrency=ETH', anvil)
    await expect(page.getByText(/^ETH$/).first()).toBeVisible({ timeout: SEND_UI_TIMEOUT_MS })
  })
})

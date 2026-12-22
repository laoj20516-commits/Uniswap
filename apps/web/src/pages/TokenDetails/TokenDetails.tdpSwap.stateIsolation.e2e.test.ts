import { expect, test } from 'playwright/fixtures'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import { TDP_E2E_SWAP_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  OUTPUT_TOKEN_LABEL,
  openTokenSelector,
  prepareUniTdpSwapPage,
  selectTokenFromOpenPicker,
} from 'pages/TokenDetails/TokenDetails.tdpSwap.e2e.shared'

test.describe('Token details swapping — swap state isolation', () => {
  test('should not share swap state with the main swap page', async ({ page, graphql }) => {
    await prepareUniTdpSwapPage(page, graphql)
    await expect(page.getByTestId(OUTPUT_TOKEN_LABEL)).toContainText('UNI', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
    await openTokenSelector(page, 'input')
    await selectTokenFromOpenPicker(page, 1, 'USDT')

    await page.goto(withPlaywrightE2eQuery('/swap'), { waitUntil: 'domcontentloaded' })
    await expect(page.getByText('UNI', { exact: true })).toHaveCount(0)
    await expect(page.getByText('USDT', { exact: true })).toHaveCount(0)
  })
})

import { expect, test } from 'playwright/fixtures'
import { TDP_E2E_SWAP_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  INPUT_TOKEN_LABEL,
  OUTPUT_TOKEN_LABEL,
  prepareUniTdpSwapPage,
} from 'pages/TokenDetails/TokenDetails.tdpSwap.e2e.shared'

test.describe('Token details swapping — defaults', () => {
  test('should have the expected output for a tokens detail page', async ({ page, graphql }) => {
    await prepareUniTdpSwapPage(page, graphql)
    // TDP swap defaults input to the page token's native currency (ETH for mainnet UNI).
    await expect(page.getByTestId(INPUT_TOKEN_LABEL)).toContainText('ETH', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.AmountInputIn)).toHaveValue('')
    await expect(page.getByTestId(TestID.AmountInputOut)).toHaveValue('')
    await expect(page.getByTestId(OUTPUT_TOKEN_LABEL)).toContainText('UNI', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
  })
})

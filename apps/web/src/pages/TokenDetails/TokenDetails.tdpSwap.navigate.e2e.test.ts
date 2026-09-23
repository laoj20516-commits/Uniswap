import { USDT } from 'uniswap/src/constants/tokens'
import { expect, test } from 'playwright/fixtures'
import { TDP_E2E_REDIRECT_TIMEOUT_MS, TDP_E2E_SWAP_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  UNI_MAINNET,
  openTokenSelector,
  prepareUniTdpSwapPage,
  selectTokenFromOpenPicker,
} from 'pages/TokenDetails/TokenDetails.tdpSwap.e2e.shared'

test.describe('Token details swapping — navigate TDP', () => {
  test('should automatically navigate to the new TDP (erc20)', async ({ page, graphql }) => {
    await prepareUniTdpSwapPage(page, graphql)
    await openTokenSelector(page, 'output')
    await selectTokenFromOpenPicker(page, 1, 'USDT')
    await expect(page).toHaveURL(/\/explore\/tokens\/ethereum\//i, {
      timeout: TDP_E2E_REDIRECT_TIMEOUT_MS,
    })
    expect(page.url().toLowerCase()).toContain(USDT.address.toLowerCase())
    expect(page.url().toLowerCase()).not.toContain(UNI_MAINNET.address.toLowerCase())
    // Production TokenWeb shell — not URL alone (stubbed mainnet USDT in beforeEach).
    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toContainText('USDT', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
  })
})

import { expect, test } from 'playwright/fixtures'
import {
  expectBridgeRoutePillMainnetToUnichain,
  selectUnichainEthFromOutputCrossNetworkSection,
} from 'playwright/fixtures/crossChainBridge'
import { TDP_E2E_SWAP_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import {
  INPUT_TOKEN_LABEL,
  OUTPUT_TOKEN_LABEL,
  UNI_MAINNET,
  prepareUniTdpSwapPage,
} from 'pages/TokenDetails/TokenDetails.tdpSwap.e2e.shared'

test.describe('Token details swapping — cross-network bridge', () => {
  test('keeps UNI TDP when selecting cross-network native output (bridge pair)', async ({
    page,
    graphql,
  }) => {
    // Stub registered before goto (prepare) — same closed loop as CrossChainBridge.e2e.test.ts.
    // Readiness = cross-network picker UI, not waitForResponse + reload.
    await prepareUniTdpSwapPage(page, graphql)
    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toContainText('UNI', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
    await expect(page.getByTestId(INPUT_TOKEN_LABEL)).toBeVisible({
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })

    await selectUnichainEthFromOutputCrossNetworkSection(page, TDP_E2E_SWAP_TIMEOUT_MS)

    expect(page.url().toLowerCase()).toContain(UNI_MAINNET.address.toLowerCase())
    expect(page.url().toLowerCase()).toContain('/explore/tokens/ethereum/')
    expect(page.url().toLowerCase()).not.toContain('/explore/tokens/unichain/')
    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toContainText('UNI', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
    await expect(page.getByTestId(OUTPUT_TOKEN_LABEL)).toHaveText('ETH', {
      timeout: TDP_E2E_SWAP_TIMEOUT_MS,
    })
    await expectBridgeRoutePillMainnetToUnichain(page, TDP_E2E_SWAP_TIMEOUT_MS)
  })
})

import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { expectTokenNotFoundExploreModal } from 'playwright/utils/exploreNotFoundE2e'

test.describe('Token Details — network mode / redirect', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('disconnected wallet on mainnet mode should load mainnet token details', async ({
    page,
  }) => {
    await page.goto(withEagerlyConnectDisabled('/explore/tokens/ethereum/NATIVE'), {
      waitUntil: 'domcontentloaded',
    })
    await expect(page.getByText('Ethereum').first()).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })

  test('connected wallet on mainnet mode should load testnet token details', async ({ page }) => {
    await page.goto(
      withEagerlyConnectDisabled(
        '/explore/tokens/ethereum_sepolia/0x97dbb794244e1c27b6ff688fc8cef5fe8d80f531',
      ),
      { waitUntil: 'domcontentloaded' },
    )
    await expect(page.getByText('Yay').first()).toBeVisible({ timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS })
  })

  test('redirect to explore if token is not found', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/explore/tokens/ethereum/0x123'), {
      waitUntil: 'domcontentloaded',
    })
    await expectTokenNotFoundExploreModal(page)
  })
})

import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { assertPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import { withEagerlyConnectDisabled, withPlaywrightE2eLocale } from 'playwright/fixtures/e2eQuery'
import {
  withPlaywrightVisitCacheBust,
  withPlaywrightWalletHarnessQuery,
} from 'playwright/utils/walletAutoConnect'
import { USDT } from 'uniswap/src/constants/tokens'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Swap — form URL / clear', () => {
  test('should default inputs from URL params ', async ({ page }) => {
    await assertPlaywrightE2eStackReady(page)
    // Production swap shell: DevFlagsBox off embedded_wallet (no "Log in" CTA) + locale + no eager connect.
    const gotoSwap = async (path: string) => {
      const url = withPlaywrightVisitCacheBust(
        withPlaywrightWalletHarnessQuery(withEagerlyConnectDisabled(withPlaywrightE2eLocale(path))),
      )
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
        timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
      })
    }

    await gotoSwap(`/swap?inputCurrency=${USDT.address}`)
    await expect(page.getByTestId(TestID.ChooseInputToken + '-label')).toHaveText('USDT', {
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await gotoSwap(`/swap?outputCurrency=${USDT.address}`)
    await expect(page.getByTestId(TestID.ChooseOutputToken + '-label')).toHaveText('USDT', {
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await gotoSwap(`/swap?inputCurrency=ETH&outputCurrency=${USDT.address}`)
    await expect(page.getByTestId(TestID.ChooseInputToken + '-label')).toHaveText('ETH', {
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(page.getByTestId(TestID.ChooseOutputToken + '-label')).toHaveText('USDT', {
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })

  test('should reset the dependent input when the independent input is cleared', async ({
    page,
  }) => {
    await assertPlaywrightE2eStackReady(page)
    await page.goto(
      withPlaywrightVisitCacheBust(
        withPlaywrightWalletHarnessQuery(
          withEagerlyConnectDisabled(
            withPlaywrightE2eLocale(`/swap?inputCurrency=ETH&outputCurrency=${USDT.address}`),
          ),
        ),
      ),
      { waitUntil: 'domcontentloaded' },
    )
    await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await page.getByTestId(TestID.AmountInputIn).fill('0.01')
    await page.getByTestId(TestID.AmountInputIn).clear()
    await expect(page.getByTestId(TestID.AmountInputIn)).toHaveValue('')
    await expect(page.getByTestId(TestID.AmountInputOut)).toHaveValue('')
  })
})

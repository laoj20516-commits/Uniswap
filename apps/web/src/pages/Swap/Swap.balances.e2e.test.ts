import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { assertPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import { gotoSwapWithWalletAndEthBalance } from 'playwright/utils/e2eSwapWalletHarness'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { USDT } from 'uniswap/src/constants/tokens'
import { assume0xAddress } from 'utils/wagmi'

test.describe('Swap — balances', () => {
  test('should load balances', async ({ page, anvil }) => {
    await assertPlaywrightE2eStackReady(page)
    await gotoSwapWithWalletAndEthBalance(page, anvil, '/swap')
  })

  test('should load erc20 balances', async ({ page, anvil }) => {
    await assertPlaywrightE2eStackReady(page)
    await anvil.setErc20Balance(assume0xAddress(USDT.address), 100_000_000n)
    await gotoWithWalletAutoConnected(page, `/swap?outputCurrency=${USDT.address}`)

    const USDTBalance = await anvil.getErc20Balance(assume0xAddress(USDT.address))

    await expect(USDTBalance).toBe(100_000_000n)
    await expect(page.getByText('100.00 USDT')).toBeVisible({
      timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
    })
  })
})

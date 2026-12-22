import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { POSITION_CREATE_E2E_DESCRIBE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { stubHookList } from 'playwright/utils/connectRpcStubs'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { getValidAddress } from 'uniswap/src/utils/addresses'

const REGISTERED_HOOK = '0x1111111111111111111111111111111111111111'
const RAW_HOOK = '0x1234567890123456789012345678901234567890'

/** Prefill TOKEN0=ETH so HookSearchModal has chainId=1 (filters registry by chain). */
const CREATE_V4_ETH = '/positions/create/v4?currencyA=ETH'

test.describe('Create position hook registry', () => {
  test.describe.configure({ timeout: POSITION_CREATE_E2E_DESCRIBE_TIMEOUT_MS })

  test('should search, select, clear, and honor a URL hook', async ({ page }) => {
    await stubHookList(page, [
      {
        address: REGISTERED_HOOK,
        chain: 'ethereum',
        chainId: 1,
        name: 'E2E Registered Hook',
        verifiedSource: true,
        flags: { beforeSwap: true },
      },
    ])

    const checksummed = getValidAddress(RAW_HOOK, true, false) ?? RAW_HOOK
    // HookList may load as soon as URL hook enables the registry — do not wait for a
    // second fetch when opening search (React Query staleTime Infinity).
    await gotoWithWalletAutoConnected(page, `${CREATE_V4_ETH}&hook=${checksummed}`)

    await expect(page.getByTestId(TestID.HookClearButton)).toBeVisible()
    await expect
      .poll(() => new URL(page.url()).searchParams.get('hook'))
      .toBe(checksummed)

    await page.getByTestId(TestID.HookClearButton).click()
    await expect(page.getByTestId(TestID.HookSelectButton)).toBeVisible()
    await expect(page).not.toHaveURL(/[?&]hook=/)

    await page.getByTestId(TestID.HookSelectButton).click()
    await expect(page.getByText('Select a hook')).toBeVisible()
    await expect(page.getByText('E2E Registered Hook')).toBeVisible({ timeout: 15_000 })

    await page.getByTestId(TestID.HookRowAddButton).click()
    await expect(page.getByTestId(TestID.HookClearButton)).toBeVisible()
    await expect(page.getByText('E2E Registered Hook')).toBeVisible()
  })

  test('should show empty registry state and allow adding a raw address', async ({ page }) => {
    await stubHookList(page, [])
    await gotoWithWalletAutoConnected(page, CREATE_V4_ETH)

    await page.getByTestId(TestID.HookSelectButton).click()
    await expect(page.getByText('No hooks found')).toBeVisible({ timeout: 15_000 })

    await page.getByPlaceholder('Search by name or address').fill(RAW_HOOK)
    await page.getByTestId(TestID.HookRowAddButton).click()
    await expect(page.getByTestId(TestID.HookClearButton)).toBeVisible()
  })
})

import { expect, testWithAnvil as test } from 'playwright/fixtures'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test.describe('Wallet Connection', () => {
  test('disconnect wallet', async ({ page, anvil: _anvil }) => {
    await page.goto(
      `/swap?featureFlagOverrideOff=${getFeatureFlagName(FeatureFlags.EmbeddedWallet)}`,
    )
    await page.getByTestId(TestID.AmountInputIn).fill('1')

    // Verify wallet is connected (mock account matches Anvil test address & balance)
    const shortAddr = TEST_WALLET_ADDRESS.slice(0, 6)
    await expect(page.getByText(shortAddr).first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('10,000.00 ETH')).toBeVisible({ timeout: 20_000 })

    // Disconnect the wallet
    await page.getByTestId(TestID.Web3StatusConnected).click()
    const disconnect = page.getByTestId(TestID.WalletDisconnect)
    await disconnect.scrollIntoViewIfNeeded()
    await disconnect.click({ force: true })
    await expect(disconnect).toContainText('Disconnect') // Confirmation UI
    await disconnect.scrollIntoViewIfNeeded()
    await disconnect.click({ force: true }) // Confirm

    // Verify wallet has disconnected
    await expect(page.getByText('Connect wallet')).toBeVisible()

    // Verify swap input is not cleared
    await expect(page.getByTestId(TestID.AmountInputIn)).toHaveValue('1')
  })

  test('should connect wallet', async ({ page, anvil: _anvil }) => {
    await page.goto(
      `/swap?eagerlyConnect=false&featureFlagOverrideOff=${getFeatureFlagName(
        FeatureFlags.EmbeddedWallet,
      )}`,
    )

    await page.getByText('Connect Wallet').click()
    await page.getByText('Other wallets').click()
    await page.getByText('Mock Connector').click()

    await expect(page.getByText('Connect wallet')).not.toBeVisible()
    await expect(page.getByTestId(TestID.Web3StatusConnected)).toHaveText('test0')
  })
})

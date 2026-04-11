import { Buffer } from 'node:buffer'
import { expect, test } from 'playwright/fixtures'
import { routeApiPath } from 'playwright/fixtures/tradingApi'
import { setupWebAuthn } from 'playwright/mocks/webAuthn'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const UNITAG_NAME = 'newunitag'

/** Connect JSON body for `ChallengeResponse` (`challengeOptions` is WebAuthn creation options JSON). */
function embeddedWalletChallengeJsonBody(): string {
  const optionsJson = JSON.stringify({
    challenge: Buffer.from('playwright-e2e-passkey-challenge-32b!').toString('base64url'),
    rp: { name: 'Uniswap', id: 'localhost' },
    user: {
      id: Buffer.from('playwright-e2e-user').toString('base64url'),
      name: UNITAG_NAME,
      displayName: UNITAG_NAME,
    },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
    timeout: 120_000,
    attestation: 'none',
  })
  return JSON.stringify({ challengeOptions: optionsJson })
}

const E2E_EMBEDDED_WALLET_ADDRESS = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'

test('sign up a user', async ({ page }) => {
  await setupWebAuthn(page)

  // Avoid real embedded-wallet gateway (409 Conflict / staging session) during passkey registration.
  await routeApiPath(
    page,
    `/api/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/Challenge`,
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: embeddedWalletChallengeJsonBody(),
      })
    },
  )
  await routeApiPath(
    page,
    `/api/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/CreateWallet`,
    async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ walletAddress: E2E_EMBEDDED_WALLET_ADDRESS }),
      })
    },
  )

  // Local dev uses createApiClient → `/api/unitags` (not uniswapUrls.unitagsApiUrl HTTPS host).
  // - GET: username availability (enables Continue).
  // - POST: claim after passkey (avoid real gateway + on-chain ENS; see anvil eth_call reverts in CI).
  await routeApiPath(page, `/api/unitags/username*`, async (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      })
      return
    }
    if (req.method() === 'GET') {
      const u = new URL(req.url())
      if (u.searchParams.get('username') !== UNITAG_NAME) {
        await route.continue()
        return
      }
      await route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ available: true, requiresEnsMatch: false }),
      })
      return
    }
    await route.continue()
  })

  await page.goto('/?eagerlyConnect=false&featureFlagOverride=embedded_wallet')

  await page.getByTestId(TestID.NewUserCTAButton).click()
  await page.getByTestId(TestID.CreateAccount).click()

  await page.getByTestId(TestID.WalletNameInput).fill(UNITAG_NAME)
  await page.getByTestId(TestID.Continue).click()
  await page.getByTestId(TestID.Continue).click()

  await page.getByTestId(TestID.CreatePasskey).click()

  // Embedded wallet connects asynchronously; header shows web3-status-connected when `account.address` exists.
  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({ timeout: 60_000 })
  // Portfolio total lives in AuthenticatedHeader inside the account drawer — toggle open first.
  await page.getByTestId(TestID.Web3StatusConnected).click()
  await expect(page.getByTestId(TestID.PortfolioBalance)).toBeVisible({ timeout: 20_000 })
})

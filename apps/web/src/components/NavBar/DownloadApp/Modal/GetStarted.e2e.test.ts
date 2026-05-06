/**
 * Full **WebAuthn + embedded wallet + unitags claim** signup E2E (Get the app → Create account →
 * unitag → PasskeyGeneration). Virtual authenticator + HTTP stubs replace real gateways in CI.
 *
 * Component-level coverage: `PasskeyGeneration.test.tsx`.
 *
 * Use `playwright/fixtures/webAuthnTest` for **automatic virtual WebAuthn** and to avoid the
 * default `playwright/fixtures` GraphQL/Anvil merge (that path hits `@uniswap/sdk-core` and fails
 * under Playwright’s Babel transform). Do not call `setupWebAuthn` manually.
 *
 * We call `stubPortfolioBalancesGraphql` so the same `PortfolioBalances` stub runs
 * as the default fixture’s `interceptLongRunning` (account drawer can finish loading and show
 * `TestID.PortfolioBalance`).
 */
import { expect, test } from 'playwright/fixtures/webAuthnTest'
import { setupEmbeddedWalletPasskeySignupRoutes } from 'playwright/fixtures/embeddedWalletPasskeySignup'
import {
  stubPortfolioBalancesGraphql,
  waitForPortfolioBalancesResponse,
} from 'playwright/fixtures/graphql'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const UNITAG_NAME = 'newunitag'

test('sign up a user (WebAuthn + embedded wallet + unitags stubs)', async ({ page }) => {
  await setupEmbeddedWalletPasskeySignupRoutes(page, { unitagName: UNITAG_NAME })
  await stubPortfolioBalancesGraphql(page)

  await page.goto('/?eagerlyConnect=false&featureFlagOverride=embedded_wallet')

  await page.getByTestId(TestID.NewUserCTAButton).click()
  await page.getByTestId(TestID.CreateAccount).click()

  await page.getByTestId(TestID.WalletNameInput).fill(UNITAG_NAME)
  await page.getByTestId(TestID.Continue).click()
  await page.getByTestId(TestID.Continue).click()

  const learnMore = page.getByTestId(TestID.CreatePasskeyLearnMore)
  await expect(learnMore).toBeVisible()
  await expect(learnMore).toHaveAttribute('href', uniswapUrls.helpArticleUrls.passkeysInfo)
  await expect(learnMore).toHaveAttribute('target', '_blank')

  await page.getByTestId(TestID.CreatePasskey).click()

  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({ timeout: 60_000 })
  // Start waiting before click so we never miss a fast GraphQL response (mock returns immediately).
  const [portfolioBalancesRes] = await Promise.all([
    waitForPortfolioBalancesResponse(page),
    page.getByTestId(TestID.Web3StatusConnected).click(),
  ])
  expect(portfolioBalancesRes.status()).toBe(200)
  await expect(page.getByTestId(TestID.PortfolioBalance)).toBeVisible({ timeout: 20_000 })
})

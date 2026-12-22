/**
 * Full **WebAuthn + embedded wallet + unitags claim** signup E2E (Get the app → Create account →
 * unitag → PasskeyGeneration). Virtual authenticator + HTTP stubs replace real gateways in CI.
 *
 * Real backend local stub variant: `GetStarted.localStub.e2e.test.ts`.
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
 *
 * Gate: official DevFlagsBox URL override (`?featureFlagOverride=embedded_wallet`), same as Cypress `cy.visit` flags.
 * Embedded wallet HTTP: Playwright routes mirror Connect `/v2/.../EmbeddedWalletService/*` (see `embeddedWalletPasskeySignup.ts`).
 */
import { test } from 'playwright/fixtures/webAuthnTest'
import { setupEmbeddedWalletPasskeySignupRoutes } from 'playwright/fixtures/embeddedWalletPasskeySignup'
import {
  prepareGetStartedPasskeySignupPage,
  runGetStartedPasskeySignupFlow,
} from 'playwright/fixtures/getStartedPasskeySignupFlow'

const UNITAG_NAME = 'newunitag'

test('sign up a user (WebAuthn + embedded wallet + unitags stubs)', async ({ page }) => {
  await setupEmbeddedWalletPasskeySignupRoutes(page, { unitagName: UNITAG_NAME })
  await prepareGetStartedPasskeySignupPage(page)
  await runGetStartedPasskeySignupFlow(page, UNITAG_NAME)
})

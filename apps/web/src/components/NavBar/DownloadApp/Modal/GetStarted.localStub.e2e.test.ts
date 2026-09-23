/**
 * Full Get-the-app signup against the **real backend** `embeddedWalletLocalStub` (no Playwright
 * route mocks for Challenge/CreateWallet). Prerequisites: `playwright/start-backend-e2e.mjs`
 * (`UNITAGS_USE_LOCAL=true`), root `.env.defaults` (`EMBEDDED_WALLET_LOCAL_STUB=true`), frontend
 * `start-frontend-e2e.mjs` (`API_BASE_URL_V2_OVERRIDE=/v2`). See `.cursor/rules/embedded-wallet-webauthn-e2e.mdc`.
 *
 * Covers: Challenge → CreateWallet → SignMessages (unitag claim) → wallet_getCapabilities settle.
 *
 * Pair with `playwright/fixtures/webAuthnTest` (virtual authenticator) + `stubPortfolioBalancesGraphql`.
 *
 * Stubbed HTTP variant (offline CI fallback): `GetStarted.e2e.test.ts`.
 */
import { expect, test } from 'playwright/fixtures/webAuthnTest'
import { EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import {
  assertEmbeddedWalletGetCapabilitiesSettled,
  installEmbeddedWalletPageErrorGuard,
} from 'playwright/fixtures/embeddedWalletE2eAssertions'
import {
  prepareGetStartedPasskeySignupPage,
  runGetStartedPasskeySignupFlow,
  uniquePasskeySignupUnitag,
} from 'playwright/fixtures/getStartedPasskeySignupFlow'
import { EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS } from 'playwright/utils/embeddedWalletLocalStub'

test('sign up a user (WebAuthn + embedded wallet local backend stub + local unitags)', async ({
  page,
}) => {
  const unitagName = uniquePasskeySignupUnitag('pwstub')
  const pageErrorGuard = installEmbeddedWalletPageErrorGuard(page)

  const challengeResponse = page.waitForResponse(
    (res) =>
      res.url().includes('EmbeddedWalletService/Challenge') &&
      res.request().method() === 'POST' &&
      res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS },
  )

  await prepareGetStartedPasskeySignupPage(page)
  await runGetStartedPasskeySignupFlow(page, unitagName, {
    expectedAddressPrefix: EMBEDDED_WALLET_LOCAL_STUB_WALLET_ADDRESS.slice(0, 6),
    awaitUnitagClaim: true,
  })

  const challengeRes = await challengeResponse
  expect(challengeRes.url()).toContain('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/Challenge')
  const challengeBody = (await challengeRes.json()) as { challengeOptions?: string }
  expect(typeof challengeBody.challengeOptions).toBe('string')
  const options = JSON.parse(challengeBody.challengeOptions ?? '{}') as { rp?: { id?: string } }
  expect(options.rp?.id).toBe('localhost')

  await assertEmbeddedWalletGetCapabilitiesSettled(page)
  pageErrorGuard.assertNoWalletGetCapabilitiesThrow()
})

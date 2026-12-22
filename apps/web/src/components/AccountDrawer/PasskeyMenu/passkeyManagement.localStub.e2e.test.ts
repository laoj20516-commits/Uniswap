/**
 * Embedded wallet passkey management + recovery phrase export against the real backend
 * `embeddedWalletLocalStub` (ListAuthenticators, RegisterNewAuthenticator, ExportSeedPhrase).
 *
 * Prerequisites (Playwright `webServer` — see `playwright.config.ts`):
 * - Backend `start-backend-e2e.mjs`: `UNITAGS_USE_LOCAL=true`, fresh `EMBEDDED_WALLET_LOCAL_STUB_STORE_PATH`
 * - Root `.env.defaults`: `EMBEDDED_WALLET_LOCAL_STUB=true` (backend `embeddedWalletLocalStub`)
 * - Frontend `start-frontend-e2e.mjs`: same-origin ConnectRPC `API_BASE_URL_V2_OVERRIDE=/v2`
 * Rule: `.cursor/rules/embedded-wallet-webauthn-e2e.mdc`
 */
import { expect, test } from 'playwright/fixtures/webAuthnTest'
import {
  EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  EMBEDDED_WALLET_PASSKEY_MANAGEMENT_DESCRIBE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  assertEmbeddedWalletGetCapabilitiesSettled,
  assertEmbeddedWalletRecoveryPhraseRevealed,
  installEmbeddedWalletPageErrorGuard,
  isEmbeddedWalletServicePost,
} from 'playwright/fixtures/embeddedWalletE2eAssertions'
import {
  openEmbeddedWalletPasskeySettings,
  openEmbeddedWalletRecoveryPhraseFromSettings,
  prepareGetStartedPasskeySignupPage,
  runGetStartedPasskeySignupFlow,
  uniquePasskeySignupUnitag,
} from 'playwright/fixtures/getStartedPasskeySignupFlow'
import { domClick } from 'playwright/utils/domClick'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test('manage passkeys and export recovery phrase (local backend stub)', async ({ page }) => {
  test.setTimeout(EMBEDDED_WALLET_PASSKEY_MANAGEMENT_DESCRIBE_TIMEOUT_MS)

  const unitagName = uniquePasskeySignupUnitag('pwmgmt')
  const pageErrorGuard = installEmbeddedWalletPageErrorGuard(page)

  await prepareGetStartedPasskeySignupPage(page)
  await runGetStartedPasskeySignupFlow(page, unitagName, {
    skipPortfolioDrawer: true,
    awaitUnitagClaim: true,
  })

  // Do not block Passkey settings on wallet_getCapabilities settle (covered by GetStarted.localStub).
  const listAuthenticatorsResponse = page.waitForResponse(
    (res) =>
      isEmbeddedWalletServicePost(res.url(), 'ListAuthenticators') &&
      res.request().method() === 'POST' &&
      res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS },
  )

  await openEmbeddedWalletPasskeySettings(page)

  const listRes = await listAuthenticatorsResponse
  const listBody = (await listRes.json()) as { authenticators?: unknown[] }
  expect(listBody.authenticators?.length ?? 0).toBeGreaterThanOrEqual(1)

  await expect(page.getByText('Passkey 1', { exact: true })).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })
  await expect(page.getByTestId(TestID.AddPasskeyButton)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })

  // Do not wrap Add/Verify clicks in toPass — retries spawn parallel WebAuthn ceremonies.
  await page.getByTestId(TestID.AddPasskeyButton).click()
  const verifyPasskeyButton = page.getByRole('button', { name: /^Verify with passkey$/i })
  await expect(verifyPasskeyButton).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  })
  await verifyPasskeyButton.click()
  await expect(page.getByText('This device', { exact: true })).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  })

  // Register wait must be armed before the Tamagui press (domClick, not element.click on Text).
  const registerNewAuthenticatorResponse = page.waitForResponse(
    (res) =>
      isEmbeddedWalletServicePost(res.url(), 'RegisterNewAuthenticator') &&
      res.request().method() === 'POST',
    { timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS },
  )
  // Post-register refresh must list both authenticators (register wait alone is insufficient).
  const listAfterRegisterResponse = page.waitForResponse(
    (res) =>
      isEmbeddedWalletServicePost(res.url(), 'ListAuthenticators') &&
      res.request().method() === 'POST' &&
      res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS },
  )

  await domClick(page.getByRole('button', { name: /^This device$/i }))

  const registerRes = await registerNewAuthenticatorResponse
  expect(registerRes.ok(), `RegisterNewAuthenticator HTTP ${registerRes.status()}`).toBe(true)
  const registerBody = (await registerRes.json()) as { code?: string; message?: string }
  expect(registerBody.code, registerBody.message ?? 'RegisterNewAuthenticator error body').toBeUndefined()

  const listAfterRegister = await listAfterRegisterResponse
  const listAfterBody = (await listAfterRegister.json()) as { authenticators?: unknown[] }
  expect(listAfterBody.authenticators?.length ?? 0).toBeGreaterThanOrEqual(2)

  await expect(page.getByText('Passkey 1', { exact: true })).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })
  await expect(page.getByText('Passkey 2', { exact: true })).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })

  await openEmbeddedWalletRecoveryPhraseFromSettings(page)
  await assertEmbeddedWalletRecoveryPhraseRevealed(page)

  // Capabilities settle is independent of passkey UI — assert after core path (non-blocking start).
  await assertEmbeddedWalletGetCapabilitiesSettled(page)
  pageErrorGuard.assertNoWalletGetCapabilitiesThrow()
})

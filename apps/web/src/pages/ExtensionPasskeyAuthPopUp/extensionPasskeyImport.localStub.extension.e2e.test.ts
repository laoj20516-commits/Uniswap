/**
 * Extension Passkey import closed loop via Chromium `--load-extension`.
 *
 * Flow: persistent profile → Web CreateWallet (virtual WebAuthn) → override unpacked Extension ID →
 * Extension onboarding Import Passkey → popup Sign In → ExportSeedPhrase → leave InitiatePasskeyAuth.
 *
 * Prerequisites: warm Playwright stack (`yarn playwright:e2e:stack:start`) + `apps/extension/dev`
 * (`yarn playwright:extension:ensure-dev`). Headed Chromium only (`--project=chromium-extension`).
 *
 * @see `.cursor/rules/embedded-wallet-webauthn-e2e.mdc`
 */
import {
  EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  EMBEDDED_WALLET_PASSKEY_MANAGEMENT_DESCRIBE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { expect, openExtensionOnboarding, test } from 'playwright/fixtures/extensionLoadContext'
import {
  prepareGetStartedPasskeySignupPage,
  runGetStartedPasskeySignupFlow,
  uniquePasskeySignupUnitag,
} from 'playwright/fixtures/getStartedPasskeySignupFlow'
import { setupWebAuthn, assertResidentWebAuthnCredential } from 'playwright/mocks/webAuthn'
import { domClick } from 'playwright/utils/domClick'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

test('CreateWallet then Extension passkey import via popup Sign In (local stub)', async ({
  page,
  context,
  extensionId,
}) => {
  test.setTimeout(EMBEDDED_WALLET_PASSKEY_MANAGEMENT_DESCRIBE_TIMEOUT_MS)

  const unitagName = uniquePasskeySignupUnitag('pwext')

  await prepareGetStartedPasskeySignupPage(page, { extensionId })
  await runGetStartedPasskeySignupFlow(page, unitagName, {
    skipPortfolioDrawer: true,
    awaitUnitagClaim: true,
  })

  // Browser-process CDP truth: resident key must exist before Extension Sign In.
  await assertResidentWebAuthnCredential(page)
  // Keep the CreateWallet tab open: Chromium CDP virtual authenticators are torn down with
  // the target that called addVirtualAuthenticator — closing it makes popup Sign In hang.

  const onboarding = await openExtensionOnboarding(context, extensionId)

  await expect(onboarding.getByTestId(TestID.ExtensionOnboardingIntro)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })

  const logInOrImport = onboarding.getByTestId(TestID.ExtensionOnboardingLogInOrImport)
  await expect(logInOrImport).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })
  await domClick(logInOrImport)

  await expect(onboarding.getByTestId(TestID.ExtensionOnboardingSelectImportMethod)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })

  const passkeyOption = onboarding.getByTestId(TestID.ExtensionOnboardingImportPasskeyOption)
  await expect(
    passkeyOption,
    'Passkey import missing — enable FeatureFlags.EmbeddedWallet for the Extension (local Statsig / gating)',
  ).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })

  const popupPromise = context.waitForEvent('page', {
    predicate: (p) => p.url().includes('/auth/passkey/extension'),
    timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  })

  await domClick(passkeyOption)

  await expect(onboarding.getByTestId(TestID.ExtensionOnboardingInitiatePasskeyAuth)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })

  const popup = await popupPromise
  await popup.waitForLoadState('domcontentloaded')
  // Same persistent profile + virtual authenticator as CreateWallet (idempotent setup).
  await setupWebAuthn(popup)
  // Reuse CreateWallet's context-scoped virtual authenticator (do not re-assert via popup CDP —
  // getCredentials must use the session that called addVirtualAuthenticator).

  const popupCdp = await context.newCDPSession(popup)
  const focusPasskeyPopup = async (): Promise<void> => {
    await onboarding
      .evaluate(async () => {
        try {
          window.blur()
        } catch {
          // ignore
        }
        const wins = await chrome.windows.getAll({ populate: false })
        for (const w of wins) {
          if (w.type === 'popup' && w.id != null) {
            await chrome.windows.update(w.id, { focused: true })
          }
        }
      })
      .catch(() => undefined)
    await popup.bringToFront()
    await popupCdp.send('Page.bringToFront').catch(() => undefined)
    await popup.evaluate(() => {
      window.focus()
    }).catch(() => undefined)
  }

  await focusPasskeyPopup()

  await expect(popup.getByTestId(TestID.ExtensionPasskeyAuthPopUp)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })

  // Handshake (PasskeySignInFlowOpened → PasskeyRequest) must finish before Sign In is actionable.
  // Clicking while Verifying is a no-op; wrong extensionIdOverride → denial after 3s.
  const signIn = popup.getByTestId(TestID.ExtensionPasskeyAuthPopUpSignIn)
  await expect(signIn).toBeEnabled({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })

  const exportSeedPhraseResponse = onboarding.waitForResponse(
    (res) =>
      res.url().includes('EmbeddedWalletService/ExportSeedPhrase') &&
      res.request().method() === 'POST' &&
      res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS },
  )

  const popupErrors: string[] = []
  popup.on('pageerror', (err) => {
    popupErrors.push(err.message)
  })
  popup.on('console', (msg) => {
    if (msg.type() === 'error') {
      popupErrors.push(msg.text())
    }
  })

  await focusPasskeyPopup()
  await expect
    .poll(async () => popup.evaluate(() => document.hasFocus()), {
      timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
    })
    .toBe(true)

  await domClick(signIn)

  try {
    await exportSeedPhraseResponse
  } catch (error) {
    const focused = await popup.evaluate(() => document.hasFocus()).catch(() => false)
    throw new Error(
      `ExportSeedPhrase missing after Sign In (popup focused=${focused}; errors=${JSON.stringify(popupErrors.slice(-5))})`,
      { cause: error },
    )
  }

  await expect(onboarding.getByTestId(TestID.ExtensionOnboardingInitiatePasskeyAuth)).toBeHidden({
    timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  })
})

/**
 * Shared Playwright steps for embedded-wallet signup → account drawer → passkeys / recovery phrase.
 * Requires Playwright webServer stack (backend stub + frontend `/v2` proxy) — see
 * `.cursor/rules/embedded-wallet-webauthn-e2e.mdc` and `playwright/README.md` (Embedded wallet local stub).
 */
import { expect, type Page } from '@playwright/test'
import {
  EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_PORTFOLIO_VISIBLE_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  stubPortfolioBalancesGraphql,
  waitForPortfolioBalancesResponse,
} from 'playwright/fixtures/graphql'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { withPlaywrightVisitCacheBust } from 'playwright/utils/walletAutoConnect'
import { clearLocalStubUnitagForEmbeddedWallet } from 'playwright/utils/embeddedWalletLocalStub'
import { domClick } from 'playwright/utils/domClick'
import {
  armEmbeddedWalletUnitagClaimWaits,
  assertEmbeddedWalletUnitagClaimSucceeded,
} from 'playwright/fixtures/embeddedWalletE2eAssertions'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

export function embeddedWalletSignupUrl(options?: { extensionId?: string }): string {
  const params = new URLSearchParams({
    featureFlagOverride: getFeatureFlagName(FeatureFlags.EmbeddedWallet),
    lng: 'en-US',
  })
  if (options?.extensionId) {
    params.set('extensionIdOverride', options.extensionId)
  }
  return withEagerlyConnectDisabled(`/?${params.toString()}`)
}

/** Lowercase alphanumeric unitag (3–20 chars) unique per run — avoids username collisions in local store. */
export function uniquePasskeySignupUnitag(prefix = 'pw'): string {
  const suffix = Date.now().toString(36).slice(-8)
  const name = `${prefix}${suffix}`.slice(0, 20)
  return name.length >= 3 ? name : `${prefix}${suffix}xx`.slice(0, 20)
}

/**
 * UI steps shared by Get-the-app passkey signup E2E (stubbed routes or real backend local stub).
 * Caller must `page.goto` + any HTTP stubs before invoking.
 */
export async function runGetStartedPasskeySignupFlow(
  page: Page,
  unitagName: string,
  options: {
    expectedAddressPrefix?: string
    skipPortfolioDrawer?: boolean
    /** Wait for SignMessages + POST /unitags/username after CreateWallet (local stub only). */
    awaitUnitagClaim?: boolean
  } = {},
): Promise<void> {
  const awaitUnitagClaim = options.awaitUnitagClaim === true

  await expect(page.getByTestId(TestID.NewUserCTAButton)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })
  await page.getByTestId(TestID.NewUserCTAButton).click()
  await expect(page.getByTestId(TestID.DownloadUniswapModal)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })
  await expect(page.getByTestId(TestID.CreateAccount)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })
  await page.getByTestId(TestID.CreateAccount).click()

  await expect(page.getByTestId(TestID.WalletNameInput)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })

  // Arm before typing. Predicate accepts any successful GET — aborted first attempts must not
  // starve the waiter when React Query retries after axios timeout (see useUnitagsUsernameQuery).
  const usernameAvailability = page.waitForResponse(
    (res) => res.url().includes('/unitags/username') && res.request().method() === 'GET' && res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS },
  )
  const walletNameInput = page.getByTestId(TestID.WalletNameInput)
  await walletNameInput.click()
  // Production path: Tamagui TextInput → onChangeText → debounced useUnitagsUsernameQuery.
  // Prefer key-by-key (real users). If RN-web remount under --load-extension drops onChangeText,
  // fall back to clear + fill + input event so the request still leaves the browser.
  await walletNameInput.pressSequentially(unitagName, { delay: 20 })
  const valueMatches = await walletNameInput
    .evaluate((el, expected) => (el as HTMLInputElement).value === expected, unitagName)
    .catch(() => false)
  if (!valueMatches) {
    await walletNameInput.fill('')
    await walletNameInput.fill(unitagName)
    await walletNameInput.evaluate((el) => {
      el.dispatchEvent(new Event('input', { bubbles: true }))
      el.dispatchEvent(new Event('change', { bubbles: true }))
    })
  }
  await expect(walletNameInput).toHaveValue(unitagName, {
    timeout: EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  })
  // Prefer the product signal: Available only renders after a successful username check.
  // toPass retries across aborted GETs / modal remounts (do not treat one abort as terminal).
  const availableInModal = page
    .getByTestId(TestID.DownloadUniswapModal)
    .getByText('Available', { exact: true })
  await expect(async () => {
    if (!(await walletNameInput.inputValue().then((v) => v === unitagName).catch(() => false))) {
      await walletNameInput.click()
      await walletNameInput.fill(unitagName)
      await walletNameInput.evaluate((el) => {
        el.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    await expect(availableInModal).toBeVisible({ timeout: 5_000 })
  }).toPass({ timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS })
  await usernameAvailability
  await page.getByTestId(TestID.Continue).click()
  await expect(page.getByTestId(TestID.CreatePasskeyLearnMore)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })
  const learnMore = page.getByTestId(TestID.CreatePasskeyLearnMore)
  await expect(learnMore).toHaveAttribute('href', uniswapUrls.helpArticleUrls.passkeysInfo)
  await expect(learnMore).toHaveAttribute('target', '_blank')

  const challengeResponse = page.waitForResponse(
    (res) =>
      res.url().includes('EmbeddedWalletService/Challenge') &&
      res.request().method() === 'POST' &&
      res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS },
  )
  const createWalletResponse = page.waitForResponse(
    (res) =>
      res.url().includes('EmbeddedWalletService/CreateWallet') &&
      res.request().method() === 'POST' &&
      res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_CONNECT_TIMEOUT_MS },
  )
  const unitagClaimWaits = awaitUnitagClaim ? armEmbeddedWalletUnitagClaimWaits(page) : undefined
  // Arm before Create passkey: PasskeyGeneration `onSuccess` closes GetTheApp; Adaptive may
  // PortfolioBalances on first hover/open after connect. Waiting only around a later
  // Web3StatusConnected click misses that request (and toggle can close an already-open drawer).
  const portfolioBalancesPromise = options.skipPortfolioDrawer
    ? undefined
    : waitForPortfolioBalancesResponse(page, {
        // Armed before Create passkey; must cover Challenge/CreateWallet + first Adaptive fetch.
        timeout: EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS,
      })

  // Under `--load-extension`, an auto-opened extension tab can steal focus and hang WebAuthn.
  await page.bringToFront()
  await page.getByRole('button', { name: 'Create your passkey' }).click()
  await challengeResponse
  await createWalletResponse
  if (unitagClaimWaits) {
    await assertEmbeddedWalletUnitagClaimSucceeded(
      unitagClaimWaits.signMessagesResponse,
      unitagClaimWaits.unitagClaimResponse,
    )
  }

  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })

  if (options.expectedAddressPrefix) {
    await expect(page.getByText(options.expectedAddressPrefix).first()).toBeVisible({
      timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
    })
  }

  if (options.skipPortfolioDrawer) {
    return
  }

  // Same open-if-closed contract as `openEmbeddedWalletAccountDrawer` (toggle would close).
  const walletSettings = page.getByTestId(TestID.WalletSettings)
  if (!(await walletSettings.isVisible().catch(() => false))) {
    await page.getByTestId(TestID.Web3StatusConnected).click()
  }

  const portfolioBalancesRes = await portfolioBalancesPromise!
  expect(portfolioBalancesRes.status()).toBe(200)
  await expect(page.getByTestId(TestID.PortfolioBalance)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_PORTFOLIO_VISIBLE_TIMEOUT_MS,
  })
}

/** Opens account drawer at scroll top (avoids header controls clipped after portfolio scroll). */
export async function openEmbeddedWalletAccountDrawer(page: Page): Promise<void> {
  const walletSettings = page.getByTestId(TestID.WalletSettings)
  if (!(await walletSettings.isVisible().catch(() => false))) {
    // Web3StatusConnected uses accountDrawer.toggle() — do not click when the drawer is already open.
    await page.getByTestId(TestID.Web3StatusConnected).click()
    await expect(walletSettings).toBeVisible({ timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS })
  }
  await page.evaluate(() => {
    const scrollContainer = document.getElementById('wallet-dropdown-scroll-wrapper')
    if (scrollContainer) {
      scrollContainer.scrollTop = 0
    }
  })
}

/** Opens Settings submenu (Passkeys / recovery phrase rows visible when embedded wallet is connected). */
export async function openEmbeddedWalletSettingsMenu(page: Page): Promise<void> {
  await openEmbeddedWalletAccountDrawer(page)
  // Header gear sits in a fixed drawer shell; DOM click avoids Playwright viewport clipping on scroll containers.
  await domClick(page.getByTestId(TestID.WalletSettings))
  await waitForEmbeddedWalletSettingsMenuReady(page)
}

async function waitForEmbeddedWalletSettingsMenuReady(page: Page): Promise<void> {
  await expect(page.getByTestId(TestID.PasskeysSettingsButton)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  })
}

export async function openEmbeddedWalletPasskeySettings(page: Page): Promise<void> {
  if (await page.getByTestId(TestID.PasskeyManagementScreen).isVisible().catch(() => false)) {
    return
  }

  await openEmbeddedWalletAccountDrawer(page)

  const passkeysButton = page.getByTestId(TestID.PasskeysSettingsButton)
  if (!(await passkeysButton.isVisible().catch(() => false))) {
    await domClick(page.getByTestId(TestID.WalletSettings))
    await expect(passkeysButton).toBeVisible({ timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS })
  }

  await page.evaluate(() => {
    const scrollContainer = document.getElementById('wallet-dropdown-scroll-wrapper')
    if (scrollContainer) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight
    }
  })
  await domClick(passkeysButton)
  await expect(page.getByTestId(TestID.PasskeyManagementScreen)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })
}

/** Settings → View Recovery Phrase; waits for ExportSeedPhrase and modal title. */
export async function openEmbeddedWalletRecoveryPhraseFromSettings(page: Page): Promise<void> {
  await domClick(page.getByTestId('wallet-back'))
  await expect(page.getByTestId(TestID.EmbeddedWalletRecoveryPhraseSettingsButton)).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_UI_STEP_TIMEOUT_MS,
  })

  const exportSeedPhraseResponse = page.waitForResponse(
    (res) =>
      res.url().includes('EmbeddedWalletService/ExportSeedPhrase') &&
      res.request().method() === 'POST' &&
      res.ok(),
    { timeout: EMBEDDED_WALLET_E2E_EXPORT_TIMEOUT_MS },
  )
  await page.getByTestId(TestID.EmbeddedWalletRecoveryPhraseSettingsButton).evaluate((node) => {
    const scrollContainer = document.getElementById('wallet-dropdown-scroll-wrapper')
    if (scrollContainer) {
      scrollContainer.scrollTop = scrollContainer.scrollHeight
    }
    ;(node as HTMLElement).click()
  })
  await expect(page.getByRole('heading', { name: 'Your recovery phrase' })).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })
  await exportSeedPhraseResponse
  await expect(page.getByRole('button', { name: /^Reveal$/i })).toBeVisible({
    timeout: EMBEDDED_WALLET_E2E_MODAL_SHELL_TIMEOUT_MS,
  })
}

export async function gotoEmbeddedWalletSignup(page: Page, options?: { extensionId?: string }): Promise<void> {
  await page.goto(withPlaywrightVisitCacheBust(embeddedWalletSignupUrl(options)), {
    waitUntil: 'domcontentloaded',
  })
}

export async function prepareGetStartedPasskeySignupPage(
  page: Page,
  options?: { extensionId?: string },
): Promise<void> {
  // Fixed Anvil #0 address — wipe prior local claim so signup can POST again (else unitags-4).
  await clearLocalStubUnitagForEmbeddedWallet(page.request)
  await stubPortfolioBalancesGraphql(page)
  await gotoEmbeddedWalletSignup(page, options)
}

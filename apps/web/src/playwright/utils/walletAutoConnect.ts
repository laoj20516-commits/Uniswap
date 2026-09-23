import { expect, type Page } from '@playwright/test'
import { waitForPlaywrightE2eStackReady } from 'playwright/fixtures/e2eStackHealth'
import {
  E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS,
  E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import { expectE2eWalletEntryVisible } from 'playwright/utils/e2eAppNavigation'
import {
  formatWagmiConnectDiagnostics,
  readWagmiConnectDiagnosticsFromPage,
} from 'playwright/utils/walletConnectDiagnostics'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Wait for routed app shell (parity with `App.smoketest` / Cypress `cy.visit` completion). */
async function waitForE2eAppShell(page: Page, path: string, timeoutMs: number): Promise<void> {
  if (path.includes('/swap')) {
    await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({ timeout: timeoutMs })
  } else if (path.includes('/explore/tokens')) {
    await expect(page.getByTestId(TestID.TokenDetailsHeaderText)).toBeVisible({ timeout: timeoutMs })
  } else if (path.includes('/send')) {
    await expect(page.getByText(/You.re sending/i)).toBeVisible({ timeout: timeoutMs })
  }
  // Navbar wallet affordance is the universal shell gate (swap / create / positions detail).
  await expectE2eWalletEntryVisible(page, { timeoutMs })
}

/**
 * Production connect closed loop: navbar Connect → WalletModal → mock connector.
 * Specs that need a connected wallet must use this (or {@link gotoWithWalletAutoConnected}),
 * never rely on {@link PlaywrightMockWalletAutoConnect} silent `wagmi connect()`.
 */
export async function connectMockWalletViaModal(page: Page): Promise<void> {
  await expectE2eWalletEntryVisible(page, { timeoutMs: E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS })

  const connected = page.getByTestId(TestID.Web3StatusConnected)
  if ((await connected.count()) > 0 && (await connected.isVisible().catch(() => false))) {
    return
  }

  const connectButton = page.getByTestId(TestID.NavbarConnectWallet)
  await expect(connectButton).toBeVisible({ timeout: E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS })
  await connectButton.click()

  await expect(page.getByTestId(TestID.WalletModal)).toBeVisible({
    timeout: E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  })

  const mockOption = page.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.MOCK_CONNECTOR_ID}`)
  if ((await mockOption.count()) > 0) {
    const grid = page.getByTestId(TestID.OptionGrid)
    if ((await grid.getAttribute('data-wallets-grid-expanded')) !== 'true') {
      await page.getByTestId(TestID.WalletModalOtherWalletsToggle).click()
      await expect(grid).toHaveAttribute('data-wallets-grid-expanded', 'true', {
        timeout: E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS,
      })
    }
    await mockOption.click()
  } else {
    await page.getByText('Other wallets').click()
    await page.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.MOCK_CONNECTOR_ID}`).click()
  }

  await expect(connected).toBeVisible({ timeout: E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS })
}

async function attachWagmiConnectDiagnostics(page: Page, label: string): Promise<void> {
  const diag = await readWagmiConnectDiagnosticsFromPage(page)
  // eslint-disable-next-line no-console -- E2E failure diagnostics for CI / local trace
  console.error(formatWagmiConnectDiagnostics(label, diag))
}

/** Align with Cypress `withVisitCacheBust` — fresh bootstrap on repeat navigations. */
export function withPlaywrightVisitCacheBust(path: string): string {
  const sep = path.includes('?') ? '&' : '?'
  return `${path}${sep}_pw=${Date.now()}`
}

/**
 * Default wallet harness query params: DevFlagsBox `?featureFlagOverrideOff=embedded_wallet` so mock Connect shows.
 * Always disables eager auto-connect so the navbar Connect → modal path stays the SoT.
 */
export function withPlaywrightWalletHarnessQuery(path: string): string {
  const withNoEager = withEagerlyConnectDisabled(path)
  const [pathname, search = ''] = withNoEager.split('?')
  const params = new URLSearchParams(search)
  const embeddedFlag = getFeatureFlagName(FeatureFlags.EmbeddedWallet)
  if (!params.has('featureFlagOverrideOff')) {
    params.set('featureFlagOverrideOff', embeddedFlag)
  }
  if (!params.has('lng')) {
    params.set('lng', 'en-US')
  }
  const qs = params.toString()
  return qs ? `${pathname}?${qs}` : pathname
}

/**
 * Ensure the mock wallet is connected via the production Connect → WalletModal path.
 * Does **not** wait for silent {@link PlaywrightMockWalletAutoConnect} (disabled by harness query).
 */
export async function expectWalletAutoConnected(
  page: Page,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS
  const connected = page.getByTestId(TestID.Web3StatusConnected)

  if ((await connected.count()) > 0 && (await connected.isVisible().catch(() => false))) {
    return
  }

  try {
    await connectMockWalletViaModal(page)
    await expect(connected).toBeVisible({ timeout: timeoutMs })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    // eslint-disable-next-line no-console -- E2E failure diagnostics for CI / local trace
    console.error('[expectWalletAutoConnected] visibility assertion failed', {
      message,
      strictModeViolation: /strict mode violation/i.test(message),
      connectedCount: await connected.count().catch(() => -1),
    })
    await attachWagmiConnectDiagnostics(page, 'expectWalletAutoConnected failed')
    throw error
  }
}

/**
 * Never navigate into a mid-recompile webpack response (hangs `domcontentloaded`).
 * Production gate: same `/__dev/e2e-ready` probe the warm stack / CI webServer use.
 */
async function gotoOnceWebpackAndBackendReady(page: Page, path: string): Promise<void> {
  await waitForPlaywrightE2eStackReady(page, E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS)
  const maxAttempts = 3
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await page.goto(path, {
        waitUntil: 'domcontentloaded',
        timeout: E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS,
      })
      return
    } catch (error) {
      lastError = error
      const message = error instanceof Error ? error.message : String(error)
      const transient =
        /ERR_NETWORK_CHANGED|ERR_CONNECTION_RESET|ERR_CONNECTION_REFUSED|ERR_ABORTED/i.test(message)
      if (!transient || attempt === maxAttempts) {
        throw error
      }
      await waitForPlaywrightE2eStackReady(page, E2E_DEV_STACK_RECOMPILE_TIMEOUT_MS)
    }
  }
  throw lastError
}

/** Swap navigation with wallet harness query params (EmbeddedWallet off, locale, no eager connect). */
export async function gotoSwapPage(page: Page, path: string): Promise<void> {
  const harnessPath = withPlaywrightWalletHarnessQuery(path)
  await gotoOnceWebpackAndBackendReady(page, withPlaywrightVisitCacheBust(harnessPath))
}

/**
 * Navigate and connect the mock wallet through the production Connect → WalletModal path.
 * Name kept for call-site stability; implementation is **not** silent auto-connect.
 */
export async function gotoWithWalletAutoConnected(
  page: Page,
  path: string,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS
  const harnessPath = withPlaywrightWalletHarnessQuery(path)
  await gotoOnceWebpackAndBackendReady(page, withPlaywrightVisitCacheBust(harnessPath))
  await waitForE2eAppShell(page, harnessPath.split('?')[0] ?? path, timeoutMs)
  await connectMockWalletViaModal(page)
  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({ timeout: timeoutMs })
}

/** After explicit disconnect — navbar Connect affordance, no connected status. */
export async function expectWalletDisconnected(
  page: Page,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS
  await expect(page.getByTestId(TestID.Web3StatusConnected)).not.toBeVisible({ timeout: timeoutMs })
  await expect(page.getByTestId(TestID.NavbarConnectWallet)).toBeVisible({ timeout: timeoutMs })
}

/**
 * Alias of {@link gotoWithWalletAutoConnected} — same production Connect → modal closed loop.
 * Prefer this name in wallet / disconnect / switch-network specs for clarity.
 */
export async function gotoSwapWithManualMockConnect(
  page: Page,
  path: string,
  options?: { timeoutMs?: number },
): Promise<void> {
  await gotoWithWalletAutoConnected(page, path, options)
}

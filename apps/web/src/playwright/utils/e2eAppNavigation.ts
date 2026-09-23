import { expect, type Page } from '@playwright/test'
import { resolvePlaywrightE2eReadyPath } from 'playwright/fixtures/e2eStackHealth'
import {
  E2E_STACK_READY_PROBE_TIMEOUT_MS,
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Wait until the navbar shows Connect or an already-connected wallet control.
 * Matches production helpers used by WalletDropdown / switchNetwork specs.
 */
export async function expectE2eWalletEntryVisible(
  page: Page,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS
  const connect = page.getByTestId(TestID.NavbarConnectWallet)
  const connected = page.getByTestId(TestID.Web3StatusConnected)

  try {
    await expect
      .poll(
        async () => {
          const hasConnect = (await connect.count()) > 0
          const hasConnected = (await connected.count()) > 0
          return hasConnect || hasConnected
        },
        { timeout: timeoutMs },
      )
      .toBe(true)
  } catch (error) {
    const readyPath = resolvePlaywrightE2eReadyPath()
    let e2eReadyStatus: number | null = null
    let e2eReadyBody = ''
    try {
      const res = await page.request.get(readyPath, { timeout: E2E_STACK_READY_PROBE_TIMEOUT_MS })
      e2eReadyStatus = res.status()
      e2eReadyBody = (await res.text()).slice(0, 500)
    } catch (readyError) {
      e2eReadyBody = readyError instanceof Error ? readyError.message : String(readyError)
    }
    // eslint-disable-next-line no-console -- E2E failure closed-loop diagnostics
    console.error('[E2E] expectE2eWalletEntryVisible failed', {
      url: page.url(),
      e2eReadyPath: readyPath,
      e2eReadyStatus,
      e2eReadyBody,
      hasNavbarConnect: (await connect.count()) > 0,
      hasWeb3StatusConnected: (await connected.count()) > 0,
      title: await page.title().catch(() => null),
    })
    throw error
  }
}

/** Navigate and wait for a Playwright-only harness route (Statsig shell + route gate). */
export async function gotoE2eHarness(
  page: Page,
  path: string,
  triggerTestId: string,
  options?: { timeoutMs?: number },
): Promise<void> {
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId(triggerTestId)).toBeVisible({
    timeout: options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
}

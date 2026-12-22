/** Shared Mini Portfolio account-drawer E2E helpers (split files for parallel workers). */

import type { Locator, Page } from '@playwright/test'
import { expect } from 'playwright/fixtures'
import {
  E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  connectMockWalletViaModal,
  withPlaywrightVisitCacheBust,
  withPlaywrightWalletHarnessQuery,
} from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

export const HAYDEN_ADDRESS = '0x50EC05ADe8280758E2077fcBC08D878D4aef79C3'

/**
 * Production connect closed loop, then close the account drawer so AuthenticatedHeader stays
 * `cacheOnly` until hover warms PortfolioBalances (hover-prefetch contract).
 * Modal connect can leave the drawer open — Escape restores the closed-drawer baseline.
 */
export async function gotoSwapAutoConnectedForHoverPrefetch(page: Page): Promise<void> {
  await page.goto(withPlaywrightVisitCacheBust(withPlaywrightWalletHarnessQuery('/swap')), {
    waitUntil: 'domcontentloaded',
  })
  await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
    timeout: PORTFOLIO_E2E_HOVER_PREFETCH_TIMEOUT_MS,
  })
  await connectMockWalletViaModal(page)
  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({
    timeout: E2E_WALLET_AUTO_CONNECT_TIMEOUT_MS,
  })
  // Close drawer if WalletModal → AuthenticatedHeader left it open.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId(TestID.WalletModal)).toHaveCount(0)
}

/**
 * Re-enter the account chip the way React's `onMouseEnter` listens (mouseover/mouseout with
 * relatedTarget), without moving the real pointer across Swap `PrefetchBalancesWrapper`s.
 */
export async function reenterWeb3StatusPrefetchTarget(connected: Locator): Promise<void> {
  await connected.evaluate((node) => {
    // React maps mouseEnter/Leave to bubbling mouseover/mouseout + relatedTarget checks.
    node.dispatchEvent(
      new MouseEvent('mouseout', {
        bubbles: true,
        cancelable: true,
        relatedTarget: document.body,
      }),
    )
    node.dispatchEvent(
      new MouseEvent('mouseover', {
        bubbles: true,
        cancelable: true,
        relatedTarget: document.body,
      }),
    )
  })
}

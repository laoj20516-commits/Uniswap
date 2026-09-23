import { expect, type Page } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { expectE2eWalletEntryVisible } from 'playwright/utils/e2eAppNavigation'
import { expectE2eSwapEthBalanceVisible } from 'playwright/utils/e2eSwapBalance'
import { expectWalletAutoConnected, gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * Navigate to swap with mock wallet connected (Connect → modal) and swap form shell ready.
 * Disconnect / wallet specs that do not assert balance should prefer this over balance polling.
 */
export async function gotoSwapWithWalletConnected(
  page: Page,
  path: string,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS
  await gotoWithWalletAutoConnected(page, path, { timeoutMs })
  await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({ timeout: timeoutMs })
}

/**
 * Navigate to swap with mock wallet connected (Connect → modal), then wait for input ETH balance (Anvil RPC).
 */
export async function gotoSwapWithWalletAndEthBalance(
  page: Page,
  anvil: ExtendedAnvilClient,
  path: string,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS
  await gotoSwapWithWalletConnected(page, path, { timeoutMs })
  await expectE2eSwapEthBalanceVisible(page, anvil, { timeoutMs })
}

/** Manual connect path: swap shell + modal connect + balance row. */
export async function expectSwapConnectedWithEthBalance(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS
  await expectE2eWalletEntryVisible(page, { timeoutMs })
  await expectWalletAutoConnected(page, { timeoutMs })
  await expectE2eSwapEthBalanceVisible(page, anvil, { timeoutMs })
}

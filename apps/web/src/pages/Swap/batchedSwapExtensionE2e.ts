import { expect, type Page } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import {
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { parseEther } from 'viem'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { assume0xAddress } from 'utils/wagmi'
import {
  connectUniswapExtensionWallet,
  installPlaywrightUniswapExtensionProvider,
} from 'pages/Swap/smartWalletExtensionEnableE2e'
import {
  stubBatchedSwapTradingApi,
} from 'pages/Swap/batchedSwapExecutionE2e'
import { clearSmartWalletDelegationForE2e } from 'pages/Swap/smartWalletSwapExecutionE2e'

/** 300 USDC (6 decimals) — covers fillSwapInputAmount('10') with headroom for fees. */
const BATCHED_SWAP_USDC_FUNDING = 300_000_000n
const USDC_ADDRESS = assume0xAddress(USDC_MAINNET.address)

function batchedSwapExtensionPageUrl(swapPath: string): string {
  const flagOverrides = [
    'lng=en-US',
    `featureFlagOverride=${getFeatureFlagName(FeatureFlags.BatchedSwaps)}`,
    `featureFlagOverrideOff=${[
      getFeatureFlagName(FeatureFlags.EmbeddedWallet),
      getFeatureFlagName(FeatureFlags.SmartWallet),
    ].join(',')}`,
    'eagerlyConnect=false',
  ].join('&')
  return swapPath.includes('?') ? `${swapPath}&${flagOverrides}` : `${swapPath}?${flagOverrides}`
}

export async function gotoBatchedSwapExtensionPage(
  page: Page,
  swapPath: string,
  anvil: ExtendedAnvilClient,
): Promise<void> {
  await expect
    .poll(async () => anvil.getBalance({ address: TEST_WALLET_ADDRESS }))
    .toBeGreaterThanOrEqual(parseEther('1'))

  // Path is USDC → DAI; without ERC-20 funding Review stays on Insufficient USDC (no /swap_5792).
  await anvil.setErc20Balance(USDC_ADDRESS, BATCHED_SWAP_USDC_FUNDING)
  await expect
    .poll(async () => anvil.getErc20Balance(USDC_ADDRESS, TEST_WALLET_ADDRESS))
    .toBeGreaterThanOrEqual(BATCHED_SWAP_USDC_FUNDING)

  await page.goto(batchedSwapExtensionPageUrl(swapPath), { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
}

export async function prepareBatchedSwapExtensionWallet(page: Page): Promise<void> {
  await clearSmartWalletDelegationForE2e(page)
  await installPlaywrightUniswapExtensionProvider(page)
  await stubBatchedSwapTradingApi(page)
}

export async function connectExtensionForBatchedSwap(page: Page): Promise<void> {
  await connectUniswapExtensionWallet(page)
}

type ExtensionSendCallsInvocation = {
  callCount: number
  atomicRequired: boolean
  batchId: string
}

/** Extension inject script handles sendCalls locally; poll window state instead of RPC proxy. */
export function installExtensionEip5792Monitor(page: Page): {
  waitForSendCalls: (timeoutMs?: number) => Promise<ExtensionSendCallsInvocation>
  waitForBatchSettled: (timeoutMs?: number) => Promise<{ status: number; receiptCount: number }>
} {
  return {
    waitForSendCalls: async (timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS) => {
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const invocations = (
                window as unknown as { __playwrightSendCallsInvocations?: ExtensionSendCallsInvocation[] }
              ).__playwrightSendCallsInvocations
              return invocations?.length ?? 0
            }),
          { timeout: timeoutMs, message: 'extension wallet_sendCalls was not observed' },
        )
        .toBeGreaterThan(0)

      return page.evaluate(() => {
        const invocations = (
          window as unknown as { __playwrightSendCallsInvocations?: ExtensionSendCallsInvocation[] }
        ).__playwrightSendCallsInvocations
        return invocations![invocations!.length - 1]
      })
    },
    waitForBatchSettled: async (timeoutMs = SWAP_E2E_PAGE_READY_TIMEOUT_MS) => {
      await expect
        .poll(
          async () =>
            page.evaluate(() => {
              const batches = (
                window as unknown as {
                  __playwrightEip5792Batches?: Record<string, { status?: number; txHashes?: string[] }>
                }
              ).__playwrightEip5792Batches
              return Object.values(batches ?? {}).some(
                (batch) => batch.status === 200 && (batch.txHashes?.length ?? 0) > 0,
              )
            }),
          { timeout: timeoutMs, message: 'extension batch did not settle with success receipts' },
        )
        .toBe(true)

      return page.evaluate(() => {
        const batches = (
          window as unknown as {
            __playwrightEip5792Batches?: Record<string, { status?: number; txHashes?: string[] }>
          }
        ).__playwrightEip5792Batches
        const batch = Object.values(batches ?? {}).find(
          (entry) => entry.status === 200 && (entry.txHashes?.length ?? 0) > 0,
        )
        return {
          status: batch?.status ?? 0,
          receiptCount: batch?.txHashes?.length ?? 0,
        }
      })
    },
  }
}

import { expect, type Page } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { SWAP_E2E_PAGE_READY_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { ANVIL_POST_PREPARE_NATIVE_ETH } from 'test-fixtures/anvil/testWallet'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { formatNumber } from 'utilities/src/format/localeBased'
import { NumberType } from 'utilities/src/format/types'

import { formatEther, parseEther } from 'viem'

/** Anvil test wallet is funded with 10k ETH; Permit2 prepare deposits 2 WETH (see `depositWethOnAnvil`). */
export const E2E_ANVIL_FUNDED_ETH = '10000'
/** @deprecated Prefer {@link ANVIL_POST_PREPARE_NATIVE_ETH} / live on-chain match. */
export const E2E_ANVIL_POST_PREPARE_ETH = ANVIL_POST_PREPARE_NATIVE_ETH

/** TokenNonTx display used by CurrencyInputPanel balance (en-US). */
export function formatE2eSwapEthBalanceLabel(wei: bigint): string {
  const eth = Number(formatEther(wei))
  const amount = formatNumber({ input: eth, locale: 'en-US', type: NumberType.TokenNonTx })
  return `${amount} ETH`
}

/**
 * @deprecated Prefer {@link formatE2eSwapEthBalanceLabel} + live on-chain match.
 * Nominal post-prepare TokenNonTx label when Anvil balance is exactly {@link ANVIL_POST_PREPARE_NATIVE_ETH} ETH.
 */
export const E2E_SWAP_ETH_BALANCE_LABEL = formatE2eSwapEthBalanceLabel(
  parseEther(ANVIL_POST_PREPARE_NATIVE_ETH),
)

export const E2E_SWAP_ANY_ETH_BALANCE_TEXT = /[\d,]+\.\d{2}\s*ETH/

/**
 * On-chain gas ETH only (token-input swaps: DAI→USDT do not require the ETH balance label in UI).
 */
export async function expectE2eSwapGasEthOnChain(
  anvil: ExtendedAnvilClient,
  options?: { minEth?: bigint; timeoutMs?: number },
): Promise<void> {
  const minEth = options?.minEth ?? parseEther('0.1')
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS
  await expect
    .poll(async () => anvil.getBalance({ address: TEST_WALLET_ADDRESS }), { timeout: timeoutMs })
    .toBeGreaterThanOrEqual(minEth)
}

/**
 * Wait until the swap input ETH balance label matches the live Anvil balance (TokenNonTx formatting).
 * Production closed loop: UI ← `useOnChainCurrencyBalance` ← `/api/rpc` ← Anvil.
 */
export async function expectE2eSwapEthBalanceMatchesOnChain(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: { timeoutMs?: number; maxWei?: bigint },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS
  await expect(async () => {
    const wei = await anvil.getBalance({ address: TEST_WALLET_ADDRESS })
    if (options?.maxWei !== undefined) {
      expect(wei).toBeLessThan(options.maxWei)
    }
    const label = formatE2eSwapEthBalanceLabel(wei)
    await expect(page.getByText(label).first()).toBeVisible()
  }).toPass({ timeout: timeoutMs })
}

/**
 * Wait for swap input ETH balance in UI.
 * Always matches live Anvil + production TokenNonTx formatting (never a hardcoded funding regex).
 */
export async function expectE2eSwapEthBalanceVisible(
  page: Page,
  anvil: ExtendedAnvilClient,
  options?: { timeoutMs?: number },
): Promise<void> {
  const timeoutMs = options?.timeoutMs ?? SWAP_E2E_PAGE_READY_TIMEOUT_MS

  await expect(page.getByTestId(TestID.Web3StatusConnected)).toBeVisible({ timeout: timeoutMs })
  await expectE2eSwapEthBalanceMatchesOnChain(page, anvil, { timeoutMs })
}

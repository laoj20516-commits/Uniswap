import type { Page } from '@playwright/test'

/** Human-readable chain labels used in E2E (align with Cypress `CYPRESS_E2E_CHAIN_HEX`). */
export const PLAYWRIGHT_E2E_CHAIN_HEX = {
  Ethereum: '0x1',
  Polygon: '0x89',
  Optimism: '0xa',
  Arbitrum: '0xa4b1',
} as const

export type PlaywrightE2EChainLabel = keyof typeof PLAYWRIGHT_E2E_CHAIN_HEX

/** {@link UniverseChainId} values — numeric IDs avoid pulling uniswap into utilities/ui via root index.d.ts. */
const PLAYWRIGHT_E2E_CHAIN_ID: Record<PlaywrightE2EChainLabel, number> = {
  Ethereum: 1,
  Polygon: 137,
  Optimism: 10,
  Arbitrum: 42161,
}

const CHAIN_SWITCH_TIMEOUT_MS = 48_000

async function assertPlaywrightWalletSwitchBridge(page: Page): Promise<void> {
  await page.waitForFunction(() => typeof window.__playwrightSwitchEthereumChain__ === 'function', {
    timeout: CHAIN_SWITCH_TIMEOUT_MS,
  })
}

/** Force EIP-1193 `wallet_switchEthereumChain` (bypasses wagmi same-chain early return). */
export async function switchChainViaWalletProvider(
  page: Page,
  label: PlaywrightE2EChainLabel,
): Promise<void> {
  await assertPlaywrightWalletSwitchBridge(page)
  const chainIdHex = PLAYWRIGHT_E2E_CHAIN_HEX[label]
  await page.evaluate(async (hex) => {
    const switchChain = window.__playwrightSwitchEthereumChain__
    if (!switchChain) {
      throw new Error('switchChainViaWalletProvider: Playwright wagmi E2E bridge missing')
    }
    await switchChain(hex)
  }, chainIdHex)
}

async function assertPlaywrightSelectChainBridge(page: Page): Promise<void> {
  await page.waitForFunction(() => typeof window.__playwrightSelectChain__ === 'function', {
    timeout: CHAIN_SWITCH_TIMEOUT_MS,
  })
}

/**
 * Switch chain via production {@link useSelectChain} (user reject + error callout parity).
 */
export async function switchChainProgrammatic(
  page: Page,
  label: PlaywrightE2EChainLabel,
): Promise<void> {
  await assertPlaywrightSelectChainBridge(page)
  const chainId = PLAYWRIGHT_E2E_CHAIN_ID[label]
  await page.evaluate(async (targetChainId) => {
    const selectChain = window.__playwrightSelectChain__
    if (!selectChain) {
      throw new Error('switchChainProgrammatic: Playwright selectChain bridge missing')
    }
    await selectChain(targetChainId)
  }, chainId)
}

/**
 * Initiate a chain switch without awaiting wallet completion (hang/reject-in-flight tests).
 */
export async function switchChainProgrammaticWithoutAwait(
  page: Page,
  label: PlaywrightE2EChainLabel,
): Promise<void> {
  await assertPlaywrightSelectChainBridge(page)
  const chainId = PLAYWRIGHT_E2E_CHAIN_ID[label]
  await page.evaluate((targetChainId) => {
    const selectChain = window.__playwrightSelectChain__
    if (!selectChain) {
      throw new Error('switchChainProgrammaticWithoutAwait: Playwright selectChain bridge missing')
    }
    void selectChain(targetChainId)
  }, chainId)
}

/** Observed `wallet_switchEthereumChain` calls on the connected Playwright mock provider. */
export async function getWalletSwitchEthereumChainCallCount(page: Page): Promise<number> {
  return page.evaluate(() => window.__pwWalletSwitchEthereumChainCallCount ?? 0)
}

/** Revert to mainnet after tests that change chains. */
export async function resetChainToMainnet(page: Page): Promise<void> {
  try {
    const hasBridge = await page.evaluate(
      () => typeof window.__playwrightSwitchEthereumChain__ === 'function',
    )
    if (!hasBridge || page.isClosed()) {
      return
    }
    // Production / wagmi: same-chain is a no-op. Forcing EIP-1193 while a hang stub left an
    // in-flight switch pending serializes afterEach behind a never-resolving promise.
    const currentHex = await page.evaluate(() => window.__pwMockWalletChainIdHex ?? '0x1')
    if (currentHex.toLowerCase() === PLAYWRIGHT_E2E_CHAIN_HEX.Ethereum.toLowerCase()) {
      return
    }
    await switchChainViaWalletProvider(page, 'Ethereum')
  } catch {
    // Page/navigation torn down after ERR_NETWORK_CHANGED — nothing left to reset.
  }
}

/**
 * Waits for the next `wallet_switchEthereumChain` on the connected EIP-1193 provider
 * (same signal as Cypress `cy.wait('@wallet_switchEthereumChain')` on `:8545`).
 *
 * Pass `baseline` captured **before** {@link switchChainProgrammatic} when waiting for that switch.
 */
export async function waitForWalletSwitchEthereumChain(
  page: Page,
  options?: { baseline?: number },
): Promise<void> {
  const baseline = options?.baseline ?? (await getWalletSwitchEthereumChainCallCount(page))
  await page.waitForFunction(
    (min) => (window.__pwWalletSwitchEthereumChainCallCount ?? 0) > min,
    baseline,
    { timeout: CHAIN_SWITCH_TIMEOUT_MS },
  )
}

/** Wait until at least `minCount` wallet switches observed (URL-driven sync on fresh navigation). */
export async function waitForWalletSwitchEthereumChainMinCount(
  page: Page,
  minCount: number,
): Promise<void> {
  await page.waitForFunction(
    (min) => (window.__pwWalletSwitchEthereumChainCallCount ?? 0) >= min,
    minCount,
    { timeout: CHAIN_SWITCH_TIMEOUT_MS },
  )
}

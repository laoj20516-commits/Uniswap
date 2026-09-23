import { expect, type Page, type Request } from '@playwright/test'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { TEST_WALLET_ADDRESS } from 'playwright/fixtures/anvil'
import { routeApiPath, stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import {
  SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { parseEther } from 'viem'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import {
  clearAnvilEip7702Delegation,
  forceSetAnvilEip7702Delegation,
} from 'test-fixtures/anvil/testWallet'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from 'uniswap/src/constants/caliburDeployments'

const E2E_UNISWAP_DELEGATION_IMPL = OFFICIAL_CALIBUR_DELEGATION_ADDRESS

export function smartWalletSwapPageUrl(swapPath: string): string {
  // EIP-7702 `/v1/swap_7702` is only wired through ServiceBased swap tx info.
  // Turn BatchedSwaps off so undeleted wallets stay on classic `/v1/swap` (7702 still wins when delegated).
  const onFlags = [
    getFeatureFlagName(FeatureFlags.SmartWallet),
    getFeatureFlagName(FeatureFlags.ServiceBasedSwapTransactionInfo),
  ].join(',')
  const offFlags = [
    getFeatureFlagName(FeatureFlags.EmbeddedWallet),
    getFeatureFlagName(FeatureFlags.BatchedSwaps),
  ].join(',')
  const flagOverrides = [
    'lng=en-US',
    `featureFlagOverride=${onFlags}`,
    `featureFlagOverrideOff=${offFlags}`,
  ].join('&')
  return swapPath.includes('?') ? `${swapPath}&${flagOverrides}` : `${swapPath}?${flagOverrides}`
}

export async function gotoSmartWalletSwapPage(
  page: Page,
  swapPath: string,
  anvil: ExtendedAnvilClient,
): Promise<void> {
  await expect
    .poll(async () => anvil.getBalance({ address: TEST_WALLET_ADDRESS }))
    .toBeGreaterThanOrEqual(parseEther('1'))

  // Silent mock auto-connect is disabled — use production Connect → WalletModal path.
  await gotoWithWalletAutoConnected(page, smartWalletSwapPageUrl(swapPath))
  await expect(page.getByTestId(TestID.AmountInputIn)).toBeVisible({ timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS })
}

async function stubCheckDelegationApi(
  page: Page,
  walletAddress: string,
  chainDelegations: Record<
    string,
    {
      isWalletDelegatedToUniswap: boolean
      currentDelegationAddress: string | null
      latestDelegationAddress: string
    }
  >,
): Promise<void> {
  const path = `${uniswapUrls.tradingApiUrl}${uniswapUrls.tradingApiPaths.wallet.checkDelegation}`
  await routeApiPath(page, path, async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        requestId: 'e2e-check-delegation',
        delegationDetails: {
          [walletAddress.toLowerCase()]: chainDelegations,
        },
      }),
    })
  })
}

export async function seedSmartWalletDelegationOnAnvil(
  page: Page,
  options?: { walletAddress?: string; chainId?: string; implementationAddress?: string },
): Promise<void> {
  const walletAddress = options?.walletAddress ?? TEST_WALLET_ADDRESS
  const chainId = options?.chainId ?? '1'
  const impl = options?.implementationAddress ?? E2E_UNISWAP_DELEGATION_IMPL

  await forceSetAnvilEip7702Delegation(resolveAnvilMainnetRpcHttpUrl(), [walletAddress], impl)
  await stubCheckDelegationApi(page, walletAddress, {
    [chainId]: {
      isWalletDelegatedToUniswap: true,
      currentDelegationAddress: impl,
      latestDelegationAddress: impl,
    },
  })
}

export async function clearSmartWalletDelegationForE2e(
  page: Page,
  options?: { walletAddress?: string; chainId?: string },
): Promise<void> {
  const walletAddress = options?.walletAddress ?? TEST_WALLET_ADDRESS
  const chainId = options?.chainId ?? '1'

  await clearAnvilEip7702Delegation(resolveAnvilMainnetRpcHttpUrl(), [walletAddress])
  await stubCheckDelegationApi(page, walletAddress, {
    [chainId]: {
      isWalletDelegatedToUniswap: false,
      currentDelegationAddress: null,
      latestDelegationAddress: E2E_UNISWAP_DELEGATION_IMPL,
    },
  })
}

export async function stubSmartWalletTradingApi(page: Page): Promise<void> {
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.quote)
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.swap7702)
}

export function waitForSwap7702Request(page: Page, timeoutMs = SWAP_E2E_REVIEW_BUTTON_TIMEOUT_MS): Promise<Request> {
  return page.waitForRequest(
    (req) => req.method() === 'POST' && req.url().includes('/swap_7702'),
    { timeout: timeoutMs },
  )
}

export function installLegacySwapRequestGuard(page: Page): { assertLegacySwapNotCalled: () => void } {
  const legacySwapUrls: string[] = []
  const handler = (req: Request) => {
    if (req.method() !== 'POST') {
      return
    }
    const path = new URL(req.url()).pathname
    if (path.endsWith('/v1/swap') && !path.includes('swap_7702') && !path.includes('swap_5792')) {
      legacySwapUrls.push(req.url())
    }
  }
  page.on('request', handler)
  return {
    assertLegacySwapNotCalled: () => {
      page.off('request', handler)
      expect(legacySwapUrls, 'expected smart wallet flow to avoid legacy /v1/swap').toEqual([])
    },
  }
}

export async function expectEnableCalloutVisible(page: Page): Promise<void> {
  await expect(page.getByTestId(TestID.EnableSmartWalletCallout)).toBeVisible({
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
  await expect(page.getByTestId(TestID.EnableSmartWalletButton)).toBeVisible()
}

export async function expectEnableCalloutHidden(page: Page): Promise<void> {
  await expect(page.getByTestId(TestID.EnableSmartWalletCallout)).toBeHidden({
    timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS,
  })
}

/**
 * Assert Trading API `check_delegation` response (delegation Redux SoT — not client getCode).
 * Start this promise *before* the UI action that triggers `refreshDelegation` / wallet sync.
 */
export async function waitForCheckDelegationResponse(
  page: Page,
  expectDelegated: boolean,
  timeoutMs = SWAP_E2E_PAGE_READY_TIMEOUT_MS,
): Promise<void> {
  // Match browser-local Trading API proxy paths as well as absolute gateway URLs.
  // Page often posts `/api/trading/v1/wallet/check_delegation` — match the path suffix.
  const response = await page.waitForResponse(
    (resp) =>
      resp.url().includes('/wallet/check_delegation') &&
      resp.request().method() === 'POST' &&
      resp.status() === 200,
    { timeout: timeoutMs },
  )
  const body = (await response.json()) as {
    delegationDetails?: Record<string, Record<string, { isWalletDelegatedToUniswap?: boolean }>>
  }
  const delegated = body.delegationDetails?.[TEST_WALLET_ADDRESS.toLowerCase()]?.['1']?.isWalletDelegatedToUniswap
  expect(delegated).toBe(expectDelegated)
}

export async function waitForDelegationSyncAfterSeed(page: Page): Promise<void> {
  await expect
    .poll(
      async () => !(await page.getByTestId(TestID.EnableSmartWalletCallout).isVisible().catch(() => false)),
      { timeout: SWAP_E2E_PAGE_READY_TIMEOUT_MS },
    )
    .toBe(true)
}

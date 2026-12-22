import type { Response } from '@playwright/test'
import { expect, testWithAnvil as test } from 'playwright/fixtures'
import {
  E2E_IN_APP_REDIRECT_TIMEOUT_MS,
  EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
  E2E_UI_MICRO_INTERACTION_TIMEOUT_MS,
  IDENTICON_E2E_ENS_RPC_TIMEOUT_MS,
  IDENTICON_E2E_LOOKUP_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import {
  createIsEthereumJsonRpcEthCallResponse,
  ethereumMainnetRpcHostsFromEnv,
} from 'playwright/utils/ensMainnetRpcE2e'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { isLocalAnvilForkEnabled } from 'uniswap/src/features/providers/localAnvilRpc'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** 仅 swap + 关 EmbeddedWallet，避免多余落地页/路由。 */
function identiconSwapUrl(): string {
  const q = new URLSearchParams({
    featureFlagOverrideOff: getFeatureFlagName(FeatureFlags.EmbeddedWallet),
  })
  return `/swap?${q.toString()}`
}

/**
 * `useUnitagsAddressQuery` → GET，URL 含 unitags 且含 address（path 或 query）。
 * 在 `goto` 前挂上 waiter，避免竞态（响应早于断言注册）。
 */
function isUnitagsAddressLookupResponse(response: Response): boolean {
  if (response.request().method() !== 'GET') {
    return false
  }
  let url: string
  try {
    url = response.url().toLowerCase()
  } catch {
    return false
  }
  if (!url.includes('unitag')) {
    return false
  }
  if (!url.includes('address')) {
    return false
  }
  return response.status() > 0 && response.status() < 500
}

/**
 * Minimal browser check: navbar `StatusIcon` mounts `Identicon`; after unitags/ENS settle,
 * the loading spinner gives way to the generated avatar (Unicon) SVG.
 */
test.describe('Identicon', () => {
  test('navbar identicon leaves loading state and shows SVG', async ({ page, anvil: _anvil }) => {
    const url = identiconSwapUrl()

    // Product skips unitags under Anvil/Playwright; ENS avatar always goes browser → `/api/rpc`.
    const skipUnitagLookup = isLocalAnvilForkEnabled()
    const unitagsAddressDone = skipUnitagLookup
      ? Promise.resolve(null)
      : page.waitForResponse(isUnitagsAddressLookupResponse, { timeout: IDENTICON_E2E_LOOKUP_TIMEOUT_MS })
    const ensEthCallDone = page.waitForResponse(
      createIsEthereumJsonRpcEthCallResponse(ethereumMainnetRpcHostsFromEnv()),
      { timeout: IDENTICON_E2E_ENS_RPC_TIMEOUT_MS },
    )

    await gotoWithWalletAutoConnected(page, url)

    const unitagsResponse = await unitagsAddressDone
    const ethCallResponse = await ensEthCallDone
    if (unitagsResponse && !unitagsResponse.ok()) {
      throw new Error(
        `unitags address lookup should succeed (got HTTP ${unitagsResponse.status()} ${unitagsResponse.url()})`,
      )
    }
    if (!ethCallResponse.ok()) {
      throw new Error(
        `ENS/eth_call RPC should succeed (got HTTP ${ethCallResponse.status()} ${ethCallResponse.url()})`,
      )
    }

    const connectedNav = page.getByTestId(TestID.Web3StatusConnected)
    await expect(connectedNav).toBeVisible({ timeout: E2E_IN_APP_REDIRECT_TIMEOUT_MS })

    // AccountDrawer mounts a second StatusIcon (48px) in a portal — scope to navbar affordance.
    const statusIcon = connectedNav.getByTestId(TestID.StatusIconRoot)
    await expect(statusIcon).toBeVisible({ timeout: E2E_UI_MICRO_INTERACTION_TIMEOUT_MS })

    // 网络已 settle；此处主要消化布局与 paint
    await expect(statusIcon.getByTestId(TestID.IdenticonLoader)).toBeHidden({
      timeout: IDENTICON_E2E_LOOKUP_TIMEOUT_MS,
    })
    await expect(statusIcon.locator('svg').first()).toBeVisible({
      timeout: EMBEDDED_WALLET_E2E_INTERACTION_TIMEOUT_MS,
    })
  })
})

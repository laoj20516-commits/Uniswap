import { ONE_MILLION_USDT } from 'playwright/anvil/utils'
import type { Page } from '@playwright/test'
import { expect } from 'playwright/fixtures'
import type { ExtendedAnvilClient } from 'playwright/fixtures/anvil'
import { POSITION_E2E_LOADING_GATE_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { stubTradingApiEndpoint } from 'playwright/fixtures/tradingApi'
import { domClick } from 'playwright/utils/domClick'
import { readLiquidityFormForensicsFromPage } from 'playwright/utils/liquidityFormForensics'
import { recordE2eIssueViaPlaywright } from 'playwright/utils/playwrightE2eIssue'
import { gotoWithWalletAutoConnected } from 'playwright/utils/walletAutoConnect'
import {
  confirmLiquidityReview,
  waitForOwnedV4TokenCount,
} from 'pages/Pool/liquidityExecutionE2e'
import { USDT } from 'uniswap/src/constants/tokens'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { TestID, tokenOptionTestId } from 'uniswap/src/test/fixtures/testIDs'
import {
  RestE2eIssueCode,
  buildRestCreateRangeUiGateE2eContext,
} from 'utilities/src/e2e/restForensics'
import { assume0xAddress } from 'utils/wagmi'

async function bootstrapEthUsdtCreateForm(
  page: Page,
  anvil: ExtendedAnvilClient,
  graphql: { intercept: (op: string, fixture: string) => Promise<void> },
): Promise<void> {
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.lpApproval)
  await stubTradingApiEndpoint(page, uniswapUrls.tradingApiPaths.createLp)
  await graphql.intercept('SearchTokens', 'search_token_tether.json')
  await anvil.setErc20Balance(assume0xAddress(USDT.address), ONE_MILLION_USDT)
  await gotoWithWalletAutoConnected(page, '/positions/create')
  await page.getByRole('button', { name: 'Choose token' }).click()
  await page.getByTestId(TestID.ExploreSearchInput).fill(USDT.address)
  // eslint-disable-next-line
  await page.getByTestId(tokenOptionTestId(1, 'USDT')).first().click()
  await page.getByRole('button', { name: 'Continue' }).click()
}

async function recordCreateRangeUiGateTimeout(page: Page, gate: string): Promise<void> {
  const forensics = await readLiquidityFormForensicsFromPage(page).catch(() => null)
  await recordE2eIssueViaPlaywright(page, {
    severity: 'error',
    code: RestE2eIssueCode.CreateRangeUiGateTimeout,
    message: `Create range UI gate timed out: ${gate}`,
    context: buildRestCreateRangeUiGateE2eContext({
      gate,
      pagePath: page.url(),
      ...(forensics?.restSummary ? { restSummary: forensics.restSummary } : {}),
      ...(forensics?.graphqlSummary ? { graphqlSummary: forensics.graphqlSummary } : {}),
      ...(forensics?.lastDiagnosticSource
        ? { lastDiagnosticsSource: forensics.lastDiagnosticSource }
        : {}),
      ...(forensics?.lastDiagnosticDetail
        ? { lastDiagnosticsDetail: forensics.lastDiagnosticDetail }
        : {}),
      extra: {
        diagnosticsCount: forensics?.diagnosticsCount ?? 0,
        waitSummary: forensics?.waitSummary ?? null,
      },
    }),
  }).catch(() => undefined)
}

async function waitForCreateDepositReady(page: Page): Promise<void> {
  try {
    await expect(page.getByText(/Market price/i).first()).toBeVisible({
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
    await expect(page.getByText(/unavailable/i)).toHaveCount(0, {
      timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
    })
  } catch (error) {
    await recordCreateRangeUiGateTimeout(page, 'market_price')
    throw error
  }
}

async function fillCreateAmountAndOpenReview(page: Page): Promise<void> {
  const amountInput = page.getByTestId(TestID.AmountInputIn).first()
  await amountInput.click()
  // Same Tamagui/RN-web contract as unitag signup: key events drive onChangeText → derived deposit → Review.
  await amountInput.clear()
  await amountInput.pressSequentially('1', { delay: 20 })
  await expect(amountInput).toHaveValue('1', { timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS })
  // HostTestableButtonShell mirrors disabled via role=button+aria-disabled on the host —
  // do not use page-wide getByRole('Review') (strict-mode dual match while disabled).
  const reviewHost = page.getByTestId(TestID.CreatePositionDepositButton)
  try {
    await expect(reviewHost).toBeEnabled({ timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS })
  } catch (error) {
    await recordCreateRangeUiGateTimeout(page, 'review_enabled')
    throw error
  }
  await domClick(reviewHost.locator('button').filter({ hasText: /^Review$/ }))
}

/** Shared Create bootstrap for LP E2E (full-range ETH/USDT V4). */
export async function createEthUsdtFullRangePosition(
  page: Page,
  anvil: ExtendedAnvilClient,
  graphql: { intercept: (op: string, fixture: string) => Promise<void> },
): Promise<void> {
  await bootstrapEthUsdtCreateForm(page, anvil, graphql)
  await waitForCreateDepositReady(page)
  await fillCreateAmountAndOpenReview(page)
  await confirmLiquidityReview(page, anvil, {
    submitButton: page.getByRole('button', { name: 'Create' }),
    successTitle: 'Created position',
    timeoutMs: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
  })
  await waitForOwnedV4TokenCount(anvil, { minCount: 1 })
  await expect(page).toHaveURL(/\/positions/, { timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS })
}

/**
 * Custom-range Create: SegmentedControl OptionButton uses role=button (not tab).
 * +/- buttons mount only when `derivedPositionInfo.pool` (SDK pool) exists AND fullRange is false —
 * REST `poolId` alone is not enough. Assert custom mode via copy, nudge range when controls mount.
 * Pre-confirm gates record REST_CREATE_RANGE_UI_GATE_TIMEOUT with ListPools/rebuild forensics.
 */
export async function createEthUsdtCustomRangePosition(
  page: Page,
  anvil: ExtendedAnvilClient,
  graphql: { intercept: (op: string, fixture: string) => Promise<void> },
): Promise<void> {
  await bootstrapEthUsdtCreateForm(page, anvil, graphql)

  await waitForCreateDepositReady(page)

  const customRangeButton = page.getByRole('button', { name: 'Custom range' })
  try {
    await expect(customRangeButton).toBeVisible({ timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS })
    await customRangeButton.scrollIntoViewIfNeeded()
    // Tamagui Tabs.Tab / OptionButton listens to `onPress` — use domClick, not Playwright click.
    await domClick(customRangeButton)
    const customDescription = page.getByText(/Custom range allows you to concentrate your liquidity/i)
    const customActive = page
      .getByRole('tab', { name: /Custom range/i })
      .or(customRangeButton)
    if (!(await customDescription.isVisible().catch(() => false))) {
      await customRangeButton.focus()
      await page.keyboard.press('Enter')
      if (!(await customDescription.isVisible().catch(() => false))) {
        await domClick(customRangeButton)
      }
    }
    // Prefer copy; fall back to control selection when description is gated (out-of-range / overlay).
    await expect
      .poll(
        async () =>
          (await customDescription.isVisible().catch(() => false)) ||
          (await customActive.getAttribute('data-state').catch(() => null)) === 'active' ||
          (await customActive.getAttribute('aria-selected').catch(() => null)) === 'true',
        { timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS },
      )
      .toBe(true)
  } catch (error) {
    await recordCreateRangeUiGateTimeout(page, 'custom_range_selected')
    throw error
  }

  const minDecrement = page.getByTestId(`${TestID.RangeInputDecrement}-0`)
  const hopButtonsReady = await minDecrement
    .waitFor({ state: 'visible', timeout: 15_000 })
    .then(() => true)
    .catch(() => false)
  if (hopButtonsReady) {
    await domClick(minDecrement)
    await domClick(page.getByTestId(`${TestID.RangeInputIncrement}-1`))
  }

  await fillCreateAmountAndOpenReview(page)
  await confirmLiquidityReview(page, anvil, {
    submitButton: page.getByRole('button', { name: 'Create' }),
    successTitle: 'Created position',
    timeoutMs: POSITION_E2E_LOADING_GATE_TIMEOUT_MS,
  })
  await waitForOwnedV4TokenCount(anvil, { minCount: 1 })
  await expect(page).toHaveURL(/\/positions/, { timeout: POSITION_E2E_LOADING_GATE_TIMEOUT_MS })
}

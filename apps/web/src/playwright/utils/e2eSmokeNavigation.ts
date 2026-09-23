import { expect, type Page } from '@playwright/test'
import {
  SMOKE_E2E_NAV_TIMEOUT_MS,
  SMOKE_E2E_POST_SHELL_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const EXPLORE_STATS_RPC_PATH = 'ExploreStatsService/ExploreStats'
const CONNECT_REST_EXPLORE_FIXTURE_PATH = /\/connect-rest-fixtures\/ExploreStats\./i

/** Register before `page.goto` when the route cold-loads ExploreStats (e.g. `/positions`, `/explore/tokens`). */
export function waitForExploreStatsResponse(page: Page) {
  return page.waitForResponse(
    (response) => {
      const url = response.url()
      return (
        response.ok() &&
        (url.includes(EXPLORE_STATS_RPC_PATH) || CONNECT_REST_EXPLORE_FIXTURE_PATH.test(url))
      )
    },
    { timeout: SMOKE_E2E_NAV_TIMEOUT_MS },
  )
}

/** Landing route: canonical + landing shell (no Statsig gate on this route). */
export async function expectLandingWithCanonicalSmoke(page: Page, landingPath: string): Promise<void> {
  await page.goto(landingPath, { waitUntil: 'domcontentloaded' })
  await Promise.all([
    expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /^https?:\/\//, {
      timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
    }),
    expect(page.getByTestId(TestID.LandingPage)).toBeVisible({
      timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
    }),
  ])
}

/**
 * Swap smoke: `ChooseInputToken` visibility means Statsig bootstrap completed for swap shell.
 * Dev flag health uses the official URL override harness (`useFeatureFlagUrlOverrides`).
 */
export async function expectStatsigSmokeHealthy(page: Page): Promise<void> {
  const flagName = getFeatureFlagName(FeatureFlags.DummyFlagTest, FeatureFlagClient.Web)
  await page.goto(
    withEagerlyConnectDisabled(`/swap?featureFlagOverrideOff=${flagName}`),
    { waitUntil: 'domcontentloaded' },
  )
  await expect(page.getByTestId(TestID.ChooseInputToken)).toBeVisible({
    timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
  })
  await page.getByTestId(TestID.DevFlagsBox).click()
  await expect(page.getByTestId(TestID.DevFlagsBox)).toContainText(`${flagName}: false`, {
    timeout: SMOKE_E2E_POST_SHELL_TIMEOUT_MS,
  })
}

/** Navigate to `/positions` on a warm worker page (cached JS; full route load). */
export async function navigateSmokeToPositions(page: Page): Promise<void> {
  if (page.url().includes('/positions')) {
    return
  }
  await page.goto(withEagerlyConnectDisabled('/positions'), { waitUntil: 'domcontentloaded' })
}

/** Single `/positions` load: shell + ExploreStats (ConnectRPC or connect-rest fixture) + table. */
export async function expectPositionsEmptyStateSmoke(page: Page): Promise<void> {
  const exploreStatsReady = waitForExploreStatsResponse(page)
  await navigateSmokeToPositions(page)
  await Promise.all([
    expect(page.getByRole('heading', { name: /Your positions|你的头寸|你的部位/i })).toBeVisible({
      timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
    }),
    expect(page.getByText(/Welcome to your positions|欢迎查看/i)).toBeVisible({
      timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
    }),
    expect(page.getByRole('link', { name: /Import V2 positions|导入 V2/i })).toBeVisible({
      timeout: SMOKE_E2E_NAV_TIMEOUT_MS,
    }),
    exploreStatsReady,
  ])
  await expect(page.getByTestId(TestID.ExplorePoolsTable)).toBeVisible({
    timeout: SMOKE_E2E_POST_SHELL_TIMEOUT_MS,
  })
}

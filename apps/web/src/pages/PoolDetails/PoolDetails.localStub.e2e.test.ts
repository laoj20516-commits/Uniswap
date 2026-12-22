/**
 * Pool Details (USDC/WETH) — stats shell + liquidity heading must not stick on
 * permanent skeleton or literal "undefined" when prices/ticks are incomplete.
 */
import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  TDP_E2E_CHART_TIMEOUT_MS,
  TDP_E2E_DESCRIBE_TIMEOUT_MS,
  TDP_E2E_PAGE_READY_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { domClick } from 'playwright/utils/domClick'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** Mainnet USDC/WETH 0.05% pool — same address as `poolDataTestDoubles`. */
const USDC_WETH_POOL_ADDRESS = '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640'

test.describe('Pool details (USDC/WETH)', () => {
  test.describe.configure({ timeout: TDP_E2E_DESCRIBE_TIMEOUT_MS })

  test('should show Stats content and never render literal undefined price ratios', async ({
    page,
  }) => {
    await page.goto(
      withEagerlyConnectDisabled(`/explore/pools/ethereum/${USDC_WETH_POOL_ADDRESS}`),
      { waitUntil: 'domcontentloaded' },
    )

    const stats = page.getByTestId(TestID.PoolDetailsStats)
    await expect(stats).toBeVisible({ timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS })
    await expect(stats.getByText(/Stats/i)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await expect(stats.getByText(/TVL/i)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })

    await expect(page.getByTestId(TestID.ChartTypeSelector)).toBeVisible({
      timeout: TDP_E2E_PAGE_READY_TIMEOUT_MS,
    })
    await domClick(page.getByTestId(TestID.ChartTypeSelector))
    // AdaptiveDropdown mounts menu children twice (measure + visible).
    await domClick(page.getByTestId(`${TestID.ChartTypeOption}-Liquidity`).last())

    const ratioHeading = page.locator('#chart-header').getByText(/1 .+ =/)
    await expect(ratioHeading.first()).toBeVisible({ timeout: TDP_E2E_CHART_TIMEOUT_MS })
    const ratioCount = await ratioHeading.count()
    expect(ratioCount).toBeGreaterThan(0)
    for (let i = 0; i < ratioCount; i++) {
      await expect(ratioHeading.nth(i)).not.toContainText('undefined')
    }
  })
})

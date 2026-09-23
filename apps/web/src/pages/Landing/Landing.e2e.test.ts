import { expect, test } from 'playwright/fixtures'
import { withEagerlyConnectDisabled } from 'playwright/fixtures/e2eQuery'
import {
  E2E_IN_APP_REDIRECT_TIMEOUT_MS,
  LANDING_E2E_PAGE_TIMEOUT_MS,
} from 'playwright/fixtures/e2eTimeouts'
import { addBlockedPathsMeta } from 'playwright/utils/blockedPaths'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const MOBILE_VIEWPORT = { width: 375, height: 667 }
/** Intro must be forced or the app routes away from `/` before landing testids appear. */
const LANDING_UNCONNECTED = withEagerlyConnectDisabled('/?intro=true')

test.describe('Landing Page', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('shows landing page when no user state exists', async ({ page }) => {
    await page.goto(LANDING_UNCONNECTED)
    await expect(page.getByTestId(TestID.LandingPage)).toBeVisible({ timeout: LANDING_E2E_PAGE_TIMEOUT_MS })
  })

  test('shows landing page when intro is forced', async ({ page }) => {
    await page.goto(LANDING_UNCONNECTED)
    await expect(page.getByTestId(TestID.LandingPage)).toBeVisible({ timeout: LANDING_E2E_PAGE_TIMEOUT_MS })
  })

  test('allows navigation to pool', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/swap'))
    await page.getByRole('link', { name: 'Pool' }).click()
    await expect(page).toHaveURL('/positions')
  })

  test('allows navigation to pool on mobile', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT)
    await page.goto(withEagerlyConnectDisabled('/swap'))
    await page.getByTestId(TestID.NavCompanyMenu).click()
    await expect(page.getByTestId(TestID.CompanyMenuMobileDrawer)).toBeVisible()
    await page.getByRole('link', { name: 'Pool' }).click()
    await expect(page).toHaveURL('/positions')
  })

  test('does not render landing page when / path is blocked', async ({ page }) => {
    // Inject meta before document bootstrap (same contract as WalletDropdown / production HTML meta).
    await addBlockedPathsMeta(page, '/,/buy')
    await page.goto('/', { waitUntil: 'commit' })
    await expect(page).toHaveURL(/\/swap(\?|$)/, { timeout: E2E_IN_APP_REDIRECT_TIMEOUT_MS })
    await expect(page.getByTestId(TestID.LandingPage)).not.toBeVisible()
    await expect(page.getByTestId(TestID.BuyFiatButton)).not.toBeVisible()
  })

  test('renders UK compliance banner in UK', async ({ page }) => {
    await page.route(
      (url) => {
        try {
          const u = new URL(url)
          if (!u.pathname.includes('/v1/amplitude-proxy')) {
            return false
          }
          const h = u.hostname.toLowerCase()
          return h === 'localhost' || h === '127.0.0.1' || h.includes('uniswap.org')
        } catch {
          return false
        }
      },
      async (route) => {
        try {
          let payload: { events?: unknown[] } = {}
          try {
            payload = (await route.request().postDataJSON()) as { events?: unknown[] }
          } catch {
            payload = {}
          }
          const requestBody = JSON.stringify(payload)
          const originalResponse = await route.fetch()
          const byteSize = new Blob([requestBody]).size
          const eventsLength = Array.isArray(payload.events) ? payload.events.length : 0
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            headers: { ...originalResponse.headers(), 'origin-country': 'GB' },
            body: JSON.stringify({
              code: 200,
              server_upload_time: Date.now(),
              payload_size_bytes: byteSize,
              events_ingested: eventsLength,
            }),
          })
        } catch {
          await route.abort().catch(() => undefined)
        }
      },
    )

    await page.goto(withEagerlyConnectDisabled('/swap'))
    await page.getByText('Read more', { exact: false }).first().click()
    await expect(page.getByText('Disclaimer for UK residents')).toBeVisible({
      timeout: LANDING_E2E_PAGE_TIMEOUT_MS,
    })
  })

  test('does not render UK compliance banner in US', async ({ page }) => {
    await page.goto(withEagerlyConnectDisabled('/swap'))
    await expect(page.getByTestId(TestID.UKDisclaimer)).not.toBeVisible()
  })
})

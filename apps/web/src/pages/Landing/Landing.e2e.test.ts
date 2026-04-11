import { expect, test } from 'playwright/fixtures'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
const MOBILE_VIEWPORT = { width: 375, height: 667 }
const UNCONNECTED_USER_PARAM = '?eagerlyConnect=false' // Query param to prevent automatic wallet connection
const FORCE_INTRO_PARAM = '?intro=true' // Query param to force the intro screen to be displayed
/** Intro must be forced or the app routes away from `/` before landing testids appear. */
const LANDING_UNCONNECTED = `/${UNCONNECTED_USER_PARAM}&${FORCE_INTRO_PARAM.slice(1)}`

test.describe('Landing Page', () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  })

  test('shows landing page when no user state exists', async ({ page }) => {
    await page.goto(LANDING_UNCONNECTED)
    await expect(page.getByTestId(TestID.LandingPage)).toBeVisible({ timeout: 20_000 })
  })

  test('shows landing page when intro is forced', async ({ page }) => {
    await page.goto(`/${FORCE_INTRO_PARAM}&${UNCONNECTED_USER_PARAM.slice(1)}`)
    await expect(page.getByTestId(TestID.LandingPage)).toBeVisible({ timeout: 20_000 })
  })

  test('allows navigation to pool', async ({ page }) => {
    await page.goto(`/swap${UNCONNECTED_USER_PARAM}`)
    await page.getByRole('link', { name: 'Pool' }).click()
    await expect(page).toHaveURL('/positions')
  })

  test('allows navigation to pool on mobile', async ({ page }) => {
    await page.setViewportSize(MOBILE_VIEWPORT)
    await page.goto(`/swap${UNCONNECTED_USER_PARAM}`)
    await page.getByTestId(TestID.NavCompanyMenu).click()
    await expect(page.getByTestId(TestID.CompanyMenuMobileDrawer)).toBeVisible()
    await page.getByRole('link', { name: 'Pool' }).click()
    await expect(page).toHaveURL('/positions')
  })

  test('does not render landing page when / path is blocked', async ({ page }) => {
    await page.route(
      (url) => {
        try {
          const u = new URL(url)
          return u.pathname === '/' && u.search === ''
        } catch {
          return false
        }
      },
      async (route) => {
        try {
          const response = await route.fetch()
          const body = (await response.text()).replace(
            '</head>',
            `<meta property="x:blocked-paths" content="/,/buy"></head>`,
          )
          await route.fulfill({ status: response.status(), headers: response.headers(), body })
        } catch {
          await route.abort().catch(() => undefined)
        }
      },
    )

    await page.goto('/', { waitUntil: 'commit' })
    await expect(page).toHaveURL(/\/swap(\?|$)/, { timeout: 25_000 })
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

    await page.goto(`/swap${UNCONNECTED_USER_PARAM}`)
    await page.getByText('Read more', { exact: false }).first().click()
    await expect(page.getByText('Disclaimer for UK residents')).toBeVisible({ timeout: 20_000 })
  })

  test('does not render UK compliance banner in US', async ({ page }) => {
    await page.goto(`/swap${UNCONNECTED_USER_PARAM}`)
    await expect(page.getByTestId(TestID.UKDisclaimer)).not.toBeVisible()
  })
})

import fs from 'node:fs'
import { expect, type Page, type Route } from '@playwright/test'
import { withPlaywrightE2eQuery } from 'playwright/fixtures/e2eQuery'
import { FIAT_ON_RAMP_E2E_FORM_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { Mocks } from 'playwright/mocks/mocks'
import { connectMockWalletViaModal } from 'playwright/utils/walletAutoConnect'
import {
  moonpayIpAddressToGetCountry,
  type MoonPayIpAddressFixture,
} from 'pages/Swap/Buy/moonpayIpAddress'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

export { moonpayIpAddressToGetCountry }
export type { MoonPayIpAddressFixture }

export const BUY_UI_TIMEOUT_MS = FIAT_ON_RAMP_E2E_FORM_TIMEOUT_MS

type FiatQuoteFixture = {
  error: null
  message: null
  quotes: Array<{
    countryCode: string
    sourceCurrencyCode: string
    sourceAmount: number
    destinationCurrencyCode: string
    serviceProvider?: string
    [key: string]: unknown
  }>
}

type FiatOnRampRouteOverrides = {
  supportedTokensFile?: string
  /** Absolute path to GetCountry JSON (FOR). */
  getCountryFile?: string
  /** Absolute path to SupportedFiatCurrencies JSON (FOR). */
  supportedFiatCurrenciesFile?: string
  /** Inline GetCountry body (takes precedence over getCountryFile). */
  getCountryBody?: { countryCode: string; displayName: string; state?: string }
  /** Inline SupportedFiatCurrencies body (takes precedence over file). */
  supportedFiatCurrenciesBody?: { fiatCurrencies: unknown[] }
  /** When set, Quote responses keep only this provider (e.g. `MOONPAY`). */
  quoteServiceProviderFilter?: string
  /**
   * Stub MoonPay `ip_address` API (`api.moonpay.com`) with a Cypress moonpay IP fixture
   * (closed loop). Buy availability still follows FOR SupportedFiatCurrencies / GetCountry.
   */
  moonpayIpAddressFile?: string
}

function readJsonFile<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T
}

async function fulfillJson(route: Route, body: unknown): Promise<void> {
  await route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify(body),
  })
}

async function mockFiatOnRampRoutes(
  page: Page,
  overrides: FiatOnRampRouteOverrides = {},
): Promise<void> {
  if (overrides.moonpayIpAddressFile) {
    const moonpayPath = overrides.moonpayIpAddressFile
    await page.route('**/api.moonpay.com/**/ip_address*', async (route) => {
      await route.fulfill({ path: moonpayPath })
    })
  }

  await page.route('**/api/for/GetCountry', async (route) => {
    if (overrides.getCountryBody) {
      await fulfillJson(route, overrides.getCountryBody)
      return
    }
    await route.fulfill({ path: overrides.getCountryFile ?? Mocks.FiatOnRamp.get_country })
  })

  await page.route('**/api/for/SupportedFiatCurrencies*', async (route) => {
    if (overrides.supportedFiatCurrenciesBody) {
      await fulfillJson(route, overrides.supportedFiatCurrenciesBody)
      return
    }
    await route.fulfill({
      path: overrides.supportedFiatCurrenciesFile ?? Mocks.FiatOnRamp.supported_fiat_currencies,
    })
  })

  await page.route('**/api/for/SupportedCountries*', async (route) => {
    await route.fulfill({ path: Mocks.FiatOnRamp.supported_countries })
  })

  await page.route('**/api/for/SupportedTokens*', async (route) => {
    await route.fulfill({
      path: overrides.supportedTokensFile ?? Mocks.FiatOnRamp.supported_tokens,
    })
  })

  const quoteTemplate = readJsonFile<FiatQuoteFixture>(Mocks.FiatOnRamp.quotes)
  const providerFilter = overrides.quoteServiceProviderFilter?.toUpperCase()
  await page.route('**/api/for/Quote*', async (route) => {
    let countryCode = 'US'
    let sourceCurrencyCode = 'USD'
    let sourceAmount = 100
    try {
      const body = route.request().postDataJSON() as {
        countryCode?: string
        sourceCurrencyCode?: string
        sourceAmount?: number
      }
      if (typeof body.countryCode === 'string' && body.countryCode.length > 0) {
        countryCode = body.countryCode
      }
      if (typeof body.sourceCurrencyCode === 'string' && body.sourceCurrencyCode.length > 0) {
        sourceCurrencyCode = body.sourceCurrencyCode
      }
      if (typeof body.sourceAmount === 'number' && Number.isFinite(body.sourceAmount)) {
        sourceAmount = body.sourceAmount
      }
    } catch {
      // keep defaults
    }
    const quotes = quoteTemplate.quotes
      .filter((q) =>
        providerFilter
          ? String(q.serviceProvider ?? '').toUpperCase() === providerFilter
          : true,
      )
      .map((q) => ({
        ...q,
        countryCode,
        sourceCurrencyCode,
        sourceAmount,
      }))
    await fulfillJson(route, {
      ...quoteTemplate,
      quotes,
    })
  })
}

async function openBuyFormAndSelectEthereum(page: Page): Promise<void> {
  await page.goto(withPlaywrightE2eQuery('/buy'), { waitUntil: 'domcontentloaded' })
  await connectMockWalletViaModal(page)

  await page.getByTestId(TestID.ChooseInputToken).click()
  const list = page.getByTestId(TestID.ForCurrencyListWrapper)
  await list.getByText('Ethereum', { exact: true }).first().click({ timeout: BUY_UI_TIMEOUT_MS })
}

async function expectContinueEnabled(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled({
    timeout: BUY_UI_TIMEOUT_MS,
  })
}

export async function setupBuyFormWithEthereum(
  page: Page,
  overrides?: FiatOnRampRouteOverrides,
): Promise<void> {
  await mockFiatOnRampRoutes(page, overrides)
  await openBuyFormAndSelectEthereum(page)
}

/**
 * Seed Buy FOR mocks from a Cypress MoonPay IP fixture:
 * - `isBuyAllowed: true` → normal fiat list + GetCountry from alpha2/state
 * - `isBuyAllowed: false` → empty SupportedFiatCurrencies → production
 *   `notAvailableInThisRegion` CTA (`common.notAvailableInRegion.error`)
 */
export async function setupBuyFormFromMoonPayIpAddress(
  page: Page,
  moonpayIpAddressFile: string,
  extras?: Omit<
    FiatOnRampRouteOverrides,
    | 'moonpayIpAddressFile'
    | 'getCountryFile'
    | 'getCountryBody'
    | 'supportedFiatCurrenciesFile'
    | 'supportedFiatCurrenciesBody'
  >,
): Promise<{ isBuyAllowed: boolean }> {
  const ip = readJsonFile<MoonPayIpAddressFixture>(moonpayIpAddressFile)
  const overrides: FiatOnRampRouteOverrides = {
    ...extras,
    moonpayIpAddressFile,
    getCountryBody: moonpayIpAddressToGetCountry(ip),
  }
  if (!ip.isBuyAllowed) {
    overrides.supportedFiatCurrenciesBody = { fiatCurrencies: [] }
  }

  await mockFiatOnRampRoutes(page, overrides)
  await openBuyFormAndSelectEthereum(page)
  return { isBuyAllowed: ip.isBuyAllowed }
}

export async function continueToCheckout(page: Page): Promise<void> {
  await expectContinueEnabled(page)
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByText('Checkout with')).toBeVisible()
}

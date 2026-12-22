/**
 * FOR (Fiat On-Ramp) Local Service
 *
 * Local implementation for FOR API endpoints when Cloudflare Gateway proxy is unavailable.
 * Returns default/mock data for metadata endpoints; Quote local stub returns usable quotes for Buy.
 * 响应数据结构与 backend/src/routes/for/forApi.types.ts 一致，供前端 packages/uniswap 直接使用。
 *
 * SupportedTokens：仅以 backend/src/web/forSupportedTokens.json 为唯一数据源，独立于 generated 文件。
 * Token logos are NOT in this payload (FORSupportedToken has cryptoCurrencyCode/address/chain only);
 * Buy UI resolves logos via GraphQL/Data API + normalizeTokenLogoUrl / buildPreferredTokenLogoSources.
 */

import fs from 'fs'
import path from 'path'
import type { Request } from 'express'
import { getLogger } from '../../../utils/logger.js'
import { loadForServiceConfig } from '../config/forServiceConfig.js'
import type { FORSupportedToken, FORSupportedTokensResponse } from '../forApi.types.js'
import { getBackendWebDir } from '../../../utils/runtimePaths.js'
import { getTransferServiceProvidersLocalStubResponse } from './transferServiceProvidersLocalStubResponse.js'
import {
  getForOffRampWidgetUrlLocalStubResponse,
  getForTransferWidgetUrlLocalStubResponse,
  getForWidgetUrlLocalStubResponse,
} from '../constants/forLocalStubUrls.js'

const FOR_SUPPORTED_TOKENS_JSON = path.join(getBackendWebDir(), 'forSupportedTokens.json')

// ---------------------------------------------------------------------------
// Default data (aligned with frontend types)
// ---------------------------------------------------------------------------

const DEFAULT_COUNTRIES = [
  { countryCode: 'US', displayName: 'United States', state: undefined },
  { countryCode: 'GB', displayName: 'United Kingdom', state: undefined },
  { countryCode: 'DE', displayName: 'Germany', state: undefined },
  { countryCode: 'FR', displayName: 'France', state: undefined },
  { countryCode: 'CA', displayName: 'Canada', state: undefined },
  { countryCode: 'AU', displayName: 'Australia', state: undefined },
  { countryCode: 'JP', displayName: 'Japan', state: undefined },
  { countryCode: 'SG', displayName: 'Singapore', state: undefined },
  { countryCode: 'KR', displayName: 'South Korea', state: undefined },
  { countryCode: 'IN', displayName: 'India', state: undefined },
  { countryCode: 'BR', displayName: 'Brazil', state: undefined },
  { countryCode: 'MX', displayName: 'Mexico', state: undefined },
  { countryCode: 'AR', displayName: 'Argentina', state: undefined },
  { countryCode: 'ES', displayName: 'Spain', state: undefined },
  { countryCode: 'IT', displayName: 'Italy', state: undefined },
  { countryCode: 'NL', displayName: 'Netherlands', state: undefined },
]

const DEFAULT_FIAT_CURRENCIES = [
  { fiatCurrencyCode: 'USD', displayName: 'US Dollar', symbol: '$' },
  { fiatCurrencyCode: 'EUR', displayName: 'Euro', symbol: '€' },
  { fiatCurrencyCode: 'GBP', displayName: 'British Pound', symbol: '£' },
  { fiatCurrencyCode: 'JPY', displayName: 'Japanese Yen', symbol: '¥' },
  { fiatCurrencyCode: 'CAD', displayName: 'Canadian Dollar', symbol: 'C$' },
  { fiatCurrencyCode: 'AUD', displayName: 'Australian Dollar', symbol: 'A$' },
  { fiatCurrencyCode: 'CHF', displayName: 'Swiss Franc', symbol: 'CHF' },
  { fiatCurrencyCode: 'SGD', displayName: 'Singapore Dollar', symbol: 'S$' },
  { fiatCurrencyCode: 'KRW', displayName: 'South Korean Won', symbol: '₩' },
  { fiatCurrencyCode: 'INR', displayName: 'Indian Rupee', symbol: '₹' },
  { fiatCurrencyCode: 'BRL', displayName: 'Brazilian Real', symbol: 'R$' },
  { fiatCurrencyCode: 'MXN', displayName: 'Mexican Peso', symbol: 'MX$' },
]

/** 仅从 backend/src/web/forSupportedTokens.json 读取；文件缺失或解析失败时返回空数组并打日志。 */
function loadSupportedTokens(): FORSupportedToken[] {
  try {
    if (!fs.existsSync(FOR_SUPPORTED_TOKENS_JSON)) {
      getLogger().warn('FOR supported tokens: file not found', { path: FOR_SUPPORTED_TOKENS_JSON })
      return []
    }
    const raw = fs.readFileSync(FOR_SUPPORTED_TOKENS_JSON, 'utf-8')
    const parsed = JSON.parse(raw) as FORSupportedToken[]
    if (!Array.isArray(parsed)) {
      getLogger().warn('FOR supported tokens: invalid format, expected array', { path: FOR_SUPPORTED_TOKENS_JSON })
      return []
    }
    return parsed
  } catch (e) {
    getLogger().warn('FOR supported tokens: read or parse failed', {
      path: FOR_SUPPORTED_TOKENS_JSON,
      error: e instanceof Error ? e.message : String(e),
    })
    return []
  }
}

// ---------------------------------------------------------------------------
// Service handlers
// ---------------------------------------------------------------------------

export function getCountry(): { countryCode: string; displayName: string; state: string | undefined } {
  const config = loadForServiceConfig()
  return {
    countryCode: config.defaultCountryCode,
    displayName: config.defaultCountryDisplayName,
    state: undefined,
  }
}

export function getSupportedCountries(_req: Request): { supportedCountries: Array<{ countryCode: string; displayName: string; state: string | undefined }> } {
  return { supportedCountries: DEFAULT_COUNTRIES }
}

export function getSupportedFiatCurrencies(_req: Request): {
  fiatCurrencies: Array<{ fiatCurrencyCode: string; displayName: string; symbol: string }>
} {
  return { fiatCurrencies: DEFAULT_FIAT_CURRENCIES }
}

export function getSupportedTokens(_req: Request): FORSupportedTokensResponse {
  return { supportedTokens: loadSupportedTokens() }
}

/**
 * 本地桩：网关不可达时仍返回通过校验的 `TransferServiceProviders`，避免 Buy 页 RTK Query 500。
 * 生产勿依赖；仅开发/离线联调（由 FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB 控制）。
 */
export function getTransferServiceProvidersLocalStub(): ReturnType<
  typeof getTransferServiceProvidersLocalStubResponse
> {
  return getTransferServiceProvidersLocalStubResponse()
}

/** 本地桩：返回至少一条可校验的 Quote，使 Buy Continue 在 stub/E2E 下可启用。 */
export function getQuoteLocalStub(): {
  quotes: Array<{
    countryCode: string
    sourceAmount: number
    sourceCurrencyCode: string
    destinationAmount: number
    destinationCurrencyCode: string
    serviceProviderDetails: {
      serviceProvider: string
      name: string
      url: string
      logos: { darkLogo: string; lightLogo: string }
      paymentMethods: string[]
      supportUrl: string
    }
    totalFee: number
    isMostRecentlyUsedProvider: boolean
  }>
  message: null
  error: null
} {
  return {
    quotes: [
      {
        countryCode: 'US',
        sourceAmount: 100,
        sourceCurrencyCode: 'USD',
        destinationAmount: 0.03131402821107613,
        destinationCurrencyCode: 'ETH',
        serviceProviderDetails: {
          serviceProvider: 'STRIPE',
          name: 'Stripe',
          url: 'http://www.stripe.com',
          logos: {
            darkLogo: 'https://images-serviceprovider.meld.io/STRIPE/short_logo_light.png',
            lightLogo: 'https://images-serviceprovider.meld.io/STRIPE/short_logo_light.png',
          },
          paymentMethods: ['Debit Card', 'ACH'],
          supportUrl: 'https://support.stripe.com/',
        },
        totalFee: 2.19,
        isMostRecentlyUsedProvider: false,
      },
      {
        countryCode: 'US',
        sourceAmount: 100,
        sourceCurrencyCode: 'USD',
        destinationAmount: 0.03034965,
        destinationCurrencyCode: 'ETH',
        serviceProviderDetails: {
          serviceProvider: 'COINBASEPAY',
          name: 'Coinbase',
          url: 'https://www.coinbase.com/',
          logos: {
            darkLogo: 'https://images-serviceprovider.meld.io/COINBASEPAY/short_logo_light.png',
            lightLogo: 'https://images-serviceprovider.meld.io/COINBASEPAY/short_logo_light.png',
          },
          paymentMethods: ['Debit Card', 'ACH'],
          supportUrl: 'https://help.coinbase.com/',
        },
        totalFee: 2.83,
        isMostRecentlyUsedProvider: true,
      },
    ],
    message: null,
    error: null,
  }
}

/** 本地桩：返回最小合法 WidgetUrl 响应（与 utilities forLocalStubUrls / 生产 `/buy` 对齐）。 */
export function getWidgetUrlLocalStub(): { id: string; widgetUrl: string } {
  return getForWidgetUrlLocalStubResponse()
}

/** 本地桩：TransferWidgetUrl 响应（结构与 WidgetUrl 一致）。 */
export function getTransferWidgetUrlLocalStub(): { id: string; widgetUrl: string } {
  return getForTransferWidgetUrlLocalStubResponse()
}

/** 本地桩：OffRampWidgetUrl 响应（结构与 WidgetUrl 一致；生产 path `/sell`）。 */
export function getOffRampWidgetUrlLocalStub(): { id: string; widgetUrl: string } {
  return getForOffRampWidgetUrlLocalStubResponse()
}

/**
 * 以下端点不实现本地服务，始终代理到 Cloudflare Gateway（MoonPay/Meld 等）：
 * Quote, TransferServiceProviders, WidgetUrl, TransferWidgetUrl,
 * Transaction, OffRampWidgetUrl, OffRampTransferDetails
 */

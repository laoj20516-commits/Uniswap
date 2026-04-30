/**
 * FOR (Fiat On-Ramp) Local Service
 *
 * Local implementation for FOR API endpoints when Cloudflare Gateway proxy is unavailable.
 * Returns default/mock data for metadata endpoints; transaction/quote endpoints return empty.
 * 响应数据结构与 backend/src/routes/for/forApi.types.ts 一致，供前端 packages/uniswap 直接使用。
 *
 * SupportedTokens：仅以 backend/src/web/forSupportedTokens.json 为唯一数据源，独立于 generated 文件。
 */

import fs from 'fs'
import path from 'path'
import type { Request } from 'express'
import { getLogger } from '../../../utils/logger.js'
import { loadForServiceConfig } from '../config/forServiceConfig.js'
import type { FORSupportedToken, FORSupportedTokensResponse } from '../forApi.types.js'
import { getBackendWebDir } from '../../../utils/runtimePaths.js'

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
export function getTransferServiceProvidersLocalStub(): { serviceProviders: Array<{
  serviceProvider: string
  name: string
  url: string
  logos: { darkLogo: string; lightLogo: string }
  paymentMethods: string[]
}> } {
  return {
    serviceProviders: [
      {
        serviceProvider: 'meld',
        name: 'Meld (local stub)',
        url: 'https://meldcrypto.com',
        logos: {
          darkLogo: 'https://app.uniswap.org/favicon.png',
          lightLogo: 'https://app.uniswap.org/favicon.png',
        },
        paymentMethods: ['card'],
      },
    ],
  }
}

/** 本地桩：返回最小合法 Quote 响应，避免网关不可达时报 500。 */
export function getQuoteLocalStub(): { quotes: []; message: null; error: null } {
  return {
    quotes: [],
    message: null,
    error: null,
  }
}

/** 本地桩：返回最小合法 WidgetUrl 响应。 */
export function getWidgetUrlLocalStub(): { id: string; widgetUrl: string } {
  return {
    id: 'local-widget-stub',
    widgetUrl: 'http://127.0.0.1:3000/buy',
  }
}

/** 本地桩：TransferWidgetUrl 响应（结构与 WidgetUrl 一致）。 */
export function getTransferWidgetUrlLocalStub(): { id: string; widgetUrl: string } {
  return {
    id: 'local-transfer-widget-stub',
    widgetUrl: 'http://127.0.0.1:3000/buy',
  }
}

/** 本地桩：OffRampWidgetUrl 响应（结构与 WidgetUrl 一致）。 */
export function getOffRampWidgetUrlLocalStub(): { id: string; widgetUrl: string } {
  return {
    id: 'local-offramp-widget-stub',
    widgetUrl: 'http://127.0.0.1:3000/sell',
  }
}

/**
 * 以下端点不实现本地服务，始终代理到 Cloudflare Gateway（MoonPay/Meld 等）：
 * Quote, TransferServiceProviders, WidgetUrl, TransferWidgetUrl,
 * Transaction, OffRampWidgetUrl, OffRampTransferDetails
 */

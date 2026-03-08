/**
 * FOR (Fiat On-Ramp) Local Service
 *
 * Local implementation for FOR API endpoints when Cloudflare Gateway proxy is unavailable.
 * Returns default/mock data for metadata endpoints; transaction/quote endpoints return empty.
 */

import type { Request } from 'express'
import { loadForServiceConfig } from '../config/forServiceConfig.js'
import { DEFAULT_SUPPORTED_TOKENS } from './forSupportedTokens.generated.js'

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

// DEFAULT_SUPPORTED_TOKENS: imported from forSupportedTokens.generated.ts
// Generate with: yarn generate:for-supported-tokens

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

export function getSupportedTokens(_req: Request): {
  supportedTokens: Array<{
    cryptoCurrencyCode: string
    displayName: string
    address: string
    cryptoCurrencyChain: string
    chainId: string
    symbol: string
  }>
} {
  return { supportedTokens: [...DEFAULT_SUPPORTED_TOKENS] }
}

/**
 * 以下端点不实现本地服务，始终代理到 Cloudflare Gateway（MoonPay/Meld 等）：
 * Quote, TransferServiceProviders, WidgetUrl, TransferWidgetUrl,
 * Transaction, OffRampWidgetUrl, OffRampTransferDetails
 */

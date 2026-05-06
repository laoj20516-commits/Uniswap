/**
 * FOR (Fiat On-Ramp / Off-Ramp) API 契约类型
 *
 * 后端实现 FOR 接口时，请求体与响应体须与此处及 validateForApiResponse 中的 Zod 一致。
 * 前端类型见：packages/uniswap/src/features/fiatOnRamp/types.ts
 *
 * 本地实现的端点：GetCountry, SupportedCountries, SupportedTokens, SupportedFiatCurrencies
 */

// ---------------------------------------------------------------------------
// 通用
// ---------------------------------------------------------------------------

export type RampDirection = 0 | 1 // 0=ONRAMP, 1=OFFRAMP

// ---------------------------------------------------------------------------
// GetCountry
// ---------------------------------------------------------------------------

export type FORGetCountryResponse = {
  countryCode: string
  displayName: string
  state: string | undefined
}

// ---------------------------------------------------------------------------
// SupportedCountries
// ---------------------------------------------------------------------------

export type FORCountry = {
  countryCode: string
  displayName: string
  state: string | undefined
}

export type FORSupportedCountriesRequest = {
  rampDirection?: RampDirection
}

export type FORSupportedCountriesResponse = {
  supportedCountries: FORCountry[]
}

// ---------------------------------------------------------------------------
// SupportedTokens（前端用此结构建 currencyId、查 Data API、合并列表）
// ---------------------------------------------------------------------------

export type FORSupportedTokensRequest = {
  fiatCurrency: string
  countryCode: string
  rampDirection?: RampDirection
}

/** 单条支持代币，与前端 FORSupportedToken 一致。address 原生时为 0x0000... */
export type FORSupportedToken = {
  cryptoCurrencyCode: string
  displayName: string
  address: string
  cryptoCurrencyChain: string
  chainId: string
  symbol: string
}

export type FORSupportedTokensResponse = {
  supportedTokens: FORSupportedToken[]
}

// ---------------------------------------------------------------------------
// SupportedFiatCurrencies
// ---------------------------------------------------------------------------

export type FORSupportedFiatCurrenciesRequest = {
  countryCode: string
  rampDirection?: RampDirection
}

export type FORSupportedFiatCurrency = {
  fiatCurrencyCode: string
  displayName: string
  symbol: string
}

export type FORSupportedFiatCurrenciesResponse = {
  fiatCurrencies: FORSupportedFiatCurrency[]
}

// ---------------------------------------------------------------------------
// TransferServiceProviders（与 packages/uniswap fiatOnRamp types 对齐）
// ---------------------------------------------------------------------------

export type FORLogo = {
  darkLogo: string
  lightLogo: string
}

export type FORServiceProvider = {
  serviceProvider: string
  name: string
  url: string
  logos: FORLogo
  paymentMethods: string[]
  supportUrl?: string
  /** 若返回则直接打开，无需再请求 TransferWidgetUrl（WEB-4417）。 */
  widgetUrl?: string
}

export type FORServiceProvidersResponse = {
  serviceProviders: FORServiceProvider[]
}

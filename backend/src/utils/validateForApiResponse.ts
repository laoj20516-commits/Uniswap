/**
 * FOR (Fiat On-Ramp / Off-Ramp) API Response Validation
 *
 * 参考 validateTradingApiResponse.ts 和 validateConnectRpc.ts：
 * - Zod 校验响应是否符合 FOR API 契约（server/src/routes/for/FOR_API_CONTRACT.md）
 * - 缺失字段补全：logos 缺少 darkFullLogo/lightFullLogo 时，用 darkLogo/lightLogo 作为 fallback
 * - 错误响应：4xx/5xx 统一返回 { errorCode, message }
 *
 * 类型同步：契约变更时需同步更新 packages/uniswap/src/features/fiatOnRamp/types.ts
 */

import { z } from 'zod'
import { getLogger } from './logger.js'

// ---------------------------------------------------------------------------
// Zod schemas（与 FOR_API_CONTRACT.md 及 packages/uniswap/.../fiatOnRamp/types.ts 一致）
// ---------------------------------------------------------------------------

const stringOptional = z.string().optional()
const stringNullable = z.string().nullable().optional()

/** FORCountry */
const FORCountrySchema = z.object({
  countryCode: z.string().min(1),
  displayName: z.string().min(1),
  state: z.union([z.string(), z.undefined(), z.null()]).optional(),
})

/** FORServiceProvider logos：darkLogo/lightLogo 必填；darkFullLogo/lightFullLogo 可选（由 fallback 补全） */
const FORLogosSchema = z.object({
  darkLogo: z.string(),
  lightLogo: z.string(),
  darkFullLogo: z.string().optional(),
  lightFullLogo: z.string().optional(),
})

/** FORServiceProvider */
const FORServiceProviderSchema = z.object({
  serviceProvider: z.string().min(1),
  name: z.string().min(1),
  url: z.string(),
  logos: FORLogosSchema,
  paymentMethods: z.array(z.string()),
  supportUrl: stringOptional,
  widgetUrl: z.string().min(1).optional(),
})

/** FORQuote */
const FORQuoteSchema = z.object({
  countryCode: z.string().nullable(),
  sourceAmount: z.number(),
  sourceCurrencyCode: z.string().min(1),
  destinationAmount: z.number(),
  destinationCurrencyCode: z.string().min(1),
  serviceProviderDetails: FORServiceProviderSchema,
  totalFee: z.number(),
  isMostRecentlyUsedProvider: z.boolean(),
  /** Gateway may return a ready-to-open widget URL to avoid a separate WidgetUrl call. */
  widgetUrl: z.string().min(1).optional(),
})

/** FORSupportedToken */
const FORSupportedTokenSchema = z.object({
  cryptoCurrencyCode: z.string().min(1),
  displayName: z.string().min(1),
  address: z.string().min(1),
  cryptoCurrencyChain: z.string().min(1),
  chainId: z.string().min(1),
  symbol: z.string().min(1),
})

/** FORSupportedFiatCurrency */
const FORSupportedFiatCurrencySchema = z.object({
  fiatCurrencyCode: z.string().min(1),
  displayName: z.string().min(1),
  symbol: z.string().min(1),
})

/** OffRampTransferDetails logos：含 darkFullLogo/lightFullLogo，由 fallback 补全 */
const OffRampLogosSchema = z.object({
  darkLogo: z.string(),
  lightLogo: z.string(),
  darkFullLogo: z.string().optional(),
  lightFullLogo: z.string().optional(),
})

/** FORCryptoDetails */
const FORCryptoDetailsSchema = z.object({
  walletAddress: z.string().min(1),
  networkFee: z.number(),
  transactionFee: z.number(),
  totalFee: z.number(),
  blockchainTransactionId: z.string().min(1),
  chainId: z.string().min(1),
})

/** FORTransaction */
const FORTransactionSchema = z.object({
  id: z.string().min(1),
  status: z.string().min(1),
  sourceAmount: z.number().optional(),
  sourceCurrencyCode: z.string().min(1),
  destinationAmount: z.number().optional(),
  destinationCurrencyCode: z.string().min(1),
  destinationContractAddress: z.string().min(1),
  serviceProviderDetails: FORServiceProviderSchema,
  cryptoDetails: FORCryptoDetailsSchema,
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
  externalSessionId: z.string().min(1),
})

// Response schemas
const GetCountryResponseSchema = FORCountrySchema
const SupportedCountriesResponseSchema = z.object({
  supportedCountries: z.array(FORCountrySchema),
})
const SupportedTokensResponseSchema = z.object({
  supportedTokens: z.array(FORSupportedTokenSchema),
})
const SupportedFiatCurrenciesResponseSchema = z.object({
  fiatCurrencies: z.array(FORSupportedFiatCurrencySchema),
})
const QuoteResponseSchema = z.object({
  quotes: z.union([z.array(FORQuoteSchema).nullable(), z.array(z.null())]),
  message: stringNullable,
  error: stringNullable,
})
const TransferServiceProvidersResponseSchema = z.object({
  serviceProviders: z.array(FORServiceProviderSchema),
})
const WidgetUrlResponseSchema = z.object({
  id: z.string().min(1),
  widgetUrl: z.string().min(1),
})
const OffRampTransferDetailsResponseSchema = z.object({
  chainId: z.string().min(1),
  provider: z.string().min(1),
  tokenAddress: z.string().min(1),
  baseCurrencyCode: z.string().min(1),
  baseCurrencyAmount: z.number(),
  depositWalletAddress: z.string().min(1),
  logos: OffRampLogosSchema,
  depositWalletAddressTag: stringOptional,
  errorCode: stringOptional,
})
const TransactionResponseSchema = z.object({
  transaction: FORTransactionSchema.optional(),
})

/** 支持的 FOR 响应类型 */
export const FOR_RESPONSE_TYPES = [
  'GetCountry',
  'SupportedCountries',
  'SupportedTokens',
  'SupportedFiatCurrencies',
  'Quote',
  'TransferServiceProviders',
  'WidgetUrl',
  'OffRampTransferDetails',
  'Transaction',
] as const

export type ForResponseType = (typeof FOR_RESPONSE_TYPES)[number]

const FOR_RESPONSE_SCHEMAS: Record<ForResponseType, z.ZodType<unknown>> = {
  GetCountry: GetCountryResponseSchema,
  SupportedCountries: SupportedCountriesResponseSchema,
  SupportedTokens: SupportedTokensResponseSchema,
  SupportedFiatCurrencies: SupportedFiatCurrenciesResponseSchema,
  Quote: QuoteResponseSchema,
  TransferServiceProviders: TransferServiceProvidersResponseSchema,
  WidgetUrl: WidgetUrlResponseSchema,
  OffRampTransferDetails: OffRampTransferDetailsResponseSchema,
  Transaction: TransactionResponseSchema,
}

// ---------------------------------------------------------------------------
// Logos fallback：缺少 darkFullLogo/lightFullLogo 时用 darkLogo/lightLogo
// ---------------------------------------------------------------------------

type LogosLike = {
  darkLogo?: string
  lightLogo?: string
  darkFullLogo?: string
  lightFullLogo?: string
}

/**
 * 对 logos 对象应用 fallback：若缺少 darkFullLogo/lightFullLogo，用 darkLogo/lightLogo 补全。
 */
export function applyLogosFallback(logos: LogosLike | undefined): LogosLike | undefined {
  if (!logos || typeof logos !== 'object') {return logos}
  const darkLogo = logos.darkLogo ?? ''
  const lightLogo = logos.lightLogo ?? ''
  return {
    ...logos,
    darkLogo,
    lightLogo,
    darkFullLogo: logos.darkFullLogo ?? darkLogo,
    lightFullLogo: logos.lightFullLogo ?? lightLogo,
  }
}

/**
 * 对任意响应对象递归应用 logos fallback。
 * 处理 serviceProviderDetails.logos、offRampTransferDetails.logos 等嵌套结构。
 */
export function applyForResponseFallbacks(data: unknown): unknown {
  if (data == null) {return data}
  if (Array.isArray(data)) {
    return data.map((item) => applyForResponseFallbacks(item))
  }
  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>
    const result = { ...obj }

    if (obj.logos && typeof obj.logos === 'object') {
      result.logos = applyLogosFallback(obj.logos as LogosLike)
    }
    if (obj.serviceProviderDetails && typeof obj.serviceProviderDetails === 'object') {
      const sp = obj.serviceProviderDetails as Record<string, unknown>
      if (sp.logos && typeof sp.logos === 'object') {
        result.serviceProviderDetails = {
          ...sp,
          logos: applyLogosFallback(sp.logos as LogosLike),
        }
      }
    }
    if (obj.transaction && typeof obj.transaction === 'object') {
      result.transaction = applyForResponseFallbacks(obj.transaction)
    }
    if (obj.quotes && Array.isArray(obj.quotes)) {
      result.quotes = (obj.quotes as unknown[]).map((q) => applyForResponseFallbacks(q))
    }
    if (obj.serviceProviders && Array.isArray(obj.serviceProviders)) {
      result.serviceProviders = (obj.serviceProviders as unknown[]).map((s) => applyForResponseFallbacks(s))
    }
    if (obj.supportedCountries && Array.isArray(obj.supportedCountries)) {
      result.supportedCountries = obj.supportedCountries // FORCountry 无 logos
    }

    return result
  }
  return data
}

// ---------------------------------------------------------------------------
// Response validation
// ---------------------------------------------------------------------------

function formatZodError(issues: z.ZodIssue[]): string {
  return issues.map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ')
}

export type ValidateForResponseResult =
  | { success: true; data: unknown }
  | { success: false; error: string }

/**
 * 校验 FOR API 响应是否符合契约。
 * 契约定义见 server/src/routes/for/FOR_API_CONTRACT.md，
 * 前端类型见 packages/uniswap/src/features/fiatOnRamp/types.ts。
 */
/** Gateway may repeat the same chain/contract; keep first occurrence for deterministic lists. */
function dedupeSupportedTokens(data: { supportedTokens: Array<{ chainId: string; address: string; cryptoCurrencyCode: string }> }): {
  supportedTokens: typeof data.supportedTokens
} {
  const seen = new Set<string>()
  const supportedTokens = data.supportedTokens.filter((t) => {
    const key = `${t.chainId}-${t.address.toLowerCase()}-${t.cryptoCurrencyCode.toLowerCase()}`
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
  if (supportedTokens.length < data.supportedTokens.length) {
    getLogger().info('FOR SupportedTokens: removed duplicate rows after validation', {
      before: data.supportedTokens.length,
      after: supportedTokens.length,
    })
  }
  return { supportedTokens }
}

export function validateForResponse(response: unknown, responseType: ForResponseType): ValidateForResponseResult {
  if (responseType && !FOR_RESPONSE_TYPES.includes(responseType)) {
    return { success: false, error: `Unknown FOR response type: ${responseType}` }
  }

  const schema = FOR_RESPONSE_SCHEMAS[responseType]
  const result = schema.safeParse(response)

  if (!result.success) {
    const errorDetail = formatZodError(result.error.issues)
    getLogger().warn('FOR API response validation failed', {
      responseType,
      error: errorDetail,
    })
    return {
      success: false,
      error: `Invalid ${responseType}: ${errorDetail}`,
    }
  }

  if (responseType === 'SupportedTokens') {
    return { success: true, data: dedupeSupportedTokens(result.data as { supportedTokens: Array<{ chainId: string; address: string; cryptoCurrencyCode: string }> }) }
  }

  return { success: true, data: result.data }
}

/**
 * 校验、应用 fallback、返回通过校验的数据。
 * 若校验失败返回 null，调用方应返回 502 或记录错误。
 */
export function validateAndNormalizeForResponse(
  response: unknown,
  responseType: ForResponseType
): { success: true; data: unknown } | { success: false; error: string } {
  const withFallbacks = applyForResponseFallbacks(response)
  return validateForResponse(withFallbacks, responseType)
}

// ---------------------------------------------------------------------------
// 统一错误响应格式：{ errorCode, message }
// ---------------------------------------------------------------------------

export type ForErrorCode =
  | 'INVALID_REQUEST'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'PROXY_ERROR'
  | 'INTERNAL'

/**
 * 生成 FOR API 4xx/5xx 统一错误响应体。
 * 契约要求：错误时返回 { errorCode, message }。
 */
export function formatForErrorResponse(
  errorCode: ForErrorCode,
  message: string,
  extras?: Record<string, unknown>
): { errorCode: string; message: string } & Record<string, unknown> {
  const body: Record<string, unknown> = {
    errorCode,
    message,
    ...extras,
  }
  return body as { errorCode: string; message: string } & Record<string, unknown>
}

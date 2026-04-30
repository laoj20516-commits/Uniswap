/**
 * Conversion Proxy Service
 *
 * Service for proxying conversion tracking requests to external APIs
 * (Twitter, Reddit, Google Ads) with validation, security, and error handling.
 *
 * 货币换算：统一从 convertDataApiService（行情层）获取，其内部使用 currencyService 的
 * getBundle / getPriceInUsdFromChainAndAddress / getFiatUsdPerUnit，无默认兜底。
 */

import { getLogger } from '../utils/logger.js'
import { parseSafe } from '../types/scalars.js'
import { ConversionProxyConfig, loadConversionProxyConfig } from './config/conversionProxyConfig.js'
import type { ProxyRequest } from '../types/connectrpc.js'
import { Currency } from '../types/graphql.js'
import axios, { AxiosRequestConfig } from 'axios'

/** Plain JSON shapes for conversionproxy.v1 (match api_pb / frontend fromJson; no runtime import from packages/uniswap in Node). */
export type ConversionProxyHeader = { key: string; value: string }
export type ConversionProxyResponsePlain = {
  status: number
  statusText: string
  body: string
  headers: ConversionProxyHeader[]
}
import { retryWithBackoff } from '../graphql/utils/retry.js'

/**
 * Validate proxy request
 */
function validateRequest(
  request: Partial<ProxyRequest>,
  config: ConversionProxyConfig
): { isValid: boolean; error?: string } {
  if (!request) {
    return { isValid: false, error: 'Request is required' }
  }

  const requestAny = request as Record<string, unknown>

  // Validate required fields
  if (!requestAny.to || typeof requestAny.to !== 'string') {
    return { isValid: false, error: 'Target URL (to) is required' }
  }

  if (!requestAny.method || typeof requestAny.method !== 'string') {
    return { isValid: false, error: 'HTTP method is required' }
  }

  const targetUrl = requestAny.to as string
  const method = (requestAny.method as string).toUpperCase()

  // Validate method
  if (!config.allowedMethods.includes(method)) {
    return { isValid: false, error: `Method ${method} is not allowed` }
  }

  // Validate URL format
  try {
    const url = new URL(targetUrl)
    if (!['http:', 'https:'].includes(url.protocol)) {
      return { isValid: false, error: 'Only HTTP and HTTPS protocols are allowed' }
    }
  } catch (error) {
    return { isValid: false, error: 'Invalid URL format' }
  }

  // Check blocked URL patterns
  for (const pattern of config.blockedUrlPatterns) {
    try {
      // 来自配置的 URL 模式；无效模式在 catch 中记录并跳过
      // eslint-disable-next-line security/detect-non-literal-regexp -- user-configured allow/block patterns
      const regex = new RegExp(pattern)
      if (regex.test(targetUrl)) {
        return { isValid: false, error: `URL matches blocked pattern: ${pattern}` }
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ConversionProxy: Invalid blocked URL pattern', { pattern, error })
      }
    }
  }

  // Check allowed URL patterns
  let matchesAllowedPattern = false
  for (const pattern of config.allowedUrlPatterns) {
    try {
      // eslint-disable-next-line security/detect-non-literal-regexp -- user-configured allow/block patterns
      const regex = new RegExp(pattern)
      if (regex.test(targetUrl)) {
        matchesAllowedPattern = true
        break
      }
    } catch (error) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ConversionProxy: Invalid allowed URL pattern', { pattern, error })
      }
    }
  }

  if (!matchesAllowedPattern) {
    return { isValid: false, error: `URL does not match any allowed pattern` }
  }

  // Validate body size
  if (requestAny.body && typeof requestAny.body === 'string') {
    const bodySize = Buffer.byteLength(requestAny.body, 'utf8')
    if (bodySize > config.maxBodySize) {
      return { isValid: false, error: `Request body size (${bodySize}) exceeds maximum (${config.maxBodySize})` }
    }
  }

  // Validate headers count
  if (requestAny.headers && Array.isArray(requestAny.headers)) {
    if (requestAny.headers.length > config.maxHeaders) {
      return { isValid: false, error: `Number of headers (${requestAny.headers.length}) exceeds maximum (${config.maxHeaders})` }
    }
  }

  return { isValid: true }
}

/**
 * Convert Header array to axios headers object
 */
function convertHeadersToAxiosHeaders(headers: ConversionProxyHeader[]): Record<string, string> {
  const axiosHeaders: Record<string, string> = {}
  for (const header of headers) {
    if (header.key && header.value) {
      axiosHeaders[header.key] = header.value
    }
  }
  return axiosHeaders
}

/**
 * Convert axios response headers to Header array
 */
function convertAxiosHeadersToHeaders(headers: Record<string, string>): ConversionProxyHeader[] {
  const headerArray: ConversionProxyHeader[] = []
  for (const [key, value] of Object.entries(headers)) {
    headerArray.push({ key, value: String(value) })
  }
  return headerArray
}

/**
 * Proxy request to target URL
 */
async function proxyRequest(
  request: Partial<ProxyRequest>,
  config: ConversionProxyConfig
): Promise<ConversionProxyResponsePlain> {
  const requestAny = request as Record<string, unknown>
  const targetUrl = requestAny.to as string
  const method = (requestAny.method as string).toUpperCase()
  const body = requestAny.body as string | undefined
  const headers = (requestAny.headers as ConversionProxyHeader[]) || []

  if (config.enableDetailedLogging) {
    getLogger().debug('ConversionProxy: Proxying request', {
      targetUrl,
      method,
      hasBody: !!body,
      bodySize: body ? Buffer.byteLength(body, 'utf8') : 0,
      headerCount: headers.length,
    })
  }

  // Convert headers to axios format
  const axiosHeaders = convertHeadersToAxiosHeaders(headers)

  // Prepare axios config
  const axiosConfig: AxiosRequestConfig = {
    method: method as any,
    url: targetUrl,
    headers: axiosHeaders,
    timeout: config.requestTimeout,
    validateStatus: () => true, // Accept all status codes
    maxRedirects: 5,
  }

  // Add body for methods that support it
  if (body && ['POST', 'PUT', 'PATCH'].includes(method)) {
    axiosConfig.data = body
  }

  try {
    // Execute request with retry
    const response = await retryWithBackoff(
      async () => {
        return await axios(axiosConfig)
      },
      {
        maxAttempts: config.maxRetries + 1, // +1 because first attempt is not a retry
        initialDelay: config.retryDelay,
      }
    )

    // Convert response to plain ProxyResponse JSON shape
    const proxyResponse: ConversionProxyResponsePlain = {
      status: response.status,
      statusText: response.statusText || getStatusText(response.status),
      body: typeof response.data === 'string' ? response.data : JSON.stringify(response.data),
      headers: convertAxiosHeadersToHeaders(response.headers as Record<string, string>),
    }

    if (config.enableDetailedLogging) {
      getLogger().debug('ConversionProxy: Proxy response received', {
        targetUrl,
        method,
        status: response.status,
        statusText: response.statusText,
        bodySize: proxyResponse.body ? Buffer.byteLength(proxyResponse.body, 'utf8') : 0,
        headerCount: proxyResponse.headers.length,
      })
    }

    return proxyResponse
  } catch (error) {
    getLogger().error('ConversionProxy: Proxy request failed', {
      targetUrl,
      method,
      error: error instanceof Error ? error.message : String(error),
    })

    // Return error response
    const errorResponse: ConversionProxyResponsePlain = {
      status: 500,
      statusText: 'Internal Server Error',
      body: JSON.stringify({
        error: 'Proxy request failed',
        message: error instanceof Error ? error.message : String(error),
      }),
      headers: [],
    }

    return errorResponse
  }
}

/**
 * Get HTTP status text for status code
 */
function getStatusText(status: number): string {
  const statusTexts: Record<number, string> = {
    200: 'OK',
    201: 'Created',
    204: 'No Content',
    400: 'Bad Request',
    401: 'Unauthorized',
    403: 'Forbidden',
    404: 'Not Found',
    500: 'Internal Server Error',
    502: 'Bad Gateway',
    503: 'Service Unavailable',
    504: 'Gateway Timeout',
  }
  return statusTexts[status] || 'Unknown'
}

/**
 * Handle currency conversion request (internal service call)
 * This handles requests with requestType === 'currency_conversion' or 'convert'
 *
 * 数据来源：convertDataApiService.convertUsingDerivedETHAndBundle（行情层），
 * 其内部使用 currencyService 的 getBundle、getPriceInUsdFromChainAndAddress、getFiatUsdPerUnit，无默认兜底。
 *
 * ✅ 正确使用 config 参数来控制日志、验证等行为
 */
async function handleCurrencyConversion(
  request: Partial<ProxyRequest>,
  config: ConversionProxyConfig
): Promise<ConversionProxyResponsePlain> {
  try {
    const requestAny = request as Record<string, unknown>
    const body = requestAny.body as string | undefined

    if (config.enableDetailedLogging) {
      getLogger().debug('ConversionProxy: Handling currency conversion request', {
        hasBody: !!body,
        bodySize: body ? Buffer.byteLength(body, 'utf8') : 0,
      })
    }

    if (!body) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ConversionProxy: Request body is missing for currency conversion')
      }
      return {
        status: 400,
        statusText: 'Bad Request',
        body: JSON.stringify({ error: 'Request body is required for currency conversion' }),
        headers: [],
      }
    }

    // ✅ 使用 config.maxBodySize 验证请求体大小
    // Use config.maxBodySize to validate request body size
    const bodySize = Buffer.byteLength(body, 'utf8')
    if (bodySize > config.maxBodySize) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ConversionProxy: Request body size exceeds maximum', {
          bodySize,
          maxBodySize: config.maxBodySize,
        })
      }
      return {
        status: 400,
        statusText: 'Bad Request',
        body: JSON.stringify({
          error: `Request body size (${bodySize}) exceeds maximum (${config.maxBodySize})`
        }),
        headers: [],
      }
    }

    const parsed = parseSafe(body)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ConversionProxy: Invalid JSON in request body')
      }
      return {
        status: 400,
        statusText: 'Bad Request',
        body: JSON.stringify({ error: 'Invalid JSON in request body' }),
        headers: [],
      }
    }
    const conversionParams = parsed as { fromAmount?: { currency: string; value: number }; toCurrency?: string }

    const { fromAmount, toCurrency } = conversionParams

    // ✅ 使用 config.enableValidation 控制验证
    // Use config.enableValidation to control validation
    if (config.enableValidation) {
      if (!fromAmount || !toCurrency) {
        if (config.enableDetailedLogging) {
          getLogger().warn('ConversionProxy: Missing required parameters', {
            hasFromAmount: !!fromAmount,
            hasToCurrency: !!toCurrency,
          })
        }
        return {
          status: 400,
          statusText: 'Bad Request',
          body: JSON.stringify({ error: 'Missing required parameters: fromAmount and toCurrency are required' }),
          headers: [],
        }
      }

      // 验证 fromAmount 结构
      if (!fromAmount.currency || typeof fromAmount.value !== 'number') {
        if (config.enableDetailedLogging) {
          getLogger().warn('ConversionProxy: Invalid fromAmount structure', { fromAmount })
        }
        return {
          status: 400,
          statusText: 'Bad Request',
          body: JSON.stringify({ error: 'Invalid fromAmount structure: currency and value are required' }),
          headers: [],
        }
      }

      // 验证 value 是有效数字
      if (isNaN(fromAmount.value) || !isFinite(fromAmount.value)) {
        if (config.enableDetailedLogging) {
          getLogger().warn('ConversionProxy: Invalid fromAmount.value', { value: fromAmount.value })
        }
        return {
          status: 400,
          statusText: 'Bad Request',
          body: JSON.stringify({ error: 'Invalid fromAmount.value: must be a valid number' }),
          headers: [],
        }
      }
    }

    // 校验为合法 Currency 枚举（与 convertDataApiService / GraphQL convert 一致）
    const fromCurrencyStr = String(fromAmount!.currency).toUpperCase()
    const toCurrencyStr = String(toCurrency).toUpperCase()
    const validCurrencies = new Set(Object.values(Currency) as string[])
    if (!validCurrencies.has(fromCurrencyStr) || !validCurrencies.has(toCurrencyStr)) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ConversionProxy: Invalid currency', { fromCurrencyStr, toCurrencyStr })
      }
      return {
        status: 400,
        statusText: 'Bad Request',
        body: JSON.stringify({ error: 'Invalid currency: fromAmount.currency and toCurrency must be valid Currency enum values' }),
        headers: [],
      }
    }

    const fromCurrency = fromCurrencyStr as Currency
    const toCurrencyEnum = toCurrencyStr as Currency

    // 统一从 convertDataApiService（行情层）获取；其内部使用 currencyService 的 getBundle / getPriceInUsd / getFiatUsdPerUnit
    const { convertUsingDerivedETHAndBundle } = await import('../graphql/services/convertDataApiService.js')

    if (config.enableDetailedLogging) {
      getLogger().debug('ConversionProxy: Calling convertUsingDerivedETHAndBundle', {
        fromAmount: { currency: fromCurrency, value: fromAmount!.value },
        toCurrency: toCurrencyEnum,
      })
    }

    const result = await convertUsingDerivedETHAndBundle({
      fromAmount: { currency: fromCurrency, value: fromAmount!.value },
      toCurrency: toCurrencyEnum,
    })

    if (config.enableDetailedLogging) {
      getLogger().debug('ConversionProxy: convertUsingDerivedETHAndBundle result', {
        result,
        hasResult: !!result,
        fromAmount,
        toCurrency: toCurrencyEnum,
      })
    }

    if (!result) {
      if (config.enableDetailedLogging) {
        getLogger().warn('ConversionProxy: Currency conversion returned null', {
          fromAmount,
          toCurrency,
        })
      }
      return {
        status: 404,
        statusText: 'Not Found',
        body: JSON.stringify({ error: 'Currency conversion failed or exchange rate not available' }),
        headers: [],
      }
    }

    const responseBody = JSON.stringify({
      success: true,
      data: {
        value: result.value,
        currency: result.currency,
      },
    })

    // ✅ 根据 config.enableCors 添加 CORS 头（如果需要）
    // Add CORS headers based on config.enableCors if needed
    const headers: ConversionProxyHeader[] = [
      { key: 'content-type', value: 'application/json' },
    ]

    if (config.enableCors) {
      headers.push(
        { key: 'Access-Control-Allow-Origin', value: '*' },
        { key: 'Access-Control-Allow-Methods', value: 'POST, GET, OPTIONS' },
        { key: 'Access-Control-Allow-Headers', value: 'Content-Type' },
      )
    }

    if (config.enableDetailedLogging) {
      getLogger().debug('ConversionProxy: Currency conversion successful', {
        fromAmount,
        toCurrency,
        result,
        responseBodySize: Buffer.byteLength(responseBody, 'utf8'),
      })
    }

    return {
      status: 200,
      statusText: 'OK',
      body: responseBody,
      headers,
    }
  } catch (error) {
    getLogger().error('ConversionProxy: Currency conversion error:', error)

    // ✅ 根据 config.enableDetailedLogging 记录详细错误信息
    // Log detailed error information based on config.enableDetailedLogging
    if (config.enableDetailedLogging) {
      getLogger().error('ConversionProxy: Currency conversion error details', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        request,
      })
    }

    return {
      status: 500,
      statusText: 'Internal Server Error',
      body: JSON.stringify({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      }),
      headers: [],
    }
  }
}

/**
 * Get conversion proxy response
 *
 * @param request ProxyRequest (partial message)
 * @param config Optional configuration override
 * @returns ProxyResponse
 */
export async function getConversionProxy(
  request: Partial<ProxyRequest>,
  config?: Partial<ConversionProxyConfig>
): Promise<ConversionProxyResponsePlain> {
  try {
    // Load configuration
    const fullConfig = config ? { ...loadConversionProxyConfig(), ...config } : loadConversionProxyConfig()

    const requestAny = request as Record<string, unknown>
    const requestType = requestAny.requestType as string | undefined

    // Check if this is a currency conversion request (internal service call)
    // requestType can be 'currency_conversion', 'convert', or similar
    if (requestType && (requestType === 'currency_conversion' || requestType === 'convert' || requestType.toLowerCase().includes('currency'))) {
      if (fullConfig.enableDetailedLogging) {
        getLogger().debug('ConversionProxy: Handling currency conversion request', { requestType })
      }
      return await handleCurrencyConversion(request, fullConfig)
    }

    // Otherwise, treat as proxy request to external URL
    // Validate request
    if (fullConfig.enableValidation) {
      const validation = validateRequest(request, fullConfig)
      if (!validation.isValid) {
        if (fullConfig.enableDetailedLogging) {
          getLogger().warn('ConversionProxy: Request validation failed', {
            error: validation.error,
            requestType,
            targetUrl: requestAny.to,
          })
        }

        return {
          status: 400,
          statusText: 'Bad Request',
          body: JSON.stringify({ error: validation.error }),
          headers: [],
        }
      }
    }

    // Proxy request
    const response = await proxyRequest(request, fullConfig)

    if (fullConfig.enableDetailedLogging) {
      getLogger().info('ConversionProxy: Request completed', {
        requestType,
        targetUrl: requestAny.to,
        method: requestAny.method,
        status: response.status,
        statusText: response.statusText,
      })
    }

    return response
  } catch (error) {
    getLogger().error('Error in getConversionProxy:', error)

    return {
      status: 500,
      statusText: 'Internal Server Error',
      body: JSON.stringify({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      }),
      headers: [],
    }
  }
}

/**
 * Convert currency amount to another currency (for GraphQL resolver)
 * This is a convenience function that wraps getConversionProxy for use in GraphQL resolvers
 *
 * @param fromAmount - Source amount with currency and value
 * @param toCurrency - Target currency
 * @returns Converted amount with currency and value, or null if conversion failed
 */
export async function convertCurrencyForGraphQL(
  fromAmount: { currency: string; value: number },
  toCurrency: string
): Promise<{ value: number; currency: string } | null> {
  try {
    getLogger().debug('ConversionProxy: convertCurrencyForGraphQL called', {
      fromAmount,
      toCurrency,
    })

    // Create ProxyRequest for currency conversion（Wire JSON 与 proto 一致；类型为生成的 Message Header）
    const proxyRequest = {
      requestType: 'currency_conversion',
      method: 'POST',
      body: JSON.stringify({
        fromAmount,
        toCurrency,
      }),
      headers: [{ key: 'content-type', value: 'application/json' }],
    } as Partial<ProxyRequest>

    getLogger().debug('ConversionProxy: Calling getConversionProxy', {
      requestType: proxyRequest.requestType,
      body: proxyRequest.body,
    })

    // Call conversion proxy service
    const response = await getConversionProxy(proxyRequest)

    getLogger().debug('ConversionProxy: Response received', {
      status: response.status,
      statusText: response.statusText,
      hasBody: !!response.body,
      bodyLength: response.body?.length,
    })

    // Parse response
    if (response.status === 200 && response.body) {
      const responseData = parseSafe(response.body)
      if (responseData !== null && typeof responseData === 'object' && !Array.isArray(responseData)) {
        getLogger().debug('ConversionProxy: Parsed response data', { responseData })
        const data = responseData as { success?: boolean; data?: { value: number; currency: string } }
        if (data.success && data.data) {
          getLogger().debug('ConversionProxy: Currency conversion successful', {
            fromAmount,
            toCurrency,
            result: data.data,
          })
          return {
            value: data.data.value,
            currency: data.data.currency,
          }
        } else {
          getLogger().warn('ConversionProxy: Response indicates failure', {
            status: response.status,
            responseData: data,
          })
        }
      } else {
        getLogger().error('ConversionProxy: Failed to parse response body', {
          body: response.body,
          status: response.status,
        })
      }
    } else {
      getLogger().warn('ConversionProxy: Invalid response status or missing body', {
        status: response.status,
        statusText: response.statusText,
        hasBody: !!response.body,
        body: response.body,
      })
    }

    return null
  } catch (error) {
    getLogger().error('ConversionProxy: Error in convertCurrencyForGraphQL', { error })
    return null
  }
}


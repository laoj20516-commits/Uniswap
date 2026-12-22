/**
 * TRM API Client
 *
 * Client for external TRM API integration (e.g., TRM Labs API)
 */

import { getLogger } from '../../../utils/logger.js'
import { parseSafe } from '../../../types/scalars.js'
import type { ExternalTrmApiConfig } from '../config/trmConfig.js'

/**
 * TRM API Response
 */
export interface TrmApiResponse {
  /** Whether the address should be blocked */
  block: boolean
  /** Risk score (0-100, higher = more risky) */
  riskScore?: number
  /** Risk categories */
  riskCategories?: string[]
  /** Additional metadata */
  metadata?: Record<string, unknown>
  /** Error message if screening failed */
  error?: string
}

/**
 * TRM API Request
 */
export interface TrmApiRequest {
  /** Address to screen */
  address: string
  /** Optional chain identifier */
  chain?: string
}

/**
 * Screen address using external TRM API
 *
 * @param request - TRM API request
 * @param config - External TRM API configuration
 * @returns TRM API response
 */
export async function screenAddressWithExternalApi(
  request: TrmApiRequest,
  config: ExternalTrmApiConfig
): Promise<TrmApiResponse | null> {
  if (!config.enabled || !config.url || !config.apiKey) {
    getLogger().debug('TRM External API: Disabled or not configured', {
      enabled: config.enabled,
      hasUrl: !!config.url,
      hasApiKey: !!config.apiKey,
    })
    return null
  }

  const { address, chain } = request
  const maxRetries = config.maxRetries || 3
  const retryDelay = config.retryDelay || 1000
  const timeout = config.timeout || 5000

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), timeout)

      // TRM Labs API may use different request formats
      // Try multiple endpoint patterns and request formats
      let requestBody: Record<string, unknown> = {}
      let requestUrl = config.url
      let requestMethod = 'POST'
      const requestHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
      }

      // Add authentication headers (try multiple formats)
      if (config.apiKey) {
        // Try Bearer token first
        requestHeaders['Authorization'] = `Bearer ${config.apiKey}`
        // Also try X-API-Key header (some APIs use this)
        requestHeaders['X-API-Key'] = config.apiKey
      }

      // Determine request format based on URL pattern
      if (config.url.includes('/addresses/') && !config.url.endsWith('/screen')) {
        // RESTful style: PUT/PATCH /v1/addresses/{address}
        const normalizedAddress = address.toLowerCase()
        requestUrl = config.url.replace('{address}', normalizedAddress) || `${config.url}/${normalizedAddress}`
        requestMethod = 'GET' // Some APIs use GET for address lookup
        // No body needed for GET requests
      } else if (config.url.includes('/addresses/screen')) {
        // POST /v1/addresses/screen with body
        requestBody = {
          address: address.toLowerCase(),
        }
        if (chain) {
          requestBody.chain = chain
        }
        requestMethod = 'POST'
      } else {
        // Default: POST with address in body
        requestBody = {
          address: address.toLowerCase(),
        }
        if (chain) {
          requestBody.chain = chain
        }
        requestMethod = 'POST'
      }

      const fetchOptions: RequestInit = {
        method: requestMethod,
        headers: requestHeaders,
        signal: controller.signal,
      }

      // Only add body for POST/PUT requests
      if (requestMethod === 'POST' || requestMethod === 'PUT') {
        fetchOptions.body = JSON.stringify(requestBody)
      }

      const response = await fetch(requestUrl, fetchOptions)

      clearTimeout(timeoutId)

      if (!response.ok) {
        const errorText = await response.text()
        const errorData: unknown = parseSafe(errorText)

        getLogger().warn('TRM External API: Request failed', {
          status: response.status,
          statusText: response.statusText,
          error: errorText,
          errorData,
          attempt,
          address,
          url: requestUrl,
          method: requestMethod,
        })

        // If it's a 404, the endpoint doesn't exist - don't retry
        if (response.status === 404) {
          getLogger().error('TRM External API: Endpoint not found (404). Please check API URL configuration.', {
            url: requestUrl,
            address,
            suggestion: 'Update TRM_EXTERNAL_API_URL environment variable with correct endpoint',
          })
          return {
            block: false,
            error: `Endpoint not found (404): ${requestUrl}. Please verify TRM_EXTERNAL_API_URL configuration.`,
          }
        }

        // If it's a client error (4xx), don't retry
        if (response.status >= 400 && response.status < 500) {
          return {
            block: false,
            error: `Client error: ${response.status} ${response.statusText}`,
          }
        }

        // For server errors (5xx), retry
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelay * attempt))
          continue
        }

        return {
          block: false,
          error: `Server error: ${response.status} ${response.statusText}`,
        }
      }

      const data = await response.json()

      // Parse response based on common TRM API formats
      // TRM Labs API may return different response structures:
      // - { block: boolean, riskScore: number, ... }
      // - { isBlocked: boolean, risk: { score: number, ... }, ... }
      // - { address: { risk: { level: string, ... } }, ... }
      let block = false
      let riskScore: number | undefined
      let riskCategories: string[] = []

      // Try different response formats
      if (typeof data.block === 'boolean') {
        block = data.block
      } else if (typeof data.isBlocked === 'boolean') {
        block = data.isBlocked
      } else if (typeof data.shouldBlock === 'boolean') {
        block = data.shouldBlock
      } else if (data.address?.risk?.level === 'high' || data.risk?.level === 'high') {
        block = true
      } else if (data.address?.risk?.level === 'medium' || data.risk?.level === 'medium') {
        // Medium risk might not block, but log it
        block = false
      }

      // Extract risk score
      if (typeof data.riskScore === 'number') {
        riskScore = data.riskScore
      } else if (typeof data.risk_score === 'number') {
        riskScore = data.risk_score
      } else if (typeof data.score === 'number') {
        riskScore = data.score
      } else if (typeof data.risk?.score === 'number') {
        riskScore = data.risk.score
      } else if (typeof data.address?.risk?.score === 'number') {
        riskScore = data.address.risk.score
      }

      // Extract risk categories
      if (Array.isArray(data.riskCategories)) {
        riskCategories = data.riskCategories
      } else if (Array.isArray(data.risk_categories)) {
        riskCategories = data.risk_categories
      } else if (Array.isArray(data.categories)) {
        riskCategories = data.categories
      } else if (Array.isArray(data.risk?.categories)) {
        riskCategories = data.risk.categories
      } else if (Array.isArray(data.address?.risk?.categories)) {
        riskCategories = data.address.risk.categories
      }

      const result: TrmApiResponse = {
        block,
        riskScore,
        riskCategories,
        metadata: data.metadata || data,
      }

      getLogger().debug('TRM External API: Screening completed', {
        address,
        block: result.block,
        riskScore: result.riskScore,
        attempt,
      })

      return result
    } catch (error) {
      const isAborted = error instanceof Error && error.name === 'AbortError'
      const isNetworkError = error instanceof TypeError || isAborted

      getLogger().warn('TRM External API: Request error', {
        error: error instanceof Error ? error.message : String(error),
        attempt,
        address,
        isAborted,
        isNetworkError,
      })

      // Retry on network errors
      if (isNetworkError && attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelay * attempt))
        continue
      }

      // Don't retry on other errors
      return {
        block: false,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }

  return {
    block: false,
    error: 'Max retries exceeded',
  }
}

/**
 * Batch screen addresses using external TRM API
 *
 * @param requests - Array of TRM API requests
 * @param config - External TRM API configuration
 * @returns Array of TRM API responses
 */
export async function screenAddressesWithExternalApi(
  requests: TrmApiRequest[],
  config: ExternalTrmApiConfig
): Promise<(TrmApiResponse | null)[]> {
  // Some APIs support batch requests, but for now we'll do sequential requests
  // to avoid rate limiting issues
  const results: (TrmApiResponse | null)[] = []

  for (const request of requests) {
    const result = await screenAddressWithExternalApi(request, config)
    results.push(result)

    // Add small delay between requests to avoid rate limiting
    if (requests.length > 1) {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  return results
}


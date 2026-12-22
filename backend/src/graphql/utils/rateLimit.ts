/**
 * GraphQL Query Rate Limiter
 *
 * Provides rate limiting for GraphQL queries to prevent abuse and ensure fair resource usage.
 * Implements token bucket algorithm for smooth rate limiting.
 */

import { getLogger } from '../../utils/logger.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

export interface RateLimitConfig {
  maxRequests: number // Maximum requests per window
  windowMs: number // Time window in milliseconds
  burst: number // Allow burst requests beyond maxRequests
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  resetTime: number
  retryAfter?: number // Seconds until next request is allowed
}

// Default rate limit configurations for different query types
export const RATE_LIMIT_CONFIGS: Record<string, RateLimitConfig> = {
  // Expensive queries - stricter limits
  transactions: {
    maxRequests: 30,
    windowMs: 60 * 1000, // 1 minute
    burst: 5,
  },
  poolData: {
    maxRequests: 50,
    windowMs: 60 * 1000, // 1 minute
    burst: 10,
  },
  tokenData: {
    maxRequests: 100,
    windowMs: 60 * 1000, // 1 minute
    burst: 20,
  },
  // Default for unknown query types
  default: {
    maxRequests: 100,
    windowMs: 60 * 1000, // 1 minute
    burst: 20,
  },
}

// Rate limit storage: Map<identifier, {count, resetTime, burstTokens}>
// Identifier can be IP address, user ID, or query type
const rateLimitStore = new Map<
  string,
  { count: number; resetTime: number; burstTokens: number }
>()

// Cleanup old entries periodically (every 5 minutes); skip in test to avoid Jest worker not exiting
if (process.env.NODE_ENV !== 'test') {
  setInterval(() => {
    const now = getCurrentTimestamp()
    for (const [key, value] of rateLimitStore.entries()) {
      if (value.resetTime < now) {
        rateLimitStore.delete(key)
      }
    }
  }, 5 * 60 * 1000)
}

/**
 * Check if a request should be rate limited
 * @param identifier - Unique identifier (IP, userId, queryType, etc.)
 * @param queryType - Type of query for applying specific limits
 * @returns Rate limit result
 */
export function checkRateLimit(
  identifier: string,
  queryType: string = 'default'
): RateLimitResult {
  const config = RATE_LIMIT_CONFIGS[queryType] || RATE_LIMIT_CONFIGS.default
  const now = getCurrentTimestamp()

  // Get or create rate limit entry
  let entry = rateLimitStore.get(identifier)

  if (!entry || entry.resetTime < now) {
    // New window or expired, reset
    entry = {
      count: 0,
      resetTime: now + config.windowMs,
      burstTokens: config.burst,
    }
    rateLimitStore.set(identifier, entry)
  }

  // Check burst tokens first
  if (entry.burstTokens > 0) {
    entry.burstTokens--
    entry.count++
    rateLimitStore.set(identifier, entry)

    getLogger().debug(`Rate limit check: ${identifier} (${queryType}) - BURST ALLOWED`, {
      remaining: entry.burstTokens + config.maxRequests - entry.count,
      resetTime: entry.resetTime,
    })

    return {
      allowed: true,
      remaining: entry.burstTokens + config.maxRequests - entry.count,
      resetTime: entry.resetTime,
    }
  }

  // Check regular limit
  if (entry.count < config.maxRequests) {
    entry.count++
    rateLimitStore.set(identifier, entry)

    getLogger().debug(`Rate limit check: ${identifier} (${queryType}) - ALLOWED`, {
      remaining: config.maxRequests - entry.count,
      resetTime: entry.resetTime,
    })

    return {
      allowed: true,
      remaining: config.maxRequests - entry.count,
      resetTime: entry.resetTime,
    }
  }

  // Rate limit exceeded
  const retryAfter = Math.ceil((entry.resetTime - now) / 1000)

  getLogger().warn(`Rate limit exceeded: ${identifier} (${queryType})`, {
    count: entry.count,
    maxRequests: config.maxRequests,
    resetTime: entry.resetTime,
    retryAfter,
  })

  return {
    allowed: false,
    remaining: 0,
    resetTime: entry.resetTime,
    retryAfter,
  }
}

/**
 * Get rate limit stats for an identifier
 */
export function getRateLimitStats(identifier: string): {
  count: number
  remaining: number
  resetTime: number
} | null {
  const entry = rateLimitStore.get(identifier)
  if (!entry || entry.resetTime < getCurrentTimestamp()) {
    return null
  }

  const config = RATE_LIMIT_CONFIGS.default
  return {
    count: entry.count,
    remaining: Math.max(0, config.maxRequests - entry.count + entry.burstTokens),
    resetTime: entry.resetTime,
  }
}

/**
 * Reset rate limit for an identifier (useful for testing)
 */
export function resetRateLimit(identifier: string): void {
  rateLimitStore.delete(identifier)
  getLogger().debug(`Rate limit reset: ${identifier}`)
}

/**
 * Clear all rate limit entries
 */
export function clearRateLimits(): void {
  const size = rateLimitStore.size
  rateLimitStore.clear()
  getLogger().info(`Rate limits cleared: removed ${size} entries`)
}


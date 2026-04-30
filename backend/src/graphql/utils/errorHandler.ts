/**
 * Enhanced Error Handling Utilities
 *
 * Provides detailed error information, graceful degradation, and structured error responses.
 */

import { getLogger } from '../../utils/logger.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { AddressValidator } from './validation.js'

export enum ErrorSeverity {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum ErrorCategory {
  VALIDATION = 'validation',
  NETWORK = 'network',
  SUBGRAPH = 'subgraph',
  DATA = 'data',
  RATE_LIMIT = 'rate_limit',
  CACHE = 'cache',
  UNKNOWN = 'unknown',
}

export interface ErrorContext {
  operation: string
  chain?: string
  queryType?: string
  timestamp?: number
  requestId?: string
  [key: string]: any
}

export interface StructuredError {
  message: string
  code: string
  category: ErrorCategory
  severity: ErrorSeverity
  context: ErrorContext
  retryable: boolean
  retryAfter?: number
  fallbackData?: any
  originalError?: Error
}

/**
 * Create a structured error from various error types
 */
export function createStructuredError(
  error: unknown,
  context: Partial<ErrorContext> & { operation: string }
): StructuredError {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorStack = error instanceof Error ? error.stack : undefined

  // Ensure required context fields
  const fullContext: ErrorContext = {
    timestamp: context.timestamp || getCurrentTimestamp(),
    ...context,
    operation: context.operation, // Ensure operation is set
  }

  // Handle ValidationError
  if (error instanceof AddressValidator.ValidationError) {
    return {
      message: errorMessage,
      code: 'VALIDATION_ERROR',
      category: ErrorCategory.VALIDATION,
      severity: ErrorSeverity.LOW,
      context: fullContext,
      retryable: false,
      originalError: error instanceof Error ? error : undefined,
    }
  }

  // Handle network/subgraph errors
  if (errorMessage.includes('Network') || errorMessage.includes('fetch')) {
    return {
      message: `Network error: ${errorMessage}`,
      code: 'NETWORK_ERROR',
      category: ErrorCategory.NETWORK,
      severity: ErrorSeverity.MEDIUM,
      context: fullContext,
      retryable: true,
      retryAfter: 5, // Retry after 5 seconds
      originalError: error instanceof Error ? error : undefined,
    }
  }

  // Handle subgraph errors
  if (errorMessage.includes('subgraph') || errorMessage.includes('graphql')) {
    return {
      message: `Subgraph error: ${errorMessage}`,
      code: 'SUBGRAPH_ERROR',
      category: ErrorCategory.SUBGRAPH,
      severity: ErrorSeverity.HIGH,
      context: fullContext,
      retryable: true,
      retryAfter: 10,
      originalError: error instanceof Error ? error : undefined,
    }
  }

  // Handle rate limit errors
  if (errorMessage.includes('rate limit') || errorMessage.includes('too many requests')) {
    return {
      message: errorMessage,
      code: 'RATE_LIMIT_ERROR',
      category: ErrorCategory.RATE_LIMIT,
      severity: ErrorSeverity.MEDIUM,
      context: fullContext,
      retryable: true,
      retryAfter: 60, // Retry after 1 minute
      originalError: error instanceof Error ? error : undefined,
    }
  }

  // Default/Unknown error
  return {
    message: errorMessage,
    code: 'UNKNOWN_ERROR',
    category: ErrorCategory.UNKNOWN,
    severity: ErrorSeverity.MEDIUM,
    context: {
      ...fullContext,
      errorStack,
    },
    retryable: false,
    originalError: error instanceof Error ? error : undefined,
  }
}

/**
 * Log error with full context and return appropriate fallback
 */
export function handleErrorWithFallback<T>(
  error: unknown,
  context: Partial<ErrorContext> & { operation: string },
  fallbackValue: T,
  options?: {
    logLevel?: 'debug' | 'warn' | 'error'
    includeStack?: boolean
  }
): T {
  const structuredError = createStructuredError(error, context)
  const { logLevel: _logLevel = 'error', includeStack = true } = options || {}

  // Log based on severity
  const logData: any = {
    ...structuredError.context,
    error: structuredError.message,
    code: structuredError.code,
    category: structuredError.category,
    severity: structuredError.severity,
    retryable: structuredError.retryable,
    retryAfter: structuredError.retryAfter,
  }

  if (includeStack && structuredError.originalError?.stack) {
    logData.stack = structuredError.originalError.stack
  }

  switch (structuredError.severity) {
    case ErrorSeverity.CRITICAL:
      getLogger().error(`CRITICAL: ${structuredError.message}`, logData)
      break
    case ErrorSeverity.HIGH:
      getLogger().error(`HIGH: ${structuredError.message}`, logData)
      break
    case ErrorSeverity.MEDIUM:
      getLogger().warn(`MEDIUM: ${structuredError.message}`, logData)
      break
    case ErrorSeverity.LOW:
      getLogger().debug(`LOW: ${structuredError.message}`, logData)
      break
  }

  // Return fallback value
  return fallbackValue
}

/**
 * Graceful degradation: Try primary source, fallback to secondary/cached data
 */
export async function withGracefulDegradation<T>(
  primary: () => Promise<T>,
  fallback: () => Promise<T>,
  context: Partial<ErrorContext> & { operation: string }
): Promise<T> {
  try {
    return await primary()
  } catch (error) {
    getLogger().warn('Primary data source failed, attempting fallback', {
      ...context,
      error: error instanceof Error ? error.message : String(error),
    })

    try {
      const fallbackData = await fallback()
      getLogger().info('Fallback data source succeeded', {
        ...context,
        fallbackDataSize: Array.isArray(fallbackData) ? fallbackData.length : 1,
      })
      return fallbackData
    } catch (fallbackError) {
      getLogger().error('Both primary and fallback data sources failed', {
        ...context,
        primaryError: error instanceof Error ? error.message : String(error),
        fallbackError:
          fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
      })
      throw error // Throw original error
    }
  }
}

/**
 * Retry with exponential backoff
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: {
    maxRetries?: number
    initialDelay?: number
    maxDelay?: number
    context?: Partial<ErrorContext> & { operation: string }
  } = {}
): Promise<T> {
  const {
    maxRetries = 3,
    initialDelay = 1000,
    maxDelay = 10000,
    context = { operation: 'unknown' },
  } = options

  let lastError: unknown

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error

      if (attempt === maxRetries) {
        // Check if it's a network/subgraph error (expected in fallback scenarios)
        const errorMessage = error instanceof Error ? error.message : String(error)
        const isNetworkError =
          errorMessage.includes('fetch failed') ||
          errorMessage.includes('ECONNREFUSED') ||
          errorMessage.includes('timeout') ||
          errorMessage.includes('NetworkError') ||
          errorMessage.includes('Failed to fetch') ||
          errorMessage.includes('subgraph') ||
          errorMessage.includes('graphql')

        // Log network errors at debug level, others at error level
        if (isNetworkError) {
          getLogger().debug(`Max retries exceeded (network error): ${context.operation}`, {
            ...context,
            attempts: attempt + 1,
            error: errorMessage,
          })
        } else {
          getLogger().error(`Max retries exceeded: ${context.operation}`, {
            ...context,
            attempts: attempt + 1,
            error: errorMessage,
          })
        }
        break
      }

      const delay = Math.min(initialDelay * Math.pow(2, attempt), maxDelay)
      getLogger().debug(`Retry attempt ${attempt + 1}/${maxRetries} after ${delay}ms`, {
        ...context,
        error: error instanceof Error ? error.message : String(error),
      })

      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }

  throw lastError
}


/**
 * Retry utility with exponential backoff
 *
 * Provides retry logic for external API calls and network operations
 * with configurable retry attempts, delays, and error filtering.
 */

import { getLogger } from '../../utils/logger.js'

export interface RetryOptions {
  maxAttempts?: number
  initialDelay?: number
  maxDelay?: number
  backoffMultiplier?: number
  retryableErrors?: (error: unknown) => boolean
  onRetry?: (attempt: number, error: unknown) => void
}

const DEFAULT_OPTIONS: Required<Omit<RetryOptions, 'retryableErrors' | 'onRetry'>> = {
  maxAttempts: 3,
  initialDelay: 100, // 100ms
  maxDelay: 5000, // 5 seconds
  backoffMultiplier: 2,
}

/**
 * Check if an error is retryable (network errors, timeouts, 5xx errors)
 */
function isRetryableError(error: unknown): boolean {
  if (error && typeof error === 'object') {
    // Axios errors
    if ('isAxiosError' in error && error.isAxiosError) {
      const axiosError = error as { code?: string; response?: { status?: number } }
      // Network errors or timeouts
      if (
        axiosError.code === 'ECONNABORTED' ||
        axiosError.code === 'ETIMEDOUT' ||
        axiosError.code === 'ENOTFOUND'
      ) {
        return true
      }
      // 5xx server errors (retryable)
      if (axiosError.response?.status && axiosError.response.status >= 500) {
        return true
      }
      // 429 Too Many Requests (rate limit)
      if (axiosError.response?.status === 429) {
        return true
      }
    }

    // Generic Error with retryable message patterns
    if (error instanceof Error) {
      const message = error.message.toLowerCase()
      if (
        message.includes('timeout') ||
        message.includes('network') ||
        message.includes('econnreset') ||
        message.includes('econnrefused')
      ) {
        return true
      }
    }
  }

  return false
}

export type RetryClassification = 'retryable' | 'non_retryable'

/** Classify axios/network errors for retry policy (GraphQL upstream, etc.). */
export function classifyRetryability(error: unknown): RetryClassification {
  if (
    error &&
    typeof error === 'object' &&
    'isAxiosError' in error &&
    (error as { isAxiosError: boolean }).isAxiosError
  ) {
    const axiosError = error as { code?: string; response?: { status?: number }; message?: string }
    if (
      axiosError.code === 'ECONNABORTED' ||
      axiosError.code === 'ETIMEDOUT' ||
      axiosError.code === 'ENOTFOUND'
    ) {
      return 'retryable'
    }
    const status = axiosError.response?.status
    if (status === 429 || (status != null && status >= 500)) {
      return 'retryable'
    }
    if (status != null && status >= 400 && status < 500) {
      return 'non_retryable'
    }
    const message = (axiosError.message ?? '').toLowerCase()
    if (message.includes('certificate') || message.includes('self signed')) {
      return 'non_retryable'
    }
  }
  return isRetryableError(error) ? 'retryable' : 'non_retryable'
}

/**
 * Calculate delay with exponential backoff and jitter
 */
function calculateDelay(
  attempt: number,
  options: Required<Omit<RetryOptions, 'retryableErrors' | 'onRetry'>>,
): number {
  const exponentialDelay = options.initialDelay * Math.pow(options.backoffMultiplier, attempt - 1)
  const delay = Math.min(exponentialDelay, options.maxDelay)

  // Add jitter (±20%) to prevent thundering herd
  const jitter = delay * 0.2 * (Math.random() * 2 - 1)
  return Math.max(0, delay + jitter)
}

/**
 * Sleep for specified milliseconds
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Retry a function with exponential backoff
 *
 * @param fn - Function to retry (should return a Promise)
 * @param options - Retry configuration options
 * @returns Result of the function call
 * @throws Last error if all retries are exhausted
 *
 * @example
 * ```typescript
 * const result = await retryWithBackoff(
 *   () => axios.get('https://api.example.com/data'),
 *   { maxAttempts: 3, initialDelay: 100 }
 * )
 * ```
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const opts: Required<Omit<RetryOptions, 'retryableErrors' | 'onRetry'>> = {
    ...DEFAULT_OPTIONS,
    ...options,
  }

  const retryable = options.retryableErrors || isRetryableError
  const onRetry = options.onRetry

  let lastError: unknown

  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error

      // Check if error is retryable
      if (!retryable(error)) {
        // Only log non-retryable errors at debug level with more context
        // These are typically client errors (400, 404) that won't be fixed by retrying
        // We include more details to help diagnose issues without cluttering logs
        const errorDetails: Record<string, unknown> = {
          attempt,
          maxAttempts: opts.maxAttempts,
          error: error instanceof Error ? error.message : String(error),
          errorType: error instanceof Error ? error.constructor.name : typeof error,
        }

        // Include axios error details if available
        if (error && typeof error === 'object' && 'isAxiosError' in error && error.isAxiosError) {
          const axiosError = error as {
            response?: { status?: number; statusText?: string }
            code?: string
          }
          if (axiosError.response) {
            errorDetails.status = axiosError.response.status
            errorDetails.statusText = axiosError.response.statusText
          }
          if (axiosError.code) {
            errorDetails.code = axiosError.code
          }
        }

        // Only log if it's not a common client error (400, 404) to reduce noise
        const isCommonClientError =
          errorDetails.status === 400 || errorDetails.status === 404 || errorDetails.status === 403
        if (!isCommonClientError) {
          getLogger().debug(`Retry: Error is not retryable, aborting`, errorDetails)
        }
        throw error
      }

      // Don't retry on last attempt
      if (attempt >= opts.maxAttempts) {
        getLogger().debug(`Retry: Max attempts reached (${opts.maxAttempts}), aborting`, {
          attempt,
          error: error instanceof Error ? error.message : String(error),
        })
        break
      }

      // Calculate delay and wait before retry
      const delay = calculateDelay(attempt, opts)

      if (onRetry) {
        onRetry(attempt, error)
      }

      getLogger().debug(
        `Retry: Attempt ${attempt}/${opts.maxAttempts} failed, retrying in ${delay.toFixed(0)}ms`,
        {
          attempt,
          maxAttempts: opts.maxAttempts,
          delay: Math.round(delay),
          error: error instanceof Error ? error.message : String(error),
        },
      )

      await sleep(delay)
    }
  }

  // All retries exhausted, throw last error
  throw lastError
}

/**
 * Retry with custom retry condition
 *
 * @example
 * ```typescript
 * // Only retry on 429 errors
 * const result = await retryWithCondition(
 *   () => api.call(),
 *   (error) => axios.isAxiosError(error) && error.response?.status === 429,
 *   { maxAttempts: 5, initialDelay: 1000 }
 * )
 * ```
 */
export async function retryWithCondition<T>(
  fn: () => Promise<T>,
  condition: (error: unknown) => boolean,
  options: Omit<RetryOptions, 'retryableErrors'> = {},
): Promise<T> {
  return retryWithBackoff(fn, {
    ...options,
    retryableErrors: condition,
  })
}

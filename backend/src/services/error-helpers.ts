/**
 * Error Helpers
 *
 * Common error handling utilities for quote service
 * Provides unified error message extraction and error handling patterns
 */

/**
 * 安全地获取错误消息
 * 统一错误处理，避免重复代码
 *
 * @param error - 错误对象（可能是 Error 实例或其他类型）
 * @returns 错误消息字符串
 *
 * @example
 * try {
 *   // some code
 * } catch (error) {
 *   const message = getErrorMessage(error)
 *   logger.error('service', 'function', 'Operation failed', { error: message })
 * }
 */
export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}


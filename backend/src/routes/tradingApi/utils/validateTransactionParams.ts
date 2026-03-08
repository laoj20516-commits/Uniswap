/**
 * 校验 Trading API 请求中的交易参数（滑点、截止时间）
 * 使用 server/constants/transactions 的界限常量（与前端约定一致：deadline 前端存分钟，请求体为 unix 秒）
 */

import {
  MAX_CUSTOM_SLIPPAGE_TOLERANCE,
  MAX_CUSTOM_DEADLINE_SECONDS,
} from '../../../constants/transactions.js'
import { getCurrentUnixTimestamp } from '../../../services/time-helpers/index.js'

export interface ValidationResult {
  valid: boolean
  error?: string
}

/**
 * 校验滑点容差（百分比，如 5 表示 5%）
 * 前端约定：0 < slippage <= MAX_CUSTOM_SLIPPAGE_TOLERANCE (100)
 */
export function validateSlippageTolerance(value: unknown): ValidationResult {
  const num = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(num)) {
    return { valid: false, error: 'slippageTolerance must be a number' }
  }
  if (num <= 0) {
    return { valid: false, error: `slippageTolerance must be positive, got ${num}` }
  }
  if (num > MAX_CUSTOM_SLIPPAGE_TOLERANCE) {
    return {
      valid: false,
      error: `slippageTolerance must not exceed ${MAX_CUSTOM_SLIPPAGE_TOLERANCE}%, got ${num}`,
    }
  }
  return { valid: true }
}

/**
 * 校验截止时间（请求体中为 unix 时间戳，秒；前端在边界由分钟换算后传入）
 * 须大于当前时间且不超过当前时间 + MAX_CUSTOM_DEADLINE_SECONDS（3 天）
 */
export function validateDeadline(deadlineUnixSec: unknown): ValidationResult {
  const num = typeof deadlineUnixSec === 'number' ? deadlineUnixSec : Number(deadlineUnixSec)
  if (Number.isNaN(num) || !Number.isFinite(num)) {
    return { valid: false, error: 'deadline must be a valid number (unix seconds)' }
  }
  const nowSec = getCurrentUnixTimestamp()
  if (num <= nowSec) {
    return { valid: false, error: 'deadline must be in the future' }
  }
  const maxDeadlineSec = nowSec + MAX_CUSTOM_DEADLINE_SECONDS
  if (num > maxDeadlineSec) {
    return {
      valid: false,
      error: `deadline must not exceed ${MAX_CUSTOM_DEADLINE_SECONDS / 86400} days from now`,
    }
  }
  return { valid: true }
}

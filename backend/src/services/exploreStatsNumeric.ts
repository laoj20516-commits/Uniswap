/**
 * Shared numeric parsing for Explore stats (pools + tokens).
 * Kept separate so validators and exploreStatsService stay aligned.
 */

import type { AmountValue } from './exploreStatsService.types.js'

/**
 * Extract numeric string from various AmountValue shapes.
 * Returns '' for missing/invalid (not '0') so callers can distinguish absent data.
 */
export function extractNumericValue(value: AmountValue): string {
  if (value === null || value === undefined) {
    return ''
  }

  if (typeof value === 'string') {
    const trimmed = value.trim()
    return trimmed === '' ? '' : trimmed
  }

  if (typeof value === 'number') {
    if (isNaN(value) || !isFinite(value)) {
      return ''
    }
    return value.toString()
  }

  if (typeof value === 'object' && 'value' in value) {
    const objValue = value.value
    if (objValue === null || objValue === undefined) {
      return ''
    }
    if (typeof objValue === 'string') {
      const trimmed = objValue.trim()
      return trimmed === '' ? '' : trimmed
    }
    if (typeof objValue === 'number') {
      if (isNaN(objValue) || !isFinite(objValue)) {
        return ''
      }
      return objValue.toString()
    }
  }

  return ''
}

export function toFiniteNumberOrDefault(value: string, defaultValue = 0): number {
  if (!value) {
    return defaultValue
  }
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : defaultValue
}

export function toFiniteNonNegativeOrDefault(value: string, defaultValue = 0): number {
  const parsed = toFiniteNumberOrDefault(value, defaultValue)
  return parsed >= 0 ? parsed : defaultValue
}

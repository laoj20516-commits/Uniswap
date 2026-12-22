import {
  validateFlashbotsMevRefunds,
  type FlashbotsMevRefundEntry,
} from 'uniswap/src/features/providers/FlashbotsRpcProvider'
import { getLogger } from 'utilities/src/logger/logger'
import { z } from 'zod'

const RefundEntrySchema = z.object({
  address: z.string(),
  percent: z.number(),
})

const RefundsArraySchema = z.array(RefundEntrySchema)

/**
 * Parse Statsig / dynamic-config values for Flashbots MEV `refund=` recipients.
 * Accepts a JSON string or a parsed array. Returns `undefined` when empty, invalid JSON, schema mismatch, or sum ≥ 100.
 */
export function parseFlashbotsMevRefundsFromStatsigValue(
  raw: unknown,
): FlashbotsMevRefundEntry[] | undefined {
  if (raw == null) {
    return undefined
  }

  let parsed: unknown
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) {
      return undefined
    }
    try {
      parsed = JSON.parse(trimmed)
    } catch (e) {
      getLogger().warn(
        'flashbotsProtectStatsig',
        'parseFlashbotsMevRefundsFromStatsigValue',
        'Invalid JSON',
        e,
      )
      return undefined
    }
  } else if (Array.isArray(raw)) {
    parsed = raw
  } else {
    return undefined
  }

  const data = RefundsArraySchema.safeParse(parsed)
  if (!data.success) {
    getLogger().warn(
      'flashbotsProtectStatsig',
      'parseFlashbotsMevRefundsFromStatsigValue',
      'Schema mismatch',
      data.error,
    )
    return undefined
  }

  try {
    validateFlashbotsMevRefunds(data.data)
  } catch (e) {
    getLogger().warn(
      'flashbotsProtectStatsig',
      'parseFlashbotsMevRefundsFromStatsigValue',
      'Validation failed',
      e,
    )
    return undefined
  }

  return data.data
}

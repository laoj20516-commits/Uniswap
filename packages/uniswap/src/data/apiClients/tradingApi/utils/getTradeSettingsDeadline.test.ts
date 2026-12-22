import {
  TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS,
  getTradeSettingsDeadline,
  omitTradeSettingsDeadlineForQueryKey,
} from 'uniswap/src/data/apiClients/tradingApi/utils/getTradeSettingsDeadline'
import { tradingApiParamsKeyOrSkip } from 'uniswap/src/data/apiClients/tradingApi/quoteRequestStableKey'

describe('getTradeSettingsDeadline', () => {
  it('should return undefined when customDeadline is unset', () => {
    expect(getTradeSettingsDeadline(undefined)).toBeUndefined()
  })

  it('should return unix seconds offset by customDeadline minutes from a wall-clock bucket', () => {
    const nowSec = Math.floor(Date.now() / 1000)
    const nowBucket =
      Math.floor(nowSec / TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS) * TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS
    expect(getTradeSettingsDeadline(1)).toBe(nowBucket + 60)
  })

  it('should keep the same absolute deadline within a bucket so gas polls share UR calldata', () => {
    jest.useFakeTimers()
    const bucketStartMs = TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS * 1000
    jest.setSystemTime(bucketStartMs)
    const first = getTradeSettingsDeadline(1)
    jest.setSystemTime(bucketStartMs + 15_000)
    const second = getTradeSettingsDeadline(1)
    expect(first).toBe(second)
    jest.setSystemTime(bucketStartMs + TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS * 1000)
    const nextBucket = getTradeSettingsDeadline(1)
    expect(nextBucket).toBe(first! + TRADE_SETTINGS_DEADLINE_BUCKET_SECONDS)
    jest.useRealTimers()
  })
})

describe('omitTradeSettingsDeadlineForQueryKey', () => {
  it('should omit absolute deadline so React Query keys stay stable across seconds', () => {
    const base = {
      quote: { requestId: 'q1' },
      simulateTransaction: true,
      refreshGasPrice: true,
      v4Enabled: true,
    }
    const keyA = tradingApiParamsKeyOrSkip(
      omitTradeSettingsDeadlineForQueryKey({ ...base, deadline: 1_700_000_000 }),
    )
    const keyB = tradingApiParamsKeyOrSkip(
      omitTradeSettingsDeadlineForQueryKey({ ...base, deadline: 1_700_000_001 }),
    )
    expect(keyA).toBe(keyB)
    expect(keyA).not.toContain('1700000000')
  })

  it('should return undefined when params are absent', () => {
    expect(omitTradeSettingsDeadlineForQueryKey(undefined)).toBeUndefined()
    expect(omitTradeSettingsDeadlineForQueryKey(null)).toBeUndefined()
  })
})

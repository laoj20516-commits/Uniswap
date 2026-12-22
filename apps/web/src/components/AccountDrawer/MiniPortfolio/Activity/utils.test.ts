import { TransactionStatus } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks' // Replace with the actual import if this is incorrect

import type { TimeBucketDef } from 'components/AccountDrawer/MiniPortfolio/Activity/activityTimeBuckets'
import { Activity } from 'components/AccountDrawer/MiniPortfolio/Activity/types'
import { createGroups } from 'components/AccountDrawer/MiniPortfolio/Activity/utils'
import { getYear } from 'date-fns'

describe('createGroups', () => {
  it('should return an empty array if activities is undefined', () => {
    expect(createGroups(undefined)).toEqual([])
  })

  it('should return an empty array if activities is empty', () => {
    expect(createGroups([])).toEqual([])
  })

  it('should hide spam if requested', () => {
    const mockActivities = [
      { timestamp: Date.now() / 1000 - 300, status: TransactionStatus.Confirmed, isSpam: true },
    ] as Activity[]

    expect(createGroups(mockActivities, false)).toContainEqual(
      expect.objectContaining({
        title: 'Today',
        transactions: expect.arrayContaining([
          expect.objectContaining({
            timestamp: expect.any(Number),
            status: TransactionStatus.Confirmed,
          }),
        ]),
      }),
    )
    expect(createGroups(mockActivities, true)).toEqual([])
  })

  it('should sort and group activities based on status and time', () => {
    const mockActivities = [
      { timestamp: 1700000000, status: TransactionStatus.Pending },
      { timestamp: 1650000000, status: TransactionStatus.Confirmed },
      { timestamp: Date.now() / 1000 - 300, status: TransactionStatus.Confirmed },
    ] as Activity[]

    const result = createGroups(mockActivities)

    expect(result).toContainEqual(
      expect.objectContaining({
        title: 'Pending',
        transactions: expect.arrayContaining([
          expect.objectContaining({ timestamp: 1700000000, status: TransactionStatus.Pending }),
        ]),
      }),
    )

    expect(result).toContainEqual(
      expect.objectContaining({
        title: 'Today',
        transactions: expect.arrayContaining([
          expect.objectContaining({
            timestamp: expect.any(Number),
            status: TransactionStatus.Confirmed,
          }),
        ]),
      }),
    )

    // Old activity falls into year bucket (2022)
    const year = getYear(1650000000 * 1000)
    expect(result).toContainEqual(
      expect.objectContaining({
        title: String(year),
        transactions: expect.arrayContaining([
          expect.objectContaining({ timestamp: 1650000000, status: TransactionStatus.Confirmed }),
        ]),
      }),
    )
  })

  it('should use custom bucket config when provided', () => {
    // `createGroups` uses its own `Date.now()`; freeze time so rolling-window buckets match `yesterdayMs`.
    const fixedNow = 1_704_000_000_000
    const dateNowSpy = jest.spyOn(Date, 'now').mockReturnValue(fixedNow)
    const yesterdayMs = fixedNow - 86400000
    const customBuckets: readonly TimeBucketDef[] = [
      {
        id: 'today',
        labelKey: 'common.today',
        test: (tsMs, nowMs) => tsMs >= nowMs - 86400000 && tsMs <= nowMs,
      },
      {
        id: 'older',
        labelKey: 'common.thisYear',
        test: () => true,
      },
    ]
    const mockActivities = [
      { timestamp: yesterdayMs / 1000, status: TransactionStatus.Confirmed },
    ] as Activity[]

    try {
      const result = createGroups(mockActivities, false, customBuckets)
      expect(result.some((g) => g.title === 'Today')).toBe(true)
      expect(result.some((g) => g.transactions.some((a) => a.timestamp === yesterdayMs / 1000))).toBe(true)
    } finally {
      dateNowSpy.mockRestore()
    }
  })
})

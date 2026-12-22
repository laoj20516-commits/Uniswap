import {
  PENDING_RECEIPT_IDLE_RECHECK_MS,
  shouldCheck,
} from 'state/activity/polling/transactions'

describe('transactions updater', () => {
  describe('shouldCheck', () => {
    it('returns true if no receipt and never checked', () => {
      expect(shouldCheck(10, { addedTime: 100 })).toEqual(true)
    })
    it('returns false if has receipt and never checked', () => {
      expect(shouldCheck(10, { addedTime: 100, receipt: {} })).toEqual(false)
    })
    it('returns true if has not been checked in 1 blocks', () => {
      expect(
        shouldCheck(10, { addedTime: new Date().getTime(), lastCheckedBlockNumber: 9 }),
      ).toEqual(true)
    })
    it('returns false if checked in last 3 blocks and greater than 20 minutes old', () => {
      expect(
        shouldCheck(10, {
          addedTime: new Date().getTime() - 21 * 60 * 1000,
          lastCheckedBlockNumber: 8,
        }),
      ).toEqual(false)
    })
    it('returns true if not checked in last 5 blocks and greater than 20 minutes old', () => {
      expect(
        shouldCheck(10, {
          addedTime: new Date().getTime() - 21 * 60 * 1000,
          lastCheckedBlockNumber: 5,
        }),
      ).toEqual(true)
    })
    it('returns false if checked in last 10 blocks and greater than 60 minutes old', () => {
      expect(
        shouldCheck(20, {
          addedTime: new Date().getTime() - 61 * 60 * 1000,
          lastCheckedBlockNumber: 11,
        }),
      ).toEqual(false)
    })
    it('returns true if checked in last 3 blocks and greater than 20 minutes old', () => {
      expect(
        shouldCheck(20, {
          addedTime: new Date().getTime() - 61 * 60 * 1000,
          lastCheckedBlockNumber: 10,
        }),
      ).toEqual(true)
    })

    it('returns false on same tip before idle recheck budget when lastCheckedAt is fresh', () => {
      const now = 1_000_000
      expect(
        shouldCheck(
          10,
          {
            addedTime: now - 5_000,
            lastCheckedBlockNumber: 10,
            lastCheckedAt: now - 200,
          },
          now,
        ),
      ).toEqual(false)
    })

    it('returns true on same tip after idle recheck budget via lastCheckedAt', () => {
      const now = 1_000_000
      expect(
        shouldCheck(
          10,
          {
            addedTime: now - 5_000,
            lastCheckedBlockNumber: 10,
            lastCheckedAt: now - PENDING_RECEIPT_IDLE_RECHECK_MS,
          },
          now,
        ),
      ).toEqual(true)
    })

    it('falls back to addedTime for idle recheck when lastCheckedAt is missing', () => {
      const now = 1_000_000
      expect(
        shouldCheck(
          10,
          {
            addedTime: now - PENDING_RECEIPT_IDLE_RECHECK_MS,
            lastCheckedBlockNumber: 10,
          },
          now,
        ),
      ).toEqual(true)
    })
  })
})

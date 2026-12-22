import { afterEach, describe, expect, it, jest } from '@jest/globals'
import {
  createTimeoutPromise,
  raceAgainstDeadline,
  withRpcOperationTimeout,
  withServiceDeadline,
} from './rpcOperationTimeout.js'

describe('rpcOperationTimeout', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('should not emit unhandledRejection when timeout fires before anyone awaits', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)
    try {
      const { promise, cleanup } = createTimeoutPromise(20, 'orphan timeout')
      await new Promise((r) => setTimeout(r, 50))
      cleanup()
      // Keep reference so GC does not drop the promise while timer fires.
      await promise.catch(() => undefined)
      expect(unhandled).toHaveLength(0)
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('should reject with timeout message when operation is slower than budget', async () => {
    await expect(
      withRpcOperationTimeout(
        new Promise((resolve) => setTimeout(() => resolve('late'), 100)),
        20,
        'slow op',
      ),
    ).rejects.toThrow('slow op timeout')
  })

  it('should reject when operation wins Promise.race after wall-clock budget (timer slip)', async () => {
    let now = 1_000
    jest.spyOn(performance, 'now').mockImplementation(() => now)

    const operation = Promise.resolve().then(() => {
      // Simulate event-loop delay: peer settles "first" but past the 20ms budget.
      now = 1_100
      return 'late'
    })

    await expect(raceAgainstDeadline(operation, 20, 'slow op timeout')).rejects.toThrow('slow op timeout')
  })

  it('should invoke onDeadline once when wall-clock budget is exceeded after late race win', async () => {
    let now = 1_000
    jest.spyOn(performance, 'now').mockImplementation(() => now)
    const onDeadline = jest.fn()

    const operation = Promise.resolve().then(() => {
      now = 1_100
      return 'late'
    })

    await expect(
      raceAgainstDeadline(operation, 20, 'alpha timeout', { onDeadline }),
    ).rejects.toThrow('alpha timeout')
    expect(onDeadline).toHaveBeenCalledTimes(1)
  })

  it('should invoke onDeadline when the timer wins the race', async () => {
    const onDeadline = jest.fn()
    await expect(
      raceAgainstDeadline(
        new Promise((resolve) => setTimeout(() => resolve('late'), 100)),
        20,
        'timer timeout',
        { onDeadline },
      ),
    ).rejects.toThrow('timer timeout')
    expect(onDeadline).toHaveBeenCalledTimes(1)
  })

  it('should not invoke onDeadline when operation finishes before budget', async () => {
    const onDeadline = jest.fn()
    await expect(
      raceAgainstDeadline(Promise.resolve('ok'), 200, 'unused timeout', { onDeadline }),
    ).resolves.toBe('ok')
    expect(onDeadline).not.toHaveBeenCalled()
  })

  it('should resolve when operation finishes before budget', async () => {
    await expect(
      withRpcOperationTimeout(Promise.resolve('ok'), 200, 'fast op'),
    ).resolves.toBe('ok')
  })

  it('should not emit unhandledRejection when timed-out operation rejects later', async () => {
    const unhandled: unknown[] = []
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)
    try {
      let rejectLate!: (err: Error) => void
      const late = new Promise<string>((_resolve, reject) => {
        rejectLate = reject
      })
      await expect(withRpcOperationTimeout(late, 20, 'orphan op')).rejects.toThrow('orphan op timeout')
      rejectLate(new Error('late eth_call failure'))
      await new Promise((r) => setTimeout(r, 30))
      expect(unhandled).toHaveLength(0)
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('should reject withServiceDeadline when work exceeds quote/approval handler budget', async () => {
    await expect(
      withServiceDeadline(
        () => new Promise((resolve) => setTimeout(() => resolve('late'), 80)),
        20,
        'quote',
      ),
    ).rejects.toThrow('quote request deadline exceeded')
  })

  it('should resolve withServiceDeadline when work finishes before budget', async () => {
    await expect(withServiceDeadline(async () => 'ok', 200, 'quote')).resolves.toBe('ok')
  })
})

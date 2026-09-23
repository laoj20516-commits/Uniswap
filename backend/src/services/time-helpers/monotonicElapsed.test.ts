/**
 * Duration helpers must ignore NTP / TIME_OFFSET jumps on getCurrentTimestamp().
 *
 * 运行：yarn test --testPathPattern=monotonicElapsed
 */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toBeGreaterThanOrEqual: (expected: number) => void
  toBeLessThan: (expected: number) => void
}

import { elapsedMonotonicMs, getMonotonicMs, getTimestampManager } from './index.js'

describe('elapsedMonotonicMs', () => {
  it('should measure wall-ish elapsed without following TimestampManager offsets', async () => {
    const manager = getTimestampManager()
    const prev = manager.getTimeOffset()
    try {
      const start = getMonotonicMs()
      manager.setTimeOffset(prev + 100_000)
      await new Promise((r) => setTimeout(r, 20))
      const elapsed = elapsedMonotonicMs(start)
      // Real wait ~20ms; must not pick up the +100s wall-clock offset.
      expect(elapsed).toBeGreaterThanOrEqual(15)
      expect(elapsed).toBeLessThan(5_000)
    } finally {
      manager.setTimeOffset(prev)
    }
  })
})

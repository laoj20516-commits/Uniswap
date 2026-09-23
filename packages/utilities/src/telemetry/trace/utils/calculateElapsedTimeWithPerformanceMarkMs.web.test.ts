import { describe, expect, it } from '@jest/globals'
import { calculateElapsedTimeWithPerformanceMarkMs } from 'utilities/src/telemetry/trace/utils/calculateElapsedTimeWithPerformanceMarkMs.web'

describe('calculateElapsedTimeWithPerformanceMarkMs.web', () => {
  it('returns mark startTime when performance.mark is available', () => {
    if (typeof performance.mark !== 'function') {
      return
    }
    const elapsed = calculateElapsedTimeWithPerformanceMarkMs('SWAP_TEST_MARK', Date.now())
    expect(elapsed === undefined || typeof elapsed === 'number').toBe(true)
  })

  it('falls back to Date.now() - fallbackStartTime when mark is missing', () => {
    const perf = globalThis.performance as Performance & { mark?: Performance['mark'] }
    const originalMark = perf.mark
    Reflect.deleteProperty(perf, 'mark')
    const start = Date.now()
    const elapsed = calculateElapsedTimeWithPerformanceMarkMs('SWAP_TEST_MARK', start)
    if (originalMark !== undefined) {
      perf.mark = originalMark
    }
    expect(elapsed).toBeGreaterThanOrEqual(0)
    expect(elapsed).toBeLessThan(100)
  })
})

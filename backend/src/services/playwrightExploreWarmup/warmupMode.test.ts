import { afterEach, describe, expect, it } from '@jest/globals'
import {
  resolvePlaywrightExploreWarmupMode,
  resolvePlaywrightExploreWarmupWorkerTimeoutMs,
} from './warmupMode.js'

describe('playwrightExploreWarmup warmupMode', () => {
  afterEach(() => {
    delete process.env.PLAYWRIGHT_EXPLORE_WARMUP_MODE
    delete process.env.PLAYWRIGHT_EXPLORE_WARMUP_WORKER_TIMEOUT_MS
  })

  it('should default to auto when env is unset', () => {
    expect(resolvePlaywrightExploreWarmupMode()).toBe('auto')
  })

  it('should resolve fixtures, compute, and auto modes', () => {
    process.env.PLAYWRIGHT_EXPLORE_WARMUP_MODE = 'fixtures'
    expect(resolvePlaywrightExploreWarmupMode()).toBe('fixtures')
    process.env.PLAYWRIGHT_EXPLORE_WARMUP_MODE = 'compute'
    expect(resolvePlaywrightExploreWarmupMode()).toBe('compute')
    process.env.PLAYWRIGHT_EXPLORE_WARMUP_MODE = 'AUTO'
    expect(resolvePlaywrightExploreWarmupMode()).toBe('auto')
  })

  it('should fall back to auto for unknown mode values', () => {
    process.env.PLAYWRIGHT_EXPLORE_WARMUP_MODE = 'bogus'
    expect(resolvePlaywrightExploreWarmupMode()).toBe('auto')
  })

  it('should use 30min timeout for compute unless overridden', () => {
    expect(resolvePlaywrightExploreWarmupWorkerTimeoutMs('compute')).toBe(30 * 60_000)
    expect(resolvePlaywrightExploreWarmupWorkerTimeoutMs('fixtures')).toBe(120_000)
    expect(resolvePlaywrightExploreWarmupWorkerTimeoutMs('auto')).toBe(120_000)
  })

  it('should honor PLAYWRIGHT_EXPLORE_WARMUP_WORKER_TIMEOUT_MS override', () => {
    process.env.PLAYWRIGHT_EXPLORE_WARMUP_WORKER_TIMEOUT_MS = '9999'
    expect(resolvePlaywrightExploreWarmupWorkerTimeoutMs('compute')).toBe(9999)
  })
})

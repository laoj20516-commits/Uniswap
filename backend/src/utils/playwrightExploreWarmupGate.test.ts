import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

describe('playwrightExploreWarmupGate', () => {
  const envKeys = ['PLAYWRIGHT_E2E', 'IS_E2E_TEST'] as const

  beforeEach(() => {
    jest.resetModules()
    for (const key of envKeys) {
      delete process.env[key]
    }
  })

  afterEach(() => {
    jest.resetModules()
    for (const key of envKeys) {
      delete process.env[key]
    }
  })

  it('should default explore warmup to ready when not in Playwright E2E', async () => {
    const gate = await import('./playwrightExploreWarmupGate.js')
    expect(gate.isPlaywrightExploreWarmupReady()).toBe(true)
    expect(gate.getPlaywrightExploreWarmupStatus().phase).toBe('ready')
  })

  it('should block explore health until warmup completes in Playwright E2E', async () => {
    process.env.PLAYWRIGHT_E2E = '1'
    const gate = await import('./playwrightExploreWarmupGate.js')
    expect(gate.isPlaywrightExploreWarmupReady()).toBe(false)
    expect(gate.getPlaywrightExploreWarmupStatus().phase).toBe('idle')

    gate.beginPlaywrightExploreWarmup()
    gate.setPlaywrightExploreWarmupCurrentChain('10')
    expect(gate.getPlaywrightExploreWarmupStatus().phase).toBe('running')
    expect(gate.getPlaywrightExploreWarmupStatus().currentChainId).toBe('10')

    gate.markPlaywrightExploreWarmupChainComplete('10')
    gate.setPlaywrightExploreWarmupReady(true)
    expect(gate.isPlaywrightExploreWarmupReady()).toBe(true)
    expect(gate.getPlaywrightExploreWarmupStatus().completedChainIds).toContain('10')
  })

  it('should unblock explore health on warmup failure', async () => {
    process.env.IS_E2E_TEST = 'true'
    const gate = await import('./playwrightExploreWarmupGate.js')
    gate.beginPlaywrightExploreWarmup()
    gate.failPlaywrightExploreWarmup('timeout')
    expect(gate.isPlaywrightExploreWarmupReady()).toBe(true)
    expect(gate.getPlaywrightExploreWarmupStatus().phase).toBe('failed')
    expect(gate.getPlaywrightExploreWarmupStatus().error).toBe('timeout')
  })
})

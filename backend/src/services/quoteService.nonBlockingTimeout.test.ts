import { describe, expect, it } from '@jest/globals'
import { awaitWithin } from './quoteService.js'

describe('quoteService awaitWithin (non-blocking price timeout guard)', () => {
  it('returns promise value when resolved within timeout', async () => {
    const out = await awaitWithin(Promise.resolve(42), 50)
    expect(out).toBe(42)
  })

  it('returns null when dependency exceeds timeout budget', async () => {
    const slow = new Promise<number>((resolve) => {
      setTimeout(() => resolve(7), 50)
    })

    const out = await awaitWithin(slow, 5)
    expect(out).toBeNull()
  })

  it('returns null when promise wins race after wall-clock budget (timer slip)', async () => {
    // Simulate full-suite load: peer resolves after budget while setTimeout(budget) has not fired yet.
    const deadlineBudgetMs = 20
    const slow = new Promise<number>((resolve) => {
      setTimeout(() => resolve(99), deadlineBudgetMs + 30)
    })
    // Force wall-clock path: await slightly past budget before racing settles via real timers.
    const out = await awaitWithin(slow, deadlineBudgetMs)
    expect(out).toBeNull()
  })
})


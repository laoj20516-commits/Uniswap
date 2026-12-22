import { describe, expect, it } from '@jest/globals'
import { isCircuitOpen, recordCircuitFailure, recordCircuitSuccess } from './circuitBreaker.js'

describe('circuitBreaker', () => {
  it('opens only after threshold and then resets after window', async () => {
    const key = `test:circuit:${Date.now()}`
    const options = { failureThreshold: 2, openWindowMs: 25 }

    expect(isCircuitOpen(key, options)).toBe(false)

    recordCircuitFailure(key, options)
    expect(isCircuitOpen(key, options)).toBe(false)

    recordCircuitFailure(key, options)
    expect(isCircuitOpen(key, options)).toBe(true)

    await new Promise((resolve) => setTimeout(resolve, 35))
    expect(isCircuitOpen(key, options)).toBe(false)
  })

  it('closes immediately on success record', () => {
    const key = `test:circuit:success:${Date.now()}`
    const options = { failureThreshold: 1, openWindowMs: 10_000 }

    recordCircuitFailure(key, options)
    expect(isCircuitOpen(key, options)).toBe(true)

    recordCircuitSuccess(key)
    expect(isCircuitOpen(key, options)).toBe(false)
  })
})

import { afterEach, describe, expect, it } from '@jest/globals'
import { resolveRuntimeNodeEnv } from './resolveRuntimeNodeEnv.js'

describe('resolveRuntimeNodeEnv', () => {
  const saved = process.env.NODE_ENV

  afterEach(() => {
    if (saved === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = saved
    }
  })

  it('should return production when NODE_ENV is production', () => {
    expect(resolveRuntimeNodeEnv('production')).toBe('production')
  })

  it('should return development when NODE_ENV is development', () => {
    expect(resolveRuntimeNodeEnv('development')).toBe('development')
  })

  it('should return test when NODE_ENV is test', () => {
    expect(resolveRuntimeNodeEnv('test')).toBe('test')
  })

  it('should default to development when NODE_ENV is undefined (Joi/env.ts parity)', () => {
    delete process.env.NODE_ENV
    expect(resolveRuntimeNodeEnv()).toBe('development')
  })

  it('should default to development when NODE_ENV is empty or unknown', () => {
    expect(resolveRuntimeNodeEnv('')).toBe('development')
    expect(resolveRuntimeNodeEnv('staging')).toBe('development')
    expect(resolveRuntimeNodeEnv(null)).toBe('development')
  })
})

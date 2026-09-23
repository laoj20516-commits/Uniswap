import { afterEach, describe, expect, it } from '@jest/globals'
import { shouldScheduleModuleCleanup } from './shouldScheduleModuleCleanup.js'

describe('shouldScheduleModuleCleanup', () => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    JEST_WORKER_ID: process.env.JEST_WORKER_ID,
    DISABLE_CACHE: process.env.DISABLE_CACHE,
    DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD: process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD,
  }

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  })

  it('should return false inside Jest worker', () => {
    process.env.JEST_WORKER_ID = '1'
    expect(shouldScheduleModuleCleanup()).toBe(false)
  })

  it('should return false when DISABLE_CACHE=true', () => {
    delete process.env.JEST_WORKER_ID
    process.env.NODE_ENV = 'development'
    process.env.DISABLE_CACHE = 'true'
    expect(shouldScheduleModuleCleanup()).toBe(false)
  })
})

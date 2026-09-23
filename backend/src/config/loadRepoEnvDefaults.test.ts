import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { loadRepoEnvDefaultsOnce, resetLoadRepoEnvDefaultsForTests } from './loadRepoEnvDefaults.js'

describe('loadRepoEnvDefaults', () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    resetLoadRepoEnvDefaultsForTests()
    for (const key of [
      'STATSIG_PROXY_URL_OVERRIDE',
      'REACT_APP_STATSIG_PROXY_URL_OVERRIDE',
      'GATING_USE_LOCAL',
      'REACT_APP_GATING_USE_LOCAL',
    ]) {
      saved[key] = process.env[key]
      delete process.env[key]
    }
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
    resetLoadRepoEnvDefaultsForTests()
  })

  it('should mirror STATSIG_PROXY_URL_OVERRIDE to REACT_APP when only backend var is set', () => {
    process.env.STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
    loadRepoEnvDefaultsOnce()
    expect(process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE).toBe('/api/gating')
  })
})

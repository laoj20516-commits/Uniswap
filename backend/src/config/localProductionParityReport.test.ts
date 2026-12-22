import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { resetLoadRepoEnvDefaultsForTests } from './loadRepoEnvDefaults.js'
import {
  buildLocalProductionParityReport,
  detectStatsigFrontendMode,
} from './localProductionParityReport.js'

describe('localProductionParityReport', () => {
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    resetLoadRepoEnvDefaultsForTests()
    for (const key of [
      'REACT_APP_STATSIG_PROXY_URL_OVERRIDE',
      'STATSIG_PROXY_URL_OVERRIDE',
      'REACT_APP_STATSIG_API_KEY',
      'STATSIG_API_KEY',
      'REACT_APP_STATSIG_DISABLED',
      'EMBEDDED_WALLET_LOCAL_STUB',
      'GATING_USE_LOCAL',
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

  it('detects production gating proxy mode from /api/gating override', () => {
    process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
    process.env.STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
    expect(detectStatsigFrontendMode()).toBe('production-gating-proxy')
  })

  it('flags missing Client SDK Key in production gating mode', () => {
    process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
    process.env.STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
    process.env.GATING_USE_LOCAL = '0'
    delete process.env.REACT_APP_STATSIG_API_KEY
    delete process.env.STATSIG_API_KEY
    const report = buildLocalProductionParityReport()
    expect(report.statsig.errors.some((e) => e.includes('STATSIG_API_KEY'))).toBe(true)
    expect(report.ok).toBe(false)
  })

  it('should not require Client SDK Key when GATING_USE_LOCAL serves /api/gating', () => {
    process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
    process.env.STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
    process.env.GATING_USE_LOCAL = '1'
    delete process.env.REACT_APP_STATSIG_API_KEY
    delete process.env.STATSIG_API_KEY
    const report = buildLocalProductionParityReport()
    expect(report.statsig.errors.some((e) => e.includes('STATSIG_API_KEY'))).toBe(false)
    expect(report.statsig.backendRoutes.gatingProxy).toContain('statsig.ts')
  })

  it('local statsig router mode does not require Client SDK Key', () => {
    process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE = '/v1/statsig-proxy'
    process.env.STATSIG_PROXY_URL_OVERRIDE = '/v1/statsig-proxy'
    process.env.GATING_USE_LOCAL = '1'
    delete process.env.REACT_APP_STATSIG_API_KEY
    delete process.env.STATSIG_API_KEY
    const report = buildLocalProductionParityReport()
    expect(report.statsig.errors.some((e) => e.includes('STATSIG_API_KEY'))).toBe(false)
    expect(report.statsig.frontendMode).toBe('local-statsig-router')
    expect(report.statsig.info.some((i) => i.includes('Full local Statsig'))).toBe(true)
    expect(report.statsig.errors.length).toBe(0)
  })
})

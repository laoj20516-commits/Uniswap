import './bridgeService.test.shared.js'
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { buildAcrossSwapApprovalAuth, loadBridgeServiceConfig } from './bridgeService.js'

describe('buildAcrossSwapApprovalAuth', () => {
  it('should trim and set Authorization Bearer and integratorId when configured', () => {
    const auth = buildAcrossSwapApprovalAuth({
      bearerToken: '  secret-key  ',
      integratorId: ' my-integrator ',
    })
    expect(auth.headers.Authorization).toBe('Bearer secret-key')
    expect(auth.headers['Content-Type']).toBeUndefined()
    expect(auth.integratorId).toBe('my-integrator')
  })

  it('should omit Authorization and integratorId when unset', () => {
    const auth = buildAcrossSwapApprovalAuth({})
    expect(auth.headers.Authorization).toBeUndefined()
    expect(auth.integratorId).toBeUndefined()
  })
})

describe('loadBridgeServiceConfig', () => {
  const envSnapshot: Record<string, string | undefined> = {}

  beforeEach(() => {
    envSnapshot.NODE_ENV = process.env.NODE_ENV
    envSnapshot.BRIDGE_SERVICE_ENABLED = process.env.BRIDGE_SERVICE_ENABLED
    envSnapshot.BRIDGE_USE_PLACEHOLDER_FALLBACK = process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK
    envSnapshot.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY = process.env.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY
    envSnapshot.BRIDGE_QUOTE_OVERALL_TIMEOUT_MS = process.env.BRIDGE_QUOTE_OVERALL_TIMEOUT_MS
    envSnapshot.ACROSS_ENABLED = process.env.ACROSS_ENABLED
    envSnapshot.ACROSS_TIMEOUT = process.env.ACROSS_TIMEOUT
    process.env.BACKEND_CLI_QUIET_STARTUP = '1'
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(envSnapshot)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  })

  it('should enable bridge service and Across when .env.defaults sets production bridge flags', () => {
    process.env.NODE_ENV = 'test'
    process.env.BRIDGE_SERVICE_ENABLED = 'true'
    process.env.ACROSS_ENABLED = 'true'
    process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = 'false'
    process.env.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY = 'true'
    process.env.ACROSS_TIMEOUT = '5000'

    const config = loadBridgeServiceConfig()

    expect(config.enabled).toBe(true)
    expect(config.providers.some((p) => p.name === 'across')).toBe(true)
    expect(config.usePlaceholderFallback).toBe(false)
    expect(config.enableLocalDataPriority).toBe(true)
    const across = config.providers.find((p) => p.name === 'across')
    expect(across?.timeout).toBe(5000)
  })

  it('should cap Across provider timeout under the overall bridge quote budget', () => {
    process.env.NODE_ENV = 'test'
    process.env.BRIDGE_SERVICE_ENABLED = 'true'
    process.env.ACROSS_ENABLED = 'true'
    process.env.BRIDGE_QUOTE_OVERALL_TIMEOUT_MS = '6000'
    process.env.ACROSS_TIMEOUT = '8000'

    const config = loadBridgeServiceConfig()
    const across = config.providers.find((p) => p.name === 'across')
    expect(across?.timeout).toBe(6000)
  })

  it('should order Across first and skip Socket without API key', () => {
    process.env.NODE_ENV = 'test'
    process.env.BRIDGE_SERVICE_ENABLED = 'true'
    process.env.ACROSS_ENABLED = 'true'
    process.env.ACROSS_API_KEY = 'test-key'
    process.env.ACROSS_INTEGRATOR_ID = '0xabc'
    delete process.env.SOCKET_API_KEY
    delete process.env.SOCKET_ENABLED
    delete process.env.LIFI_API_KEY
    delete process.env.LIFI_ENABLED

    const config = loadBridgeServiceConfig()

    expect(config.providers.map((p) => p.name)).toEqual(['across'])
  })

  it('should disable bridge service when BRIDGE_SERVICE_ENABLED=false even in production', () => {
    process.env.NODE_ENV = 'production'
    process.env.BRIDGE_SERVICE_ENABLED = 'false'
    process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = 'true'
    process.env.ACROSS_ENABLED = 'false'

    const config = loadBridgeServiceConfig()

    expect(config.enabled).toBe(false)
    expect(config.providers).toHaveLength(0)
    expect(config.usePlaceholderFallback).toBe(true)
  })
})

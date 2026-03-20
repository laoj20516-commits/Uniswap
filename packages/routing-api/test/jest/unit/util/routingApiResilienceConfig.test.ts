import { afterEach, describe, expect, it } from '@jest/globals'
import {
  buildQuoteResponseResilienceHeaders,
  getEffectiveRpcFailoverMaxAttempts,
  getQuoteRouteCacheHitMaxAgeSeconds,
  getTenderlyHttpTimeoutMs,
  isRpcGatewayCallFailoverEnabled,
} from '../../../../lib/util/routingApiResilienceConfig'

describe('routingApiResilienceConfig', () => {
  afterEach(() => {
    delete process.env.TENDERLY_HTTP_TIMEOUT_MS
    delete process.env.RPC_GATEWAY_CALL_FAILOVER_ENABLED
    delete process.env.RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS
    delete process.env.ROUTING_API_QUOTE_RESILIENCE_HEADERS
    delete process.env.ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC
  })

  it('getTenderlyHttpTimeoutMs defaults to 2500', () => {
    expect(getTenderlyHttpTimeoutMs()).toBe(2500)
  })

  it('getTenderlyHttpTimeoutMs clamps to bounds', () => {
    process.env.TENDERLY_HTTP_TIMEOUT_MS = '500'
    expect(getTenderlyHttpTimeoutMs()).toBe(1000)
    process.env.TENDERLY_HTTP_TIMEOUT_MS = '200000'
    expect(getTenderlyHttpTimeoutMs()).toBe(120000)
    process.env.TENDERLY_HTTP_TIMEOUT_MS = '8000'
    expect(getTenderlyHttpTimeoutMs()).toBe(8000)
  })

  it('getEffectiveRpcFailoverMaxAttempts respects enable flag and provider count', () => {
    expect(getEffectiveRpcFailoverMaxAttempts(3)).toBe(1)

    process.env.RPC_GATEWAY_CALL_FAILOVER_ENABLED = 'true'
    expect(getEffectiveRpcFailoverMaxAttempts(1)).toBe(1)
    expect(getEffectiveRpcFailoverMaxAttempts(10)).toBe(3)

    process.env.RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS = '2'
    expect(getEffectiveRpcFailoverMaxAttempts(10)).toBe(2)
  })

  it('isRpcGatewayCallFailoverEnabled parses truthy strings', () => {
    expect(isRpcGatewayCallFailoverEnabled()).toBe(false)
    process.env.RPC_GATEWAY_CALL_FAILOVER_ENABLED = '1'
    expect(isRpcGatewayCallFailoverEnabled()).toBe(true)
  })

  it('buildQuoteResponseResilienceHeaders sets cache and gas mode', () => {
    const h = buildQuoteResponseResilienceHeaders({
      hitsCachedRoutes: true,
      simulationStatus: 'SUCCESS',
      tenderlyRequested: true,
    })
    expect(h['X-Routing-Route-Cache']).toBe('HIT')
    expect(h['X-Routing-Gas-Estimate-Mode']).toBe('TENDERLY')
    expect(h['X-Routing-Simulation-Status']).toBe('SUCCESS')
    expect(h['Cache-Control']).toContain('max-age=5')

    const h2 = buildQuoteResponseResilienceHeaders({
      hitsCachedRoutes: false,
      simulationStatus: 'UNATTEMPTED',
      tenderlyRequested: false,
    })
    expect(h2['X-Routing-Route-Cache']).toBe('MISS')
    expect(h2['X-Routing-Gas-Estimate-Mode']).toBe('HEURISTIC')
    expect(h2['Cache-Control']).toBe('private, no-store')
  })

  it('getQuoteRouteCacheHitMaxAgeSeconds', () => {
    process.env.ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC = '0'
    expect(getQuoteRouteCacheHitMaxAgeSeconds()).toBe(0)
  })
})

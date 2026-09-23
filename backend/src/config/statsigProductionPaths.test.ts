import { afterEach, describe, expect, it } from '@jest/globals'
import {
  isGatingUseLocal,
  isProductionGatingProxyOverride,
  localGatingApiPath,
  productionGatingUpstreamPath,
  STATSIG_SDK_ENDPOINTS,
} from './statsigProductionPaths.js'

describe('statsigProductionPaths', () => {
  it('should detect production gating override from /api/gating', () => {
    expect(isProductionGatingProxyOverride('/api/gating')).toBe(true)
    expect(
      isProductionGatingProxyOverride(
        'https://gating.interface.gateway.uniswap.org/v1/statsig-proxy',
      ),
    ).toBe(true)
    expect(isProductionGatingProxyOverride('/v1/statsig-proxy')).toBe(false)
  })

  it('should map local gating paths to production upstream statsig-proxy prefix', () => {
    expect(localGatingApiPath(STATSIG_SDK_ENDPOINTS.initialize)).toBe('/api/gating/initialize')
    expect(productionGatingUpstreamPath(STATSIG_SDK_ENDPOINTS.checkGate)).toBe(
      '/v1/statsig-proxy/check_gate',
    )
  })

  describe('isGatingUseLocal', () => {
    const savedNodeEnv = process.env.NODE_ENV
    const savedGatingUseLocal = process.env.GATING_USE_LOCAL

    afterEach(() => {
      process.env.NODE_ENV = savedNodeEnv
      if (savedGatingUseLocal === undefined) {
        delete process.env.GATING_USE_LOCAL
      } else {
        process.env.GATING_USE_LOCAL = savedGatingUseLocal
      }
    })

    it('should default to local gating in development when unset and proxy is not /api/gating', () => {
      delete process.env.GATING_USE_LOCAL
      delete process.env.STATSIG_PROXY_URL_OVERRIDE
      delete process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE
      process.env.NODE_ENV = 'development'
      expect(isGatingUseLocal()).toBe(true)
    })

    it('should default to upstream gating when /api/gating override is set and GATING_USE_LOCAL unset', () => {
      delete process.env.GATING_USE_LOCAL
      process.env.STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
      process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE = '/api/gating'
      process.env.NODE_ENV = 'development'
      expect(isGatingUseLocal()).toBe(false)
    })

    it('should respect explicit GATING_USE_LOCAL=0', () => {
      process.env.GATING_USE_LOCAL = '0'
      process.env.NODE_ENV = 'development'
      expect(isGatingUseLocal()).toBe(false)
    })

    it('should not default to local gating in production when unset', () => {
      delete process.env.GATING_USE_LOCAL
      process.env.NODE_ENV = 'production'
      expect(isGatingUseLocal()).toBe(false)
    })
  })
})

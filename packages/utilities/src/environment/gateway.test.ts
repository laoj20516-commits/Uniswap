import { getUniswapGatewayDnsUrl, isRoutingIntegration } from 'utilities/src/environment/gateway'

describe('gateway', () => {
  const env = process.env as Record<string, string | undefined>
  const key = 'REACT_APP_UNISWAP_GATEWAY_DNS'
  const original = env[key]

  beforeEach(() => {
    jest.resetModules()
    env[key] = original
  })

  afterAll(() => {
    env[key] = original
  })

  describe('getUniswapGatewayDnsUrl', () => {
    it('should return value when REACT_APP_UNISWAP_GATEWAY_DNS is set', () => {
      env[key] = 'https://api.example.com'
      expect(getUniswapGatewayDnsUrl()).toBe('https://api.example.com')
    })

    it('should coerce loopback absolute gateway URL to same-origin path in the browser', () => {
      env[key] = 'http://127.0.0.1:4000/api'
      const previousWindow = globalThis.window
      // jsdom / Jest: simulate CRA page on localhost so CSP-safe same-origin proxy path is used.
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        writable: true,
        value: { location: { hostname: 'localhost' } },
      })
      try {
        expect(getUniswapGatewayDnsUrl()).toBe('/api')
      } finally {
        if (previousWindow === undefined) {
           
          delete (globalThis as { window?: unknown }).window
        } else {
          Object.defineProperty(globalThis, 'window', {
            configurable: true,
            writable: true,
            value: previousWindow,
          })
        }
      }
    })

    it('should throw when REACT_APP_UNISWAP_GATEWAY_DNS is undefined', () => {
      delete env[key]
      expect(() => getUniswapGatewayDnsUrl()).toThrow(
        'REACT_APP_UNISWAP_GATEWAY_DNS must be defined in environment',
      )
    })

    it('should throw when REACT_APP_UNISWAP_GATEWAY_DNS is empty string', () => {
      env[key] = ''
      expect(() => getUniswapGatewayDnsUrl()).toThrow(
        'REACT_APP_UNISWAP_GATEWAY_DNS must be defined in environment',
      )
    })
  })

  describe('isRoutingIntegration', () => {
    it('should return true when URL contains localhost:4000', () => {
      env[key] = 'http://localhost:4000/api'
      expect(isRoutingIntegration()).toBe(true)
    })

    it('should return true when URL contains 127.0.0.1:4000', () => {
      env[key] = 'http://127.0.0.1:4000/api'
      expect(isRoutingIntegration()).toBe(true)
    })

    it('should return false when URL is production-like', () => {
      env[key] = 'https://api.uniswap.org'
      expect(isRoutingIntegration()).toBe(false)
    })

    it('should return false when REACT_APP_UNISWAP_GATEWAY_DNS is undefined', () => {
      delete env[key]
      expect(isRoutingIntegration()).toBe(false)
    })
  })
})

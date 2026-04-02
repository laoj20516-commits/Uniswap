import { afterEach, describe, expect, it } from '@jest/globals'
import { CACHE_TTL } from '../../graphql/utils/CacheTTL.js'
import { DEFAULT_CONVERSION_PROXY_CONFIG, loadConversionProxyConfig } from './conversionProxyConfig.js'

describe('conversionProxyConfig', () => {
  const keys = [
    'CONVERSION_PROXY_ENABLE_CACHE',
    'CONVERSION_PROXY_CACHE_TTL',
    'CONVERSION_PROXY_ENABLE_VALIDATION',
    'CONVERSION_PROXY_ENABLE_DETAILED_LOGGING',
    'CONVERSION_PROXY_REQUEST_TIMEOUT',
    'CONVERSION_PROXY_MAX_RETRIES',
    'CONVERSION_PROXY_RETRY_DELAY',
    'CONVERSION_PROXY_MAX_BODY_SIZE',
    'CONVERSION_PROXY_ALLOWED_METHODS',
    'CONVERSION_PROXY_ALLOWED_URL_PATTERNS',
    'CONVERSION_PROXY_BLOCKED_URL_PATTERNS',
    'CONVERSION_PROXY_ENABLE_CORS',
    'CONVERSION_PROXY_MAX_HEADERS',
  ] as const

  const snapshot: Record<string, string | undefined> = {}

  afterEach(() => {
    for (const k of keys) {
      if (snapshot[k] === undefined) {
        delete process.env[k]
      } else {
        process.env[k] = snapshot[k]
      }
    }
  })

  function stashEnv(): void {
    for (const k of keys) {
      snapshot[k] = process.env[k]
      delete process.env[k]
    }
  }

  it('should use defaults when conversion proxy env keys are unset', () => {
    stashEnv()
    const c = loadConversionProxyConfig()
    expect(c.enableCache).toBe(DEFAULT_CONVERSION_PROXY_CONFIG.enableCache)
    expect(c.cacheTTL).toBe(CACHE_TTL.CONVERSION_PROXY)
    expect(c.enableValidation).toBe(DEFAULT_CONVERSION_PROXY_CONFIG.enableValidation)
    expect(c.enableDetailedLogging).toBe(DEFAULT_CONVERSION_PROXY_CONFIG.enableDetailedLogging)
    expect(c.enableCors).toBe(DEFAULT_CONVERSION_PROXY_CONFIG.enableCors)
  })

  it('should keep enableCache true when CONVERSION_PROXY_ENABLE_CACHE=true (regression: old !== true logic disabled cache)', () => {
    stashEnv()
    process.env.CONVERSION_PROXY_ENABLE_CACHE = 'true'
    expect(loadConversionProxyConfig().enableCache).toBe(true)
  })

  it('should disable cache when CONVERSION_PROXY_ENABLE_CACHE=false', () => {
    stashEnv()
    process.env.CONVERSION_PROXY_ENABLE_CACHE = 'false'
    expect(loadConversionProxyConfig().enableCache).toBe(false)
  })

  it('should keep enableValidation true when CONVERSION_PROXY_ENABLE_VALIDATION=true', () => {
    stashEnv()
    process.env.CONVERSION_PROXY_ENABLE_VALIDATION = 'true'
    expect(loadConversionProxyConfig().enableValidation).toBe(true)
  })

  it('should disable detailed logging when CONVERSION_PROXY_ENABLE_DETAILED_LOGGING=false', () => {
    stashEnv()
    process.env.CONVERSION_PROXY_ENABLE_DETAILED_LOGGING = 'false'
    expect(loadConversionProxyConfig().enableDetailedLogging).toBe(false)
  })

  it('should keep enableCors true when CONVERSION_PROXY_ENABLE_CORS=true', () => {
    stashEnv()
    process.env.CONVERSION_PROXY_ENABLE_CORS = 'true'
    expect(loadConversionProxyConfig().enableCors).toBe(true)
  })

  it('should override cacheTTL when CONVERSION_PROXY_CACHE_TTL is a valid non-negative integer', () => {
    stashEnv()
    process.env.CONVERSION_PROXY_CACHE_TTL = '12345'
    expect(loadConversionProxyConfig().cacheTTL).toBe(12345)
  })
})

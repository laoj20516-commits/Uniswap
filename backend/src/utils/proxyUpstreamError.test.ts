import { describe, expect, it } from '@jest/globals'
import { formatUpstreamProxyError } from './proxyUpstreamError.js'

describe('formatUpstreamProxyError', () => {
  it('should serialize Node-style network errors', () => {
    const err = Object.assign(new Error('connect ETIMEDOUT'), {
      errno: -403,
      code: 'ETIMEDOUT',
      syscall: 'connect',
      address: '1.2.3.4',
      port: 443,
    })
    const out = formatUpstreamProxyError(err)
    expect(out.message).toBe('connect ETIMEDOUT')
    expect(out.code).toBe('ETIMEDOUT')
    expect(out.syscall).toBe('connect')
    expect(out.address).toBe('1.2.3.4')
    expect(out.port).toBe(443)
  })

  it('should handle non-Error values', () => {
    expect(formatUpstreamProxyError(undefined).message).toBe('undefined')
  })
})

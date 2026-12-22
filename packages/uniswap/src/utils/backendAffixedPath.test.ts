import {
  coerceLoopbackBackendUrlToSameOriginPath,
  resolveBackendAffixedPath,
  shouldPreferSameOriginBackendProxy,
} from 'uniswap/src/utils/backendAffixedPath'

describe('shouldPreferSameOriginBackendProxy', () => {
  it('should return false when hostname is undefined', () => {
    expect(shouldPreferSameOriginBackendProxy(undefined)).toBe(false)
  })

  it('should return true for localhost and 127.0.0.1 when protocol is unknown', () => {
    expect(shouldPreferSameOriginBackendProxy('localhost')).toBe(true)
    expect(shouldPreferSameOriginBackendProxy('127.0.0.1')).toBe(true)
    expect(shouldPreferSameOriginBackendProxy('app.uniswap.org')).toBe(false)
    expect(shouldPreferSameOriginBackendProxy('')).toBe(false)
  })

  it('should return true for remote http(s) pages served through the dev proxy (Funnel / LAN)', () => {
    expect(shouldPreferSameOriginBackendProxy('syncnode.tail99c1b6.ts.net', 'https:')).toBe(true)
    expect(shouldPreferSameOriginBackendProxy('192.168.1.10', 'http:')).toBe(true)
  })

  it('should return false for extension pages so loopback stays absolute', () => {
    expect(shouldPreferSameOriginBackendProxy('ceofpnbcmdjbibjjdniemjemmgaibeih', 'chrome-extension:')).toBe(
      false,
    )
  })
})

describe('resolveBackendAffixedPath', () => {
  const path = '/v1/graphql'

  it('should return empty string when backend base is empty', () => {
    expect(resolveBackendAffixedPath(path, '', 'localhost')).toBe('')
  })

  it('should return path when base is slash', () => {
    expect(resolveBackendAffixedPath(path, '/', 'localhost')).toBe(path)
  })

  it('should return relative path when loopback backend and page is localhost', () => {
    expect(resolveBackendAffixedPath(path, 'http://localhost:4000', 'localhost')).toBe(path)
    expect(resolveBackendAffixedPath(path, 'http://localhost:4000/', 'localhost')).toBe(path)
    expect(
      resolveBackendAffixedPath('/v1/amplitude-proxy', 'https://127.0.0.1:4000', '127.0.0.1'),
    ).toBe('/v1/amplitude-proxy')
  })

  it('should return absolute URL when loopback backend but no browser localhost page (SSR)', () => {
    expect(resolveBackendAffixedPath(path, 'http://localhost:4000', undefined)).toBe(
      'http://localhost:4000/v1/graphql',
    )
  })

  it('should return absolute URL when loopback backend but page is not localhost (prod host / extension)', () => {
    expect(resolveBackendAffixedPath(path, 'http://localhost:4000', 'app.uniswap.org')).toBe(
      'http://localhost:4000/v1/graphql',
    )
    expect(
      resolveBackendAffixedPath(path, 'http://localhost:4000', 'ceofpnbcmdjbibjjdniemjemmgaibeih'),
    ).toBe('http://localhost:4000/v1/graphql')
  })

  it('should return relative path for loopback backend on a Tailscale Funnel https page', () => {
    expect(
      resolveBackendAffixedPath(path, 'http://127.0.0.1:4000', 'syncnode.tail99c1b6.ts.net', 'https:'),
    ).toBe(path)
  })

  it('should keep absolute loopback URL on extension pages even with protocol supplied', () => {
    expect(
      resolveBackendAffixedPath(
        path,
        'http://localhost:4000',
        'ceofpnbcmdjbibjjdniemjemmgaibeih',
        'chrome-extension:',
      ),
    ).toBe('http://localhost:4000/v1/graphql')
  })

  it('should return absolute URL for non-loopback backend', () => {
    expect(resolveBackendAffixedPath(path, 'https://api.example.com', 'localhost')).toBe(
      'https://api.example.com/v1/graphql',
    )
    expect(
      resolveBackendAffixedPath(
        '/v2/data.v1.DataApiService',
        'https://api.example.com/',
        'localhost',
      ),
    ).toBe('https://api.example.com/v2/data.v1.DataApiService')
  })
})

describe('coerceLoopbackBackendUrlToSameOriginPath', () => {
  const originalWindow = globalThis.window

  afterEach(() => {
    globalThis.window = originalWindow
  })

  it('should strip loopback host to path when page is localhost', () => {
    globalThis.window = {
      location: { hostname: 'localhost', origin: 'http://localhost:3000' },
    } as unknown as Window & typeof globalThis
    expect(
      coerceLoopbackBackendUrlToSameOriginPath('http://127.0.0.1:4000/v1/amplitude-proxy'),
    ).toBe('/v1/amplitude-proxy')
    expect(coerceLoopbackBackendUrlToSameOriginPath('/v1/amplitude-proxy')).toBe(
      '/v1/amplitude-proxy',
    )
  })

  it('should leave non-loopback targets unchanged on localhost page', () => {
    globalThis.window = {
      location: { hostname: 'localhost', origin: 'http://localhost:3000' },
    } as unknown as Window & typeof globalThis
    expect(
      coerceLoopbackBackendUrlToSameOriginPath(
        'https://metrics.interface.gateway.uniswap.org/v1/x',
      ),
    ).toBe('https://metrics.interface.gateway.uniswap.org/v1/x')
  })

  it('should strip loopback host to path on a Tailscale Funnel https page', () => {
    const funnel = { hostname: 'syncnode.tail99c1b6.ts.net', protocol: 'https:' }
    expect(coerceLoopbackBackendUrlToSameOriginPath('http://127.0.0.1:4000/api/unitags', funnel)).toBe(
      '/api/unitags',
    )
  })

  it('should keep absolute loopback URL on extension pages', () => {
    const extension = { hostname: 'ceofpnbcmdjbibjjdniemjemmgaibeih', protocol: 'chrome-extension:' }
    expect(coerceLoopbackBackendUrlToSameOriginPath('http://127.0.0.1:4000/api', extension)).toBe(
      'http://127.0.0.1:4000/api',
    )
  })
})

import { resolveBackendAffixedPath, shouldPreferSameOriginBackendProxy } from 'uniswap/src/utils/backendAffixedPath'

describe('shouldPreferSameOriginBackendProxy', () => {
  it('should return false when hostname is undefined', () => {
    expect(shouldPreferSameOriginBackendProxy(undefined)).toBe(false)
  })

  it('should return true for localhost and 127.0.0.1 only', () => {
    expect(shouldPreferSameOriginBackendProxy('localhost')).toBe(true)
    expect(shouldPreferSameOriginBackendProxy('127.0.0.1')).toBe(true)
    expect(shouldPreferSameOriginBackendProxy('app.uniswap.org')).toBe(false)
    expect(shouldPreferSameOriginBackendProxy('')).toBe(false)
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
    expect(resolveBackendAffixedPath('/v1/amplitude-proxy', 'https://127.0.0.1:4000', '127.0.0.1')).toBe(
      '/v1/amplitude-proxy',
    )
  })

  it('should return absolute URL when loopback backend but no browser localhost page (SSR)', () => {
    expect(resolveBackendAffixedPath(path, 'http://localhost:4000', undefined)).toBe(
      'http://localhost:4000/v1/graphql',
    )
  })

  it('should return absolute URL when page is production host even if backend is loopback', () => {
    expect(resolveBackendAffixedPath(path, 'http://localhost:4000', 'app.uniswap.org')).toBe(
      'http://localhost:4000/v1/graphql',
    )
  })

  it('should return absolute URL for non-loopback backend', () => {
    expect(resolveBackendAffixedPath(path, 'https://api.example.com', 'localhost')).toBe(
      'https://api.example.com/v1/graphql',
    )
    expect(
      resolveBackendAffixedPath('/v2/data.v1.DataApiService', 'https://api.example.com/', 'localhost'),
    ).toBe('https://api.example.com/v2/data.v1.DataApiService')
  })
})

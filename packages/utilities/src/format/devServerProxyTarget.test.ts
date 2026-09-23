import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import {
  resolveConnectRpcV2Target,
  resolveDevBrowserOrigin,
  shouldProxyExploreSsrMetaSuffixPathname,
  shouldSkipSsrMeta,
} from 'utilities/src/format/devServerProxyTarget'

describe(shouldProxyExploreSsrMetaSuffixPathname, () => {
  it('returns false when only chain slug is present', () => {
    expect(shouldProxyExploreSsrMetaSuffixPathname('/ethereum')).toBe(false)
    expect(shouldProxyExploreSsrMetaSuffixPathname('')).toBe(false)
    expect(shouldProxyExploreSsrMetaSuffixPathname('/')).toBe(false)
  })

  it('returns true when chain and address are present', () => {
    expect(
      shouldProxyExploreSsrMetaSuffixPathname(
        '/ethereum/0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
      ),
    ).toBe(true)
  })

  it('strips query string before counting segments', () => {
    expect(shouldProxyExploreSsrMetaSuffixPathname('/ethereum/0xabc?x=1')).toBe(true)
    expect(shouldProxyExploreSsrMetaSuffixPathname('/ethereum?x=1')).toBe(false)
  })
})

describe(resolveConnectRpcV2Target, () => {
  it('uses 127.0.0.1:4000 when base is empty or missing scheme', () => {
    expect(resolveConnectRpcV2Target('')).toBe('http://127.0.0.1:4000')
    expect(resolveConnectRpcV2Target(undefined)).toBe('http://127.0.0.1:4000')
    expect(resolveConnectRpcV2Target('/api')).toBe('http://127.0.0.1:4000')
    expect(resolveConnectRpcV2Target('localhost:4000')).toBe('http://127.0.0.1:4000')
  })

  it('normalizes localhost to 127.0.0.1 in absolute URLs', () => {
    expect(resolveConnectRpcV2Target('http://localhost:4000/')).toBe('http://127.0.0.1:4000')
    expect(resolveConnectRpcV2Target('https://localhost:4000')).toBe('https://127.0.0.1:4000')
  })

  it('trims trailing slash for http(s) URLs', () => {
    expect(resolveConnectRpcV2Target('http://127.0.0.1:4000/')).toBe('http://127.0.0.1:4000')
    expect(resolveConnectRpcV2Target('https://api.example.com/')).toBe('https://api.example.com')
  })
})

describe(resolveDevBrowserOrigin, () => {
  const env = process.env as Record<string, string | undefined>
  const orig = {
    REACT_APP_DOMAIN: env.REACT_APP_DOMAIN,
    DOMAIN: env.DOMAIN,
    REACT_APP_BACKEND_BASE_URL: env.REACT_APP_BACKEND_BASE_URL,
  }
  beforeEach(() => {
    delete env.REACT_APP_DOMAIN
    delete env.DOMAIN
    delete env.REACT_APP_BACKEND_BASE_URL
  })
  afterEach(() => {
    for (const k of ['REACT_APP_DOMAIN', 'DOMAIN', 'REACT_APP_BACKEND_BASE_URL'] as const) {
      if (orig[k] === undefined) {
        delete env[k]
      } else {
        env[k] = orig[k]
      }
    }
  })

  it('prefers REACT_APP_DOMAIN when set', () => {
    env.REACT_APP_DOMAIN = 'http://localhost:3099'
    expect(resolveDevBrowserOrigin(3000, '')).toBe('http://localhost:3099')
  })

  it('uses 127.0.0.1 when backend resolves to loopback and domain unset', () => {
    expect(resolveDevBrowserOrigin(3000, '')).toBe('http://127.0.0.1:3000')
  })

  it('uses localhost when backend is non-loopback and domain unset', () => {
    expect(resolveDevBrowserOrigin(3000, 'https://api.example.com')).toBe('http://localhost:3000')
  })
})

describe(shouldSkipSsrMeta, () => {
  it('returns true only for 1 and true', () => {
    expect(shouldSkipSsrMeta('1')).toBe(true)
    expect(shouldSkipSsrMeta('true')).toBe(true)
  })

  it('returns false for unset or other values', () => {
    expect(shouldSkipSsrMeta(undefined)).toBe(false)
    expect(shouldSkipSsrMeta('')).toBe(false)
    expect(shouldSkipSsrMeta('0')).toBe(false)
  })
})

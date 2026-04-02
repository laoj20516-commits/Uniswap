/* eslint-env node */
const { resolveConnectRpcV2Target, shouldSkipSsrMeta } = require('./setupProxy.utils')

describe('setupProxy.utils', () => {
  describe('resolveConnectRpcV2Target', () => {
    it('should use 127.0.0.1:4000 when base is empty or missing scheme', () => {
      expect(resolveConnectRpcV2Target('')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target(undefined)).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('/api')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('localhost:4000')).toBe('http://127.0.0.1:4000')
    })

    it('should normalize localhost to 127.0.0.1 in absolute URLs', () => {
      expect(resolveConnectRpcV2Target('http://localhost:4000/')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('https://localhost:4000')).toBe('https://127.0.0.1:4000')
    })

    it('should trim trailing slash for http(s) URLs', () => {
      expect(resolveConnectRpcV2Target('http://127.0.0.1:4000/')).toBe('http://127.0.0.1:4000')
      expect(resolveConnectRpcV2Target('https://api.example.com')).toBe('https://api.example.com')
      expect(resolveConnectRpcV2Target('https://api.example.com/')).toBe('https://api.example.com')
    })

    it('should accept uppercase scheme and normalize localhost host', () => {
      expect(resolveConnectRpcV2Target('HTTP://LOCALHOST:4000')).toBe('HTTP://127.0.0.1:4000')
    })
  })

  describe('shouldSkipSsrMeta', () => {
    it('should return true only for 1 and true', () => {
      expect(shouldSkipSsrMeta('1')).toBe(true)
      expect(shouldSkipSsrMeta('true')).toBe(true)
    })

    it('should return false for unset or other values', () => {
      expect(shouldSkipSsrMeta(undefined)).toBe(false)
      expect(shouldSkipSsrMeta('')).toBe(false)
      expect(shouldSkipSsrMeta('0')).toBe(false)
      expect(shouldSkipSsrMeta('yes')).toBe(false)
    })
  })
})

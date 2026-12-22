import { describe, expect, it } from '@jest/globals'
import { getLanHttpBackendBases, isLikelyPrivateLanHttpOrigin, parseExtraCorsOrigins } from './devNetworkAccess.js'

describe('devNetworkAccess', () => {
  describe('isLikelyPrivateLanHttpOrigin', () => {
    it('should return true for localhost and loopback', () => {
      expect(isLikelyPrivateLanHttpOrigin('http://localhost:8081')).toBe(true)
      expect(isLikelyPrivateLanHttpOrigin('http://127.0.0.1:3000')).toBe(true)
    })

    it('should return true for RFC1918 hosts', () => {
      expect(isLikelyPrivateLanHttpOrigin('http://192.168.1.10:8081')).toBe(true)
      expect(isLikelyPrivateLanHttpOrigin('https://10.0.0.1/')).toBe(true)
      expect(isLikelyPrivateLanHttpOrigin('http://172.16.0.5:19006')).toBe(true)
      expect(isLikelyPrivateLanHttpOrigin('http://172.31.255.1:8081')).toBe(true)
    })

    it('should return false for public hosts', () => {
      expect(isLikelyPrivateLanHttpOrigin('https://app.uniswap.org')).toBe(false)
      expect(isLikelyPrivateLanHttpOrigin('http://8.8.8.8:4000')).toBe(false)
    })

    it('should return false for non-http(s)', () => {
      expect(isLikelyPrivateLanHttpOrigin('capacitor://localhost')).toBe(false)
    })
  })

  describe('parseExtraCorsOrigins', () => {
    it('should split and trim', () => {
      expect(parseExtraCorsOrigins(' http://a , http://b ')).toEqual(['http://a', 'http://b'])
      expect(parseExtraCorsOrigins('')).toEqual([])
    })
  })

  describe('getLanHttpBackendBases', () => {
    it('should return http URLs with a numeric port', () => {
      const bases = getLanHttpBackendBases(4000)
      expect(Array.isArray(bases)).toBe(true)
      for (const b of bases) {
        expect(b.startsWith('http://')).toBe(true)
        expect(b.endsWith(':4000')).toBe(true)
        const host = b.slice('http://'.length, -':4000'.length)
        const octets = host.split('.')
        expect(octets).toHaveLength(4)
        for (const o of octets) {
          const n = Number(o)
          expect(Number.isInteger(n)).toBe(true)
          expect(n).toBeGreaterThanOrEqual(0)
          expect(n).toBeLessThanOrEqual(255)
        }
      }
    })
  })
})

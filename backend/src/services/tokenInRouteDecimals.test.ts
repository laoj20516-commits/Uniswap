import { describe, expect, it } from '@jest/globals'
import { formatTokenInRouteDecimals, parseTokenInRouteDecimals } from '@uniswap/trading-api-route-types'

describe('TokenInRoute decimals wire helpers (routing-api parity)', () => {
  it('should parse official string wire decimals', () => {
    expect(parseTokenInRouteDecimals('6')).toBe(6)
    expect(parseTokenInRouteDecimals('18')).toBe(18)
  })

  it('should parse numeric wire decimals', () => {
    expect(parseTokenInRouteDecimals(6)).toBe(6)
    expect(parseTokenInRouteDecimals(18.9)).toBe(18)
  })

  it('should reject invalid wire decimals', () => {
    expect(() => parseTokenInRouteDecimals('')).toThrow(/Invalid TokenInRoute decimals/)
    expect(() => parseTokenInRouteDecimals('abc')).toThrow(/Invalid TokenInRoute decimals/)
    expect(() => parseTokenInRouteDecimals(-1)).toThrow(/Invalid TokenInRoute decimals/)
    expect(() => parseTokenInRouteDecimals(300)).toThrow(/Invalid TokenInRoute decimals/)
  })

  it('should format sdk decimals as official string wire', () => {
    expect(formatTokenInRouteDecimals(6)).toBe('6')
    expect(formatTokenInRouteDecimals(18)).toBe('18')
  })
})

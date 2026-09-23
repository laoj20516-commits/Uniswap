/**
 * scalars 单元测试：parseSafe / isJsonValue
 * 验证 token logo 等场景的 JSON 能正确解析。
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toBe: (x: unknown) => void
  toEqual: (x: unknown) => void
  toBeNull: () => void
  not: { toBeNull: () => void }
}

import { diagnoseJsonParseFailure, isJsonValue, parseSafe } from './scalars.js'

describe('scalars', () => {
  describe('isJsonValue', () => {
    it('should accept plain object with string key and string value', () => {
      const obj = { '0xdef0123456789abcdef0123456789abcdef012345': 'https://coingecko.example/b.png' }
      expect(isJsonValue(obj)).toBe(true)
    })
    it('should accept empty object', () => {
      expect(isJsonValue({})).toBe(true)
    })
    it('should accept nested object', () => {
      expect(isJsonValue({ a: { b: 'c' } })).toBe(true)
    })
  })

  describe('parseSafe', () => {
    it('should return object for token logo style JSON (coingecko_uris)', () => {
      const json = JSON.stringify({
        '0xdef0123456789abcdef0123456789abcdef012345': 'https://coingecko.example/b.png',
      })
      const parsed = parseSafe(json)
      expect(parsed).not.toBeNull()
      expect(typeof parsed).toBe('object')
      expect(parsed && typeof parsed === 'object' && !Array.isArray(parsed)).toBe(true)
      const obj = parsed as Record<string, string>
      expect(obj['0xdef0123456789abcdef0123456789abcdef012345']).toBe('https://coingecko.example/b.png')
    })
    it('should return null for invalid JSON', () => {
      expect(parseSafe('{')).toBeNull()
      expect(parseSafe('')).toBeNull()
    })
  })

  describe('diagnoseJsonParseFailure', () => {
    it('should return JSON.parse error message for truncated input', () => {
      const reason = diagnoseJsonParseFailure('{"a":')
      expect(reason === 'ok').toBe(false)
      expect(reason.length > 0).toBe(true)
    })

    it('should return ok for valid RFC 8259 JSON', () => {
      expect(diagnoseJsonParseFailure('{"a":1}')).toBe('ok')
    })
  })
})

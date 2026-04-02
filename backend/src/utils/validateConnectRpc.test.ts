/**
 * validateConnectRpc：parseConnectMessage 与 TokenRankings limit 兼容（number / 数字字符串）
 *
 * 运行：yarn test --testPathPattern="validateConnectRpc"
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toEqual: (expected: unknown) => void
  toBe: (expected: unknown) => void
  toBeDefined: () => void
  toBeUndefined: () => void
}

import { parseConnectMessage } from './validateConnectRpc.js'

describe('parseConnectMessage', () => {
  describe('TokenRankingsRequest limit', () => {
    it('should accept numeric limit', () => {
      const r = parseConnectMessage(undefined, { chainId: '1', limit: 100 }, 'TokenRankingsRequest')
      expect(r.success).toBe(true)
      if (r.success) expect(r.data.limit).toEqual(100)
    })

    it('should accept limit as a decimal string (positive integer)', () => {
      const r = parseConnectMessage(undefined, { chainId: '1', limit: '50' }, 'TokenRankingsRequest')
      expect(r.success).toBe(true)
      if (r.success) expect(r.data.limit).toEqual(50)
    })

    it('should accept limit string with surrounding whitespace', () => {
      const r = parseConnectMessage(undefined, { limit: '  25  ' }, 'TokenRankingsRequest')
      expect(r.success).toBe(true)
      if (r.success) expect(r.data.limit).toEqual(25)
    })

    it('should reject invalid limit string', () => {
      const r = parseConnectMessage(undefined, { limit: 'abc' }, 'TokenRankingsRequest')
      expect(r.success).toBe(false)
    })

    it('should reject limit zero', () => {
      const r = parseConnectMessage(undefined, { limit: 0 }, 'TokenRankingsRequest')
      expect(r.success).toBe(false)
    })

    it('should omit limit when not provided', () => {
      const r = parseConnectMessage(undefined, { chainId: 'ALL_NETWORKS' }, 'TokenRankingsRequest')
      expect(r.success).toBe(true)
      if (r.success) expect(r.data.limit).toBeUndefined()
    })
  })
})

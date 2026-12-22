import {
  formatMobileLogParts,
  formatWebLogPrefix,
  padTimeUnit,
} from 'utilities/src/logger/logMessageFormat'

describe('logMessageFormat', () => {
  const fixed = new Date(2026, 4, 1, 8, 9, 10, 11)

  describe('padTimeUnit', () => {
    it('should zero-pad to the requested width', () => {
      expect(padTimeUnit(7, 2)).toBe('07')
      expect(padTimeUnit(42, 2)).toBe('42')
      expect(padTimeUnit(5, 3)).toBe('005')
    })
  })

  describe('formatWebLogPrefix', () => {
    it('should emit a single-line web prefix with uppercase level', () => {
      expect(formatWebLogPrefix('info', 'token.ts', 'load', 'ready', fixed)).toBe(
        '[08:09:10.011] [INFO] token.ts#load: ready',
      )
    })

    it('should format warn and debug levels consistently', () => {
      expect(formatWebLogPrefix('warn', 'a.ts', 'fn', 'x', fixed)).toBe(
        '[08:09:10.011] [WARN] a.ts#fn: x',
      )
      expect(formatWebLogPrefix('debug', 'b.ts', 'fn', 'y', fixed)).toBe(
        '[08:09:10.011] [DEBUG] b.ts#fn: y',
      )
    })
  })

  describe('formatMobileLogParts', () => {
    it('should split timestamp prefix and message', () => {
      expect(formatMobileLogParts('gas.ts', 'estimate', 'ok', fixed)).toEqual([
        '08:09:10.011::gas.ts#estimate',
        'ok',
      ])
    })
  })
})

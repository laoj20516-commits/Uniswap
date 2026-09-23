import {
  DEFAULT_MODAL_PORTAL_Z_INDEX,
  MIN_MODAL_PORTAL_Z_INDEX,
  normalizeModalPortalZIndex,
} from 'ui/src/components/modal/normalizeModalPortalZIndex'
import { zIndexes } from 'ui/src/theme'

describe('normalizeModalPortalZIndex (WEB-7196)', () => {
  describe('invalid / non-numeric inputs fall back to default', () => {
    it.each<[string, unknown]>([
      ['undefined', undefined],
      ['null', null],
      ['NaN', Number.NaN],
      ['+Infinity', Number.POSITIVE_INFINITY],
      ['-Infinity', Number.NEGATIVE_INFINITY],
      ['empty string', ''],
      ['numeric string', '1060'],
      ['token-like string', '$modal'],
      ['plain object', {}],
      ['array', []],
      ['boolean true', true],
      ['boolean false', false],
    ])('should fall back when input is %s', (_label, input) => {
      expect(normalizeModalPortalZIndex(input)).toBe(DEFAULT_MODAL_PORTAL_Z_INDEX)
    })
  })

  describe('numbers below the modal-backdrop floor fall back to default', () => {
    it.each<[number]>([[-1], [0], [zIndexes.fixed], [zIndexes.modalBackdrop - 1]])(
      'should reject %p (below modalBackdrop floor)',
      (input) => {
        expect(normalizeModalPortalZIndex(input)).toBe(DEFAULT_MODAL_PORTAL_Z_INDEX)
      },
    )
  })

  describe('valid stacking-compatible numbers pass through', () => {
    it.each<[number]>([
      [zIndexes.modalBackdrop],
      [zIndexes.modal],
      [zIndexes.popover],
      [zIndexes.tooltip],
      [zIndexes.overlay],
    ])('should pass through valid stacking z-index %p', (input) => {
      expect(normalizeModalPortalZIndex(input)).toBe(input)
    })
  })

  it('should honor caller-supplied fallback when input is invalid', () => {
    expect(normalizeModalPortalZIndex(undefined, zIndexes.overlay)).toBe(zIndexes.overlay)
    expect(normalizeModalPortalZIndex(Number.NaN, zIndexes.popover)).toBe(zIndexes.popover)
    expect(normalizeModalPortalZIndex(-5, zIndexes.tooltip)).toBe(zIndexes.tooltip)
  })

  it('should expose stable constants aligned with theme zIndexes', () => {
    // Lock the relationship: default for callers, plus the floor used by the validator.
    expect(DEFAULT_MODAL_PORTAL_Z_INDEX).toBe(zIndexes.modal)
    expect(MIN_MODAL_PORTAL_Z_INDEX).toBe(zIndexes.modalBackdrop)
    expect(DEFAULT_MODAL_PORTAL_Z_INDEX).toBeGreaterThanOrEqual(MIN_MODAL_PORTAL_Z_INDEX)
  })

  it('should always return a finite positive integer (output invariant)', () => {
    const samples: unknown[] = [undefined, null, Number.NaN, -10, 0, 1040, 1060, 100001, '1060', {}]
    for (const s of samples) {
      const out = normalizeModalPortalZIndex(s)
      expect(typeof out).toBe('number')
      expect(Number.isFinite(out)).toBe(true)
      expect(out).toBeGreaterThan(0)
      expect(out).toBeGreaterThanOrEqual(MIN_MODAL_PORTAL_Z_INDEX)
    }
  })
})

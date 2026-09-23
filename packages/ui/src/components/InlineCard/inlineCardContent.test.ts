import { isAbsentInlineCardContent } from 'ui/src/components/InlineCard/inlineCardContent'
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'

describe('inlineCardContent', () => {
  describe('isAbsentInlineCardContent', () => {
    it('should treat empty string as absent', () => {
      expect(isAbsentInlineCardContent('')).toBe(true)
    })

    it('should treat nullish and false as absent', () => {
      expect(isAbsentInlineCardContent(undefined)).toBe(true)
      expect(isAbsentInlineCardContent(null)).toBe(true)
      expect(isAbsentInlineCardContent(false)).toBe(true)
    })

    it('should not treat non-empty string or zero as absent', () => {
      expect(isAbsentInlineCardContent('text')).toBe(false)
      expect(isAbsentInlineCardContent(0)).toBe(false)
    })
  })

  describe('trimmedNonEmptyOrUndefined (utilities)', () => {
    it('should return undefined for whitespace-only strings', () => {
      expect(trimmedNonEmptyOrUndefined('   ')).toBeUndefined()
    })

    it('should trim and return non-empty strings', () => {
      expect(trimmedNonEmptyOrUndefined('  hello  ')).toBe('hello')
    })
  })
})

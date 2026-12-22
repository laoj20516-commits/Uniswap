import { breakpoints, heightBreakpoints } from 'ui/src/theme/breakpoints'
import { media } from 'ui/src/theme/media'

describe('theme/media', () => {
  it('should map each width breakpoint name to maxWidth from breakpoints', () => {
    expect(media.xxxl).toEqual({ maxWidth: breakpoints.xxxl })
    expect(media.xxl).toEqual({ maxWidth: breakpoints.xxl })
    expect(media.xl).toEqual({ maxWidth: breakpoints.xl })
    expect(media.lg).toEqual({ maxWidth: breakpoints.lg })
    expect(media.md).toEqual({ maxWidth: breakpoints.md })
    expect(media.sm).toEqual({ maxWidth: breakpoints.sm })
    expect(media.xs).toEqual({ maxWidth: breakpoints.xs })
    expect(media.xxs).toEqual({ maxWidth: breakpoints.xxs })
  })

  it('should map height-only queries to heightBreakpoints', () => {
    expect(media.short).toEqual({ maxHeight: heightBreakpoints.short })
    expect(media.midHeight).toEqual({ maxHeight: heightBreakpoints.midHeight })
  })

  it('should expose keys in the intended order (width thresholds then height)', () => {
    expect(Object.keys(media)).toEqual([
      'xxxl',
      'xxl',
      'xl',
      'lg',
      'md',
      'sm',
      'xs',
      'xxs',
      'short',
      'midHeight',
    ])
  })

  it('should only use maxWidth / maxHeight numeric values from theme breakpoints', () => {
    const widthKeys = ['xxxl', 'xxl', 'xl', 'lg', 'md', 'sm', 'xs', 'xxs'] as const
    for (const key of widthKeys) {
      const entry = media[key]
      expect(entry).toEqual({ maxWidth: breakpoints[key] })
      expect(typeof entry.maxWidth).toBe('number')
    }
    expect(media.short.maxHeight).toBe(heightBreakpoints.short)
    expect(media.midHeight.maxHeight).toBe(heightBreakpoints.midHeight)
  })
})

import { DEP_accentColors } from 'ui/src/theme/color/deprecatedAccentColors'
import {
  getOneOffColor,
  oneOffColorsDark,
  oneOffColorsLight,
  type OneOffColorKey,
} from 'ui/src/theme/color/oneOffColors'
import { opacifyRaw } from 'ui/src/theme/color/utils'

function sortedKeys<T extends Record<string, string>>(obj: T): string[] {
  return Object.keys(obj).sort()
}

describe('oneOffColors (MOB-160)', () => {
  const lightKeys = sortedKeys(oneOffColorsLight)
  const darkKeys = sortedKeys(oneOffColorsDark)

  it('should expose identical keys in light and dark palettes', () => {
    expect(darkKeys).toEqual(lightKeys)
  })

  it('should return palette entries from getOneOffColor for every key', () => {
    const keys = lightKeys as OneOffColorKey[]
    for (const key of keys) {
      expect(getOneOffColor(key, 'light')).toBe(oneOffColorsLight[key])
      expect(getOneOffColor(key, 'dark')).toBe(oneOffColorsDark[key])
    }
  })

  it('should use non-empty hex or rgba-like strings for every entry', () => {
    const keys = lightKeys as OneOffColorKey[]
    const hexOrRgba = /^(#|rgba?\()/
    for (const key of keys) {
      expect(oneOffColorsLight[key].length).toBeGreaterThan(0)
      expect(oneOffColorsDark[key].length).toBeGreaterThan(0)
      expect(oneOffColorsLight[key]).toMatch(hexOrRgba)
      expect(oneOffColorsDark[key]).toMatch(hexOrRgba)
    }
  })

  it('should align blue400 and shared accents with deprecated accent palette where documented', () => {
    expect(oneOffColorsLight.blue400).toBe(DEP_accentColors.blue400)
    expect(oneOffColorsDark.blue400).toBe(DEP_accentColors.blue400)
    expect(oneOffColorsLight.accentBranded).toBe(DEP_accentColors.magentaVibrant)
    expect(oneOffColorsDark.accentBranded).toBe(DEP_accentColors.magentaVibrant)
    expect(oneOffColorsLight.shadowBranded).toBe(DEP_accentColors.magentaVibrant)
    expect(oneOffColorsLight.brandedAccentSoft).toBe(DEP_accentColors.magenta100)
  })

  it('should keep theme-invariant one-offs identical across light and dark', () => {
    expect(oneOffColorsLight.accentSoft).toBe(oneOffColorsDark.accentSoft)
    expect(oneOffColorsLight.blue400).toBe(oneOffColorsDark.blue400)
    expect(oneOffColorsLight.fiatBanner).toBe(oneOffColorsDark.fiatBanner)
    expect(oneOffColorsLight.magentaDark).toBe(oneOffColorsDark.magentaDark)
  })

  it('should derive magentaDark from magentaVibrant at 12% opacity', () => {
    const expected = opacifyRaw(12, DEP_accentColors.magentaVibrant)
    expect(oneOffColorsLight.magentaDark).toBe(expected)
    expect(oneOffColorsDark.magentaDark).toBe(expected)
  })

  it('should use explicit dark shadow hue distinct from light shadowBranded', () => {
    expect(oneOffColorsDark.shadowBranded).toBe('#B60ACF')
    expect(oneOffColorsDark.shadowBranded).not.toBe(oneOffColorsLight.shadowBranded)
  })

  it('should derive backgroundOverlay from white at theme-specific opacity', () => {
    expect(oneOffColorsLight.backgroundOverlay).toBe(opacifyRaw(60, '#FFFFFF'))
    expect(oneOffColorsDark.backgroundOverlay).toBe(opacifyRaw(10, '#FFFFFF'))
  })
})

import {
  LOGOLESS_COLOR_SCHEME_KEYS,
  getLogolessColorIndex,
  getLogolessColorSchemeFromSeed,
  logolessColorSchemes,
} from 'ui/src/utils/colors'

const SOLID_HEX = /^#[0-9a-fA-F]{6}$/

describe('MOB-2417 logoless color schemes', () => {
  it('should keep scheme keys aligned with logolessColorSchemes', () => {
    expect([...LOGOLESS_COLOR_SCHEME_KEYS].sort()).toEqual(
      [...Object.keys(logolessColorSchemes)].sort(),
    )
  })

  it('should expose eight stable buckets in definition order', () => {
    expect(LOGOLESS_COLOR_SCHEME_KEYS).toEqual([
      'PINK',
      'ORANGE',
      'YELLOW',
      'GREEN',
      'TURQUOISE',
      'CYAN',
      'BLUE',
      'PURPLE',
    ])
  })

  it('should return deterministic index for a seed', () => {
    expect(getLogolessColorIndex('ETH', 8)).toBe(getLogolessColorIndex('ETH', 8))
    expect(getLogolessColorIndex('', 8)).toBe(0)
  })

  it('should return safe index when numOptions is non-positive', () => {
    expect(getLogolessColorIndex('ABC', 0)).toBe(0)
    expect(getLogolessColorIndex('ABC', -1)).toBe(0)
  })

  it('should map seed to a full light/dark pair with solid hex swatches', () => {
    const scheme = getLogolessColorSchemeFromSeed('MyToken')
    expect(scheme.light.foreground).toMatch(SOLID_HEX)
    expect(scheme.light.background).toMatch(SOLID_HEX)
    expect(scheme.dark.foreground).toMatch(SOLID_HEX)
    expect(scheme.dark.background).toMatch(SOLID_HEX)
  })

  it('should use MOB-2417 orange foreground for ORANGE bucket', () => {
    // 'A' → charCode 65 → 65 % 8 === 1 → second key ORANGE
    expect(LOGOLESS_COLOR_SCHEME_KEYS[1]).toBe('ORANGE')
    expect(getLogolessColorIndex('A', LOGOLESS_COLOR_SCHEME_KEYS.length)).toBe(1)
    const s = getLogolessColorSchemeFromSeed('A')
    expect(s.light.foreground).toBe('#FF7715')
    expect(s.dark.foreground).toBe('#FF7715')
    expect(s.dark.background).toBe(logolessColorSchemes.ORANGE.dark.background)
  })
})

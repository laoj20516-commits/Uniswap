import { interfaceWebLegacyColors, interfaceWebLegacyGraysDark } from 'ui/src/theme/color/colors'
import { compositeRgbStringOnHex, mixHex, sampleStops } from 'ui/src/theme/color/mixHex'

/** Must match `sporeLight` literals in `colors.ts` (neutral2/3 on surface1 → gray300/500). */
const SPORE_LIGHT_NEUTRALS = {
  surface1: '#FFFFFF',
  neutral1: '#131313',
  neutral2: 'rgba(19, 19, 19, 0.63)',
  neutral3: 'rgba(19, 19, 19, 0.35)',
} as const

const HEX = /^#[0-9a-fA-F]{6}$/

describe('mixHex', () => {
  it('should return a at t=0 and b at t=1', () => {
    expect(mixHex(0, '#ff0000', '#0000ff')).toBe('#ff0000')
    expect(mixHex(1, '#ff0000', '#0000ff')).toBe('#0000ff')
  })
})

describe('interfaceWebLegacyColors (Spore-derived)', () => {
  const REQUIRED_KEYS = [
    'gray50',
    'gray950',
    'pink400',
    'pinkBase',
    'red400',
    'yellow400',
    'gold200',
    'green400',
    'blue400',
    'magenta300',
    'purple300',
    'networkEthereum',
    'networkAvalanche',
  ] as const

  it('should expose expected legacy keys for apps/web', () => {
    for (const k of REQUIRED_KEYS) {
      expect(interfaceWebLegacyColors).toHaveProperty(k)
      const v = interfaceWebLegacyColors[k]
      expect(v).toBeDefined()
      expect(typeof v).toBe('string')
      expect((v as string).length).toBeGreaterThan(0)
    }
  })

  it('should use hex for solid legacy swatches', () => {
    expect(interfaceWebLegacyColors.gray500).toMatch(HEX)
    expect(interfaceWebLegacyColors.pinkBase).toMatch(HEX)
    expect(interfaceWebLegacyColors.blue400).toMatch(HEX)
  })

  it('should derive network soft tints as rgba', () => {
    expect(interfaceWebLegacyColors.networkEthereumSoft).toMatch(/^rgba\(/)
  })

  it('should keep yellow100 and yellow200 identical (historical parity)', () => {
    expect(interfaceWebLegacyColors.yellow100).toBe(interfaceWebLegacyColors.yellow200)
  })

  it('should pin gray300/500 to Spore neutral3/neutral2 composited on surface1', () => {
    expect(interfaceWebLegacyColors.gray300).toBe(
      compositeRgbStringOnHex(SPORE_LIGHT_NEUTRALS.neutral3, SPORE_LIGHT_NEUTRALS.surface1),
    )
    expect(interfaceWebLegacyColors.gray500).toBe(
      compositeRgbStringOnHex(SPORE_LIGHT_NEUTRALS.neutral2, SPORE_LIGHT_NEUTRALS.surface1),
    )
  })

  it('should pin gray900 to Spore neutral1', () => {
    expect(interfaceWebLegacyColors.gray900).toBe(SPORE_LIGHT_NEUTRALS.neutral1)
  })

  it('should align gray150 toward Spore light accent3 (mid surface2/3 → accent3)', () => {
    const surface2 = '#F9F9F9'
    const surface3Solid = '#F2F2F2'
    const accent3 = '#222222'
    const mid = mixHex(0.5, surface2, surface3Solid)
    expect(interfaceWebLegacyColors.gray150).toBe(mixHex(0.14, mid, accent3))
  })
})

describe('interfaceWebLegacyGraysDark', () => {
  /** Spore dark literals (must match `sporeDark` in `colors.ts`). */
  const SPORE_DARK = {
    surface1: '#131313',
    surface2: '#1F1F1F',
    neutral1: '#FFFFFF',
    white: '#FFFFFF',
  } as const

  it('should pin gray950 to Spore dark surface1 and gray50 to the light end (same step semantics as light)', () => {
    expect(interfaceWebLegacyGraysDark.gray950).toBe(SPORE_DARK.surface1)
    expect(interfaceWebLegacyGraysDark.gray50).toBe(
      mixHex(0.92, SPORE_DARK.neutral1, SPORE_DARK.white),
    )
  })

  it('should pin gray900 to Spore dark surface2 (mirrored step 100)', () => {
    const g900 = interfaceWebLegacyGraysDark.gray900
    expect(g900).toBeDefined()
    expect(g900!.toLowerCase()).toBe(SPORE_DARK.surface2.toLowerCase())
  })
})

describe('sampleStops', () => {
  it('should interpolate between anchors', () => {
    const out = sampleStops(['#000000', '#ffffff'], 0.5)
    expect(out).toMatch(/^#[0-9a-fA-F]{6}$/)
  })
})

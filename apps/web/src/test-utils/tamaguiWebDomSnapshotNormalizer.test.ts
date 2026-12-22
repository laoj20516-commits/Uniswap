import type { Config, NewPlugin, Printer, Refs } from 'pretty-format/build/types'
import {
  normalizeRnwAtomicClassTokens,
  normalizeRnwTextInputClassToken,
  normalizeRnwViewClassToken,
  normalizeTamaguiFontFingerprintClasses,
  normalizeTamaguiVolatileThemeHashes,
  normalizeTamaguiWebDomSnapshotString,
  normalizeTransparentBorderColors,
} from './tamaguiWebDomSnapshotNormalizer'

const STUB_PRETTY_FORMAT_CONFIG: Config = {
  callToJSON: false,
  compareKeys: undefined,
  colors: {
    comment: { close: '', open: '' },
    content: { close: '', open: '' },
    prop: { close: '', open: '' },
    tag: { close: '', open: '' },
    value: { close: '', open: '' },
  },
  escapeRegex: false,
  escapeString: false,
  indent: '  ',
  maxDepth: Infinity,
  min: false,
  plugins: [],
  printBasicPrototype: false,
  printFunctionName: false,
  spacingInner: ' ',
  spacingOuter: '\n',
}

const noopPrinter: Printer = () => ''
const emptyRefs: Refs = []

function serializeTamaguiWeb(val: unknown): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- shared CJS serializer (same as tamaguiWebDomSnapshotNormalizer.ts)
  const impl = require('../../../../config/jest-presets/jest/tamaguiWebDomSnapshotSerializer.cjs') as {
    tamaguiWebDomSnapshotSerializer: NewPlugin
  }
  const plugin = impl.tamaguiWebDomSnapshotSerializer
  return plugin.serialize(val, STUB_PRETTY_FORMAT_CONFIG, '', 0, emptyRefs, noopPrinter)
}

describe('tamaguiWebDomSnapshotNormalizer', () => {
  it('should replace react useId-style id values', () => {
    const s = normalizeTamaguiWebDomSnapshotString('<h2 id="title-:r3t:" role="heading" />')
    expect(s).toContain('id="[react-use-id]"')
    expect(s).not.toMatch(/:r3t:/)
  })

  it('should replace useId-style values in aria-controls', () => {
    const s = normalizeTamaguiWebDomSnapshotString('<button aria-controls="radix-:r1:" />')
    expect(s).toContain('aria-controls="[react-use-id]"')
  })

  it('should canonicalize RN Web view class token', () => {
    expect(normalizeRnwViewClassToken('<div class="css-view-g5y9jx" />')).toContain('[rnw-view]')
  })

  it('should canonicalize RN Web textinput host class token', () => {
    expect(
      normalizeRnwTextInputClassToken('<input class="css-textinput-11aywtz is_Input" />'),
    ).toContain('[rnw-textinput]')
  })

  it('should canonicalize RN Web atomic r-* class tokens', () => {
    expect(normalizeRnwAtomicClassTokens('class="r-placeholderTextColor-6taxm2 foo"')).toBe(
      'class="[rnw-atomic] foo"',
    )
  })

  it('should fold Tamagui createFont fingerprint classes from real snapshot shapes', () => {
    const raw =
      'class="font_body _fontFamily-f-family _fontSize-f-size-medi3736 _lineHeight-f-lineHeigh507465454 _fontWeight-f-weight-me3083741"'
    const out = normalizeTamaguiFontFingerprintClasses(raw)
    expect(out).toContain('_fontFamily-f-family')
    expect(out).toContain('_fontSize-f-size-[tamagui-f-token]')
    expect(out).toContain('_lineHeight-f-lineHeigh[tamagui-f-token]')
    expect(out).toContain('_fontWeight-f-weight-[tamagui-f-token]')
    expect(out).not.toContain('medi3736')
    expect(out).not.toContain('507465454')
    expect(out).not.toContain('me3083741')
  })

  it('should not fold _fontWeight when fewer than 3 trailing digits (non-fingerprint)', () => {
    const raw = '_fontWeight-f-weight-ab12'
    expect(normalizeTamaguiFontFingerprintClasses(raw)).toBe(raw)
  })

  it('should fold volatile Tamagui theme hashes from real snapshot class strings', () => {
    const raw =
      'class="_outlineColor-0focus-visible-outlineColo114 _pt-t-space-spa94665593 _borderTopLeftRadius-t-radius-ro840690002 ' +
      '_justifyContent-space-evenl121 _color-statusCriti98254 _backgroundColor-0hover-surface2Hov3121676 ' +
      '_height-t-size-spac100347329 _borderTopWidth-t-space-non101"'
    const out = normalizeTamaguiVolatileThemeHashes(raw)
    expect(out).toContain('_outlineColor-0focus-visible-[tamagui-token-hash]')
    expect(out).toContain('-t-space-spa[tamagui-token-hash]')
    expect(out).toContain('-t-radius-ro[tamagui-token-hash]')
    expect(out).toContain('space-evenl[tamagui-token-hash]')
    expect(out).toContain('_color-[tamagui-token-hash]')
    expect(out).toContain('surface2Hov[tamagui-token-hash]')
    expect(out).toContain('-t-size-spac[tamagui-token-hash]')
    expect(out).toContain('-t-space-non[tamagui-token-hash]')
    expect(out).not.toMatch(/outlineColo114|spa94665593|ro840690002|evenl121|98254|3121676|100347329|non101/)
  })

  it('should fold Hove hover hash (accent1Hove112785 from PoolDetailsStatsButtons snap)', () => {
    expect(normalizeTamaguiVolatileThemeHashes('accent1Hove112785')).toBe('accent1Hove[tamagui-token-hash]')
  })

  it('should not fold stable _color-neutral1 or short Hov digit tails', () => {
    const stable = '_color-neutral1 _borderTopColor-0hover-surface3 fooHov123 end'
    expect(normalizeTamaguiVolatileThemeHashes(stable)).toBe(stable)
  })

  it('should canonicalize transparent rgba border colors', () => {
    const s = normalizeTransparentBorderColors('border-top-color: rgba(0,0,0,0.00);')
    expect(s).toBe('border-top-color: transparent;')
  })

  it('should strip transform on TouchableArea via shared MOB-2826 pass', () => {
    const raw = `<div class="is_TouchableArea" style="transform: scale(0.99); display: flex;">`
    const out = normalizeTamaguiWebDomSnapshotString(raw)
    expect(out).not.toMatch(/transform:/)
    expect(out).toContain('is_TouchableArea')
  })

  it('should canonicalize github raw logo src to /web mirror paths', () => {
    const raw =
      '<img src="https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B/logo.png" />'
    const out = normalizeTamaguiWebDomSnapshotString(raw)
    expect(out).toContain(
      'src="/web/raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B/logo.png"',
    )
    expect(out).not.toContain('https://raw.githubusercontent.com')
  })

  it('should strip visually hidden DialogTitle accessibility nodes', () => {
    const raw =
      '<span class="font_unset _opacity-1e-8"><h2 class="is_DialogTitle" id="title-:r21:" role="heading" /></span><button>Swap</button>'
    const out = normalizeTamaguiWebDomSnapshotString(raw)
    expect(out).not.toContain('is_DialogTitle')
    expect(out).toContain('<button>Swap</button>')
  })

  it('should canonicalize coingecko logo src to /web mirror paths', () => {
    const raw =
      '<img src="https://assets.coingecko.com/coins/images/279/large/ethereum.png?1595348880" />'
    const out = normalizeTamaguiWebDomSnapshotString(raw)
    expect(out).toContain('src="/web/assets.coingecko.com/coins/images/279/large/ethereum.png"')
    expect(out).not.toContain('https://assets.coingecko.com')
  })

  it('should leave already-mirrored logo src unchanged aside from query strip', () => {
    const raw = '<img src="/web/assets.coingecko.com/coins/images/1/large/x.png?v=1" />'
    const out = normalizeTamaguiWebDomSnapshotString(raw)
    expect(out).toContain('src="/web/assets.coingecko.com/coins/images/1/large/x.png"')
  })
})

describe('tamaguiWebDomSnapshotSerializer', () => {
  it('should claim snapshots with Tamagui Web markers', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- shared CJS serializer
    const impl = require('../../../../config/jest-presets/jest/tamaguiWebDomSnapshotSerializer.cjs') as {
      tamaguiWebDomSnapshotSerializer: NewPlugin
    }
    const { tamaguiWebDomSnapshotSerializer: p } = impl
    expect(p.test('<div class="css-view-g5y9jx"></div>')).toBe(true)
    expect(p.test('<button class="is_Button"></button>')).toBe(true)
    expect(p.test('plain')).toBe(false)
  })

  it('should serialize with full normalization pipeline', () => {
    const raw = `<div id="x-:r1:" class="css-view-g5y9jx is_Button _fontSize-f-size-micr111 _fontWeight-f-weight-bo3548 _pt-t-space-spa999" style="border-top-color: rgba(0,0,0,0.00);" />`
    const out = serializeTamaguiWeb(raw)
    expect(out).toContain('[react-use-id]')
    expect(out).toContain('[rnw-view]')
    expect(out).toContain('transparent')
    expect(out).toContain('[tamagui-f-token]')
    expect(out).toContain('-t-space-spa[tamagui-token-hash]')
    expect(out).not.toContain('micr111')
    expect(out).not.toContain('spa999')
  })
})

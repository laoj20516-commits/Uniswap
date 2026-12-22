import {
  omitNullIconColorForSvg,
  omitWebNonDomKeysForSvg,
  sanitizeTamaguiPropsForSvg,
  type SvgTouchResponderKeys,
} from 'ui/src/components/factories/createIconSvgShared'

describe('omitWebNonDomKeysForSvg', () => {
  const responderKeys: SvgTouchResponderKeys = {
    onStartShouldSetResponder: () => true,
    onStartShouldSetResponderCapture: () => true,
    onMoveShouldSetResponder: () => true,
    onMoveShouldSetResponderCapture: () => true,
    onResponderGrant: jest.fn(),
    onResponderMove: jest.fn(),
    onResponderRelease: jest.fn(),
    onResponderTerminate: jest.fn(),
    onResponderTerminationRequest: jest.fn(),
  }

  it('should strip responder keys when isWebOverride is true', () => {
    const input = { width: 12, ...responderKeys, foo: 'bar' }
    const out = omitWebNonDomKeysForSvg(input, true)
    expect(out).toEqual({ width: 12, foo: 'bar' })
    expect(out).not.toHaveProperty('onResponderGrant')
  })

  it('should preserve responder keys when isWebOverride is false', () => {
    const input = { width: 12, ...responderKeys }
    const out = omitWebNonDomKeysForSvg(input, false)
    expect(out).toEqual(input)
  })

  it('should map onPress to onClick on web', () => {
    const onPress = jest.fn()
    const out = omitWebNonDomKeysForSvg({ width: 12, onPress }, true) as {
      width: number
      onClick?: () => void
    }
    expect(out.width).toBe(12)
    expect(out.onClick).toBe(onPress)
  })
})

describe('omitNullIconColorForSvg', () => {
  it('should remove color when it is null', () => {
    const out = omitNullIconColorForSvg({ color: null, width: 1 })
    expect(out).toEqual({ width: 1 })
    expect(out).not.toHaveProperty('color')
  })

  it('should preserve color when it is a palette value', () => {
    const out = omitNullIconColorForSvg({ color: '$color.brand', width: 2 })
    expect(out).toEqual({ color: '$color.brand', width: 2 })
  })

  it('should preserve undefined color as explicit undefined', () => {
    const out = omitNullIconColorForSvg({ color: undefined, width: 3 })
    expect(out).toEqual({ color: undefined, width: 3 })
  })
})

describe('sanitizeTamaguiPropsForSvg', () => {
  it('should remove Tamagui mask token so props are compatible with react-native-svg Svg', () => {
    const out = sanitizeTamaguiPropsForSvg({ mask: 0 as const, width: 8, fill: 'red' })
    expect(out).toEqual({ width: 8, fill: 'red' })
    expect(out).not.toHaveProperty('mask')
  })

  it('should preserve other keys when mask is absent', () => {
    const out = sanitizeTamaguiPropsForSvg({ width: 1 })
    expect(out).toEqual({ width: 1 })
  })

  it('should drop pointerEvents unset (Tamagui) so SvgProps union matches', () => {
    const out = sanitizeTamaguiPropsForSvg({ pointerEvents: 'unset', width: 2 })
    expect(out).toEqual({ width: 2 })
    expect(out).not.toHaveProperty('pointerEvents')
  })

  it('should keep pointerEvents when not unset', () => {
    const out = sanitizeTamaguiPropsForSvg({ pointerEvents: 'none', width: 3 })
    expect(out).toEqual({ pointerEvents: 'none', width: 3 })
  })
})

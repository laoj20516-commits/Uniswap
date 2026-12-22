import type { ViewProps } from 'react-native'
import { isWeb } from 'tamagui'
import type { IconSvgColor, IconSvgColorPalette } from 'ui/src/components/factories/iconSvgTypes'

/** RN responder fields from `ViewProps` — must not reach DOM `<svg>` on web when using `onPress` on icons. */
export type SvgTouchResponderKeys = Pick<
  ViewProps,
  | 'onStartShouldSetResponder'
  | 'onStartShouldSetResponderCapture'
  | 'onMoveShouldSetResponder'
  | 'onMoveShouldSetResponderCapture'
  | 'onResponderGrant'
  | 'onResponderMove'
  | 'onResponderRelease'
  | 'onResponderTerminate'
  | 'onResponderTerminationRequest'
>
export type SvgPressKey = {
  onPress?: ((event: unknown) => void) | undefined
}
type SvgWebNonDomKeys = keyof SvgTouchResponderKeys | keyof SvgPressKey

/**
 * Strips RN responder props before they reach DOM `<svg>` on web.
 * @param isWebOverride — pass explicitly in unit tests (avoid mocking `tamagui` `isWeb`).
 */
export function omitWebNonDomKeysForSvg<P extends object>(
  p: P,
  isWebOverride?: boolean,
): Omit<P, SvgWebNonDomKeys> {
  const web = isWebOverride ?? isWeb
  if (!web) {
    return p
  }
  const {
    onPress,
    onStartShouldSetResponder: _a,
    onStartShouldSetResponderCapture: _b,
    onMoveShouldSetResponder: _c,
    onMoveShouldSetResponderCapture: _d,
    onResponderGrant: _e,
    onResponderMove: _f,
    onResponderRelease: _g,
    onResponderTerminate: _h,
    onResponderTerminationRequest: _i,
    ...rest
  } = p as P & Partial<SvgTouchResponderKeys & SvgPressKey>
  /* `void` marks bindings used so @typescript-eslint/no-unused-vars passes; omit keys via destructuring. */
  /* eslint-disable no-void */
  void _a
  void _b
  void _c
  void _d
  void _e
  void _f
  void _g
  void _h
  void _i
  /* eslint-enable no-void */
  // On web, passing `onPress` to `react-native-svg` can lead to generated `onResponder*`
  // props reaching DOM `<svg>` and triggering React unknown-prop warnings.
  if (typeof onPress === 'function') {
    return { ...rest, onClick: onPress } as Omit<P, SvgWebNonDomKeys>
  }
  return rest as Omit<P, SvgWebNonDomKeys>
}

/**
 * Tamagui `usePropsAndStyle` can emit keys that **share names** with `react-native-svg` `Svg` props but have
 * incompatible types, e.g.:
 * - `mask` — Tamagui tokens / `Mask<…>` vs SVG `mask="url(#id)"`
 * - `pointerEvents` — Tamagui includes `"unset"`; `SvgProps` does not
 *
 * Strip / normalize before spreading onto `<Svg>` (see `CreateIconGetIconProps` in `createIcon.tsx`).
 */
export const TAMAGUI_SVG_ATTRIBUTE_NAME_COLLISIONS = ['mask'] as const
export type TamaguiSvgAttributeNameCollision =
  (typeof TAMAGUI_SVG_ATTRIBUTE_NAME_COLLISIONS)[number]

export function sanitizeTamaguiPropsForSvg<P extends Record<string, unknown>>(
  p: P,
): Omit<P, TamaguiSvgAttributeNameCollision> & Record<string, unknown> {
  const copy = { ...p }
  for (const key of TAMAGUI_SVG_ATTRIBUTE_NAME_COLLISIONS) {
    delete copy[key]
  }
  if (copy.pointerEvents === 'unset') {
    delete copy.pointerEvents
  }
  return copy as Omit<P, TamaguiSvgAttributeNameCollision> & Record<string, unknown>
}

/**
 * `react-native-svg` types `color` as `ColorValue` (no `null`). Drop explicit `null` before spreading onto `<Svg>`.
 */
export function omitNullIconColorForSvg<P extends { color?: IconSvgColor | undefined }>(
  p: P,
): Omit<P, 'color'> & { color?: IconSvgColorPalette | undefined } {
  const { color, ...rest } = p
  if (color === null) {
    return rest
  }
  return { ...rest, color }
}

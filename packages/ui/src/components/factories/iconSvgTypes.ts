import type { ColorTokens, ThemeKeys } from 'tamagui'
import type { DynamicColor } from 'ui/src/hooks/useSporeColors'

/**
 * Tamagui tokens, theme, dynamic palette — safe to pass through to `react-native-svg` after stripping `null`.
 * `ColorTokens` can include bare `number`, which RN `ColorValue` rejects; exclude it for Svg spreads.
 */
export type IconSvgColorPalette = Exclude<(ColorTokens | ThemeKeys | string) | DynamicColor, number>

/** Public icon API — includes `null` for “inherit / unset”; normalize before spreading onto `<Svg>`. */
export type IconSvgColor = IconSvgColorPalette | null

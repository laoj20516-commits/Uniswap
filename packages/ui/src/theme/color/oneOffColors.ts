/**
 * One-off / special colors that are used in limited contexts and are not part of
 * the formal design system token palette. (MOB-160)
 *
 * Behavioral and palette invariants are locked in `oneOffColors.test.ts`.
 *
 * This module provides:
 * - A dedicated structure for declaring one-off colors
 * - Clear separation from the main color palette
 * - Unified interface for light/dark theme variants
 * - Migration path: values that derive from design tokens reference them explicitly
 *
 * Migration to formal tokens (future candidates):
 * - accentSoft: Could become accent2Strong if design system adds 20% accent variant
 * - blue400: Similar to blueBase (#4981FF) - consider consolidating
 * - shadowBranded: Light already uses accentBranded; dark uses distinct shadow hue
 */

import { DEP_accentColors } from 'ui/src/theme/color/deprecatedAccentColors'
import { opacifyRaw } from 'ui/src/theme/color/utils'

/** Keys for one-off colors - add new entries here when introducing special colors */
export type OneOffColorKey =
  | 'shadowBranded'
  | 'accentSoft'
  | 'blue400'
  | 'backgroundBranded'
  | 'backgroundOverlay'
  | 'accentBranded'
  | 'brandedAccentSoft'
  | 'magentaDark'
  | 'fiatBanner'

/** Theme variant */
export type OneOffThemeVariant = 'light' | 'dark'

/** Map of one-off color values per theme */
export type OneOffColorPalette = Record<OneOffColorKey, string>

/** All one-off keys (for tests and exhaustive palette checks). */
export const ONE_OFF_COLOR_KEYS: readonly OneOffColorKey[] = [
  'shadowBranded',
  'accentSoft',
  'blue400',
  'backgroundBranded',
  'backgroundOverlay',
  'accentBranded',
  'brandedAccentSoft',
  'magentaDark',
  'fiatBanner',
]

/** Base colors needed for deriving one-off values */
const baseColors = {
  white: '#FFFFFF',
  fiatOnRampBanner: '#FB36D0',
}

/**
 * One-off colors for light theme.
 * Prefer referencing design tokens (DEP_accentColors, etc.) where the value aligns.
 */
export const oneOffColorsLight: OneOffColorPalette = {
  shadowBranded: DEP_accentColors.magentaVibrant,
  accentSoft: '#FC72FF33', // 20% opacity magenta
  blue400: '#4C82FB',
  backgroundBranded: '#FCF7FF',
  backgroundOverlay: opacifyRaw(60, baseColors.white),
  accentBranded: DEP_accentColors.magentaVibrant,
  brandedAccentSoft: DEP_accentColors.magenta100,
  magentaDark: opacifyRaw(12, DEP_accentColors.magentaVibrant),
  fiatBanner: baseColors.fiatOnRampBanner,
}

/**
 * One-off colors for dark theme.
 * Dark-specific one-offs (e.g. shadowBranded) use explicit hex when they differ from tokens.
 */
export const oneOffColorsDark: OneOffColorPalette = {
  shadowBranded: '#B60ACF', // Dark theme branded shadow - distinct from accent
  accentSoft: '#FC72FF33', // 20% opacity magenta (same as light)
  blue400: '#4C82FB',
  backgroundBranded: '#100D1C',
  backgroundOverlay: opacifyRaw(10, baseColors.white),
  accentBranded: DEP_accentColors.magentaVibrant,
  brandedAccentSoft: '#46244F', // Dark branded accent soft - Chelsy
  magentaDark: opacifyRaw(12, DEP_accentColors.magentaVibrant),
  fiatBanner: baseColors.fiatOnRampBanner,
}

/**
 * Returns the one-off color value for the given key and theme.
 * Use this when you need programmatic access to one-off colors.
 */
export function getOneOffColor(key: OneOffColorKey, theme: OneOffThemeVariant): string {
  const palette = theme === 'dark' ? oneOffColorsDark : oneOffColorsLight
  return palette[key]
}

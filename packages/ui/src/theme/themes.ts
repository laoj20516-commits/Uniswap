// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { createTokens } from '@tamagui/core'
import { colorsDark, colorsLight } from 'ui/src/theme/color/colors'

// remove $none from theme because it causes issues where $none tokens always resolve to transparent color
// even if they are technically a gap or other space/size property
// tamagui could make this so that themes only apply to color based properties, but would need a release
const { none: darkTransparent, ...tamaguiColorsDark } = colorsDark
const { none: lightTransparent, ...tamaguiColorsLight } = colorsLight

// Pre-tokenize theme colors so Tamagui doesn't have to convert raw values at runtime
// Cast to Tamagui's expected theme value type (string | number | Variable)
type ThemeTokenValue = string | number | import('@tamagui/core').Variable
const lightColorTokens = createTokens({ color: tamaguiColorsLight }).color as Record<
  string,
  ThemeTokenValue
>
const darkColorTokens = createTokens({ color: tamaguiColorsDark }).color as Record<
  string,
  ThemeTokenValue
>

const light = {
  id: 'light',
  displayName: 'light',
  // Uniswap Design System (tokenized for less runtime conversion)
  ...lightColorTokens,
  transparent: lightTransparent,

  // Tamagui Theme
  // Tamagui components expect the following
  background: lightColorTokens.surface1,
  backgroundHover: lightColorTokens.surface2,
  backgroundPress: lightColorTokens.surface2,
  backgroundFocus: lightColorTokens.surface2,
  borderColor: colorsLight.none,
  borderColorHover: colorsLight.none,
  borderColorFocus: colorsLight.none,
  outlineColor: colorsLight.none,
  color: lightColorTokens.neutral1,
  colorHover: lightColorTokens.accent1,
  colorPress: lightColorTokens.accent1,
  colorFocus: lightColorTokens.accent1,
  shadowColor: 'rgba(0,0,0,0.15)',
  shadowColorHover: 'rgba(0,0,0,0.2)',
}

type BaseTheme = typeof light

const dark: BaseTheme = {
  id: 'dark',
  displayName: 'dark',
  ...darkColorTokens,
  transparent: darkTransparent,
  background: darkColorTokens.surface1,
  backgroundHover: darkColorTokens.surface2,
  backgroundPress: darkColorTokens.surface2,
  backgroundFocus: darkColorTokens.surface2,
  borderColor: colorsDark.none,
  borderColorHover: colorsDark.none,
  borderColorFocus: colorsDark.none,
  outlineColor: colorsDark.none,
  color: darkColorTokens.neutral1,
  colorHover: darkColorTokens.accent1,
  colorPress: darkColorTokens.accent1,
  colorFocus: darkColorTokens.accent1,
  shadowColor: 'rgba(0,0,0,0.4)',
  shadowColorHover: 'rgba(0,0,0,0.5)',
}

// combine and narrow theme types before exporting
const allThemes = {
  dark,
  light,
}

type ThemeName = keyof typeof allThemes
type Themes = {
  [key in ThemeName]: BaseTheme
}

export const themes: Themes = allThemes

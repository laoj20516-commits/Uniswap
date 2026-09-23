/**
 * MOB-2417: logoless token placeholder palettes — built from `accentColors` + `logolessOnlyAccents`.
 * Kept out of `colors.ts` to satisfy `max-lines`.
 */

export const logolessOnlyAccents = {
  orangeLogolessFg: '#FF7715',
  orangeLogolessDarkBg: '#2E0805',
  yellowLogolessLightBg: '#FFFCF2',
  greenLogolessFg: '#2FBA61',
  cyanLogolessFg: '#2ABDFF',
  blueLogolessFg: '#3271FF',
} as const

/** Subset of `accentColors` required for logoless scheme rows. */
export type AccentForLogolessSchemes = {
  pinkBase: string
  pinkLight: string
  pinkDark: string
  redLight: string
  yellowBase: string
  yellowVibrant: string
  yellowDark: string
  greenLight: string
  greenDark: string
  turquoiseBase: string
  turquoiseLight: string
  turquoiseVibrant: string
  turquoiseDark: string
  cyanLight: string
  cyanDark: string
  blueLight: string
  blueDark: string
  purpleBase: string
  purpleLight: string
  purpleDark: string
}

type LogolessModePair = {
  light: { foreground: string; background: string }
  dark: { foreground: string; background: string }
}

export const LOGOLESS_COLOR_SCHEME_KEYS = [
  'PINK',
  'ORANGE',
  'YELLOW',
  'GREEN',
  'TURQUOISE',
  'CYAN',
  'BLUE',
  'PURPLE',
] as const

export type LogolessColorSchemeKey = (typeof LOGOLESS_COLOR_SCHEME_KEYS)[number]

export function buildLogolessColorSchemes(
  accentColors: AccentForLogolessSchemes,
): Readonly<Record<LogolessColorSchemeKey, Readonly<LogolessModePair>>> {
  const L = logolessOnlyAccents
  const a = accentColors
  return {
    PINK: {
      light: { foreground: a.pinkBase, background: a.pinkLight },
      dark: { foreground: a.pinkBase, background: a.pinkDark },
    },
    ORANGE: {
      light: { foreground: L.orangeLogolessFg, background: a.redLight },
      dark: { foreground: L.orangeLogolessFg, background: L.orangeLogolessDarkBg },
    },
    YELLOW: {
      light: { foreground: a.yellowBase, background: L.yellowLogolessLightBg },
      dark: { foreground: a.yellowVibrant, background: a.yellowDark },
    },
    GREEN: {
      light: { foreground: L.greenLogolessFg, background: a.greenLight },
      dark: { foreground: L.greenLogolessFg, background: a.greenDark },
    },
    TURQUOISE: {
      light: { foreground: a.turquoiseBase, background: a.turquoiseLight },
      dark: { foreground: a.turquoiseVibrant, background: a.turquoiseDark },
    },
    CYAN: {
      light: { foreground: L.cyanLogolessFg, background: a.cyanLight },
      dark: { foreground: L.cyanLogolessFg, background: a.cyanDark },
    },
    BLUE: {
      light: { foreground: L.blueLogolessFg, background: a.blueLight },
      dark: { foreground: L.blueLogolessFg, background: a.blueDark },
    },
    PURPLE: {
      light: { foreground: a.purpleBase, background: a.purpleLight },
      dark: { foreground: a.purpleBase, background: a.purpleDark },
    },
  } as const satisfies Record<LogolessColorSchemeKey, LogolessModePair>
}

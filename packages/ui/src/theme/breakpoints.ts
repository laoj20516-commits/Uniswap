export const breakpoints = {
  xxs: 360,
  xs: 380,
  sm: 450,
  md: 640,
  lg: 768,
  xl: 1024,
  xxl: 1280,
  xxxl: 1536,
}

export const heightBreakpoints = {
  short: 736,
  midHeight: 800,
}

/**
 * Legacy web-only `max-width` thresholds for styled-components (`theme.deprecated_mediaWidth.*`).
 * Intentionally **not** the same numbers as `breakpoints` (Tamagui / `useMedia`); kept for strict
 * visual parity with historical CSS. New code should use `breakpoints` + `media` / `$md` instead.
 */
export const deprecatedStyledComponentsMediaMaxWidthPx = {
  upToExtraSmall: 500,
  upToSmall: 720,
  upToMedium: 960,
  upToLarge: 1280,
} as const

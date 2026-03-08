/**
 * Spore design system shadow tokens.
 * Single source of truth for shadow styles (short, medium, etc.) per theme (light/dark)
 * and per platform (web: boxShadow string, native: shadowColor/Offset/Radius).
 * Use via useSporeShadows() or useShadowPropsShort/useShadowPropsMedium.
 */

export type SporeShadowNative = {
  shadowColor: string
  shadowOffset: { width: number; height: number }
  shadowRadius: number
}

export type SporeShadowToken = {
  web: string
  native: SporeShadowNative
}

export type SporeShadowTheme = {
  short: SporeShadowToken
  medium: SporeShadowToken
}

/** Light theme shadow tokens (matches previous useShadowProps* values). */
export const sporeShadowLight: SporeShadowTheme = {
  short: {
    web: '0px 1px 6px 2px rgba(0, 0, 0, 0.03), 0px 1px 2px 0px rgba(0, 0, 0, 0.02)',
    native: {
      shadowColor: 'rgba(0, 0, 0, 0.02)',
      shadowOffset: { width: 0, height: 1 },
      shadowRadius: 6,
    },
  },
  medium: {
    web: '0px 6px 12px -3px rgba(19, 19, 19, 0.04), 0px 2px 5px -2px rgba(19, 19, 19, 0.03)',
    native: {
      shadowColor: 'rgba(19, 19, 19, 0.04)',
      shadowOffset: { width: 0, height: 6 },
      shadowRadius: 12,
    },
  },
}

/** Dark theme shadow tokens (matches previous useShadowProps* values). */
export const sporeShadowDark: SporeShadowTheme = {
  short: {
    web: '0px 1px 3px 0px rgba(0, 0, 0, 0.12), 0px 1px 2px 0px rgba(0, 0, 0, 0.24)',
    native: {
      shadowColor: 'rgba(0, 0, 0, 0.24)',
      shadowOffset: { width: 0, height: 1 },
      shadowRadius: 6,
    },
  },
  medium: {
    web: '0px 10px 15px -3px rgba(19, 19, 19, 0.54), 0px 4px 6px -2px rgba(19, 19, 19, 0.40)',
    native: {
      shadowColor: 'rgba(19, 19, 19, 0.04)',
      shadowOffset: { width: 0, height: 6 },
      shadowRadius: 12,
    },
  },
}

export const sporeShadowThemes = {
  light: sporeShadowLight,
  dark: sporeShadowDark,
} as const

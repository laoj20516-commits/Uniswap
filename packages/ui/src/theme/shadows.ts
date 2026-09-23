import { FlexProps } from 'ui/src/components/layout'
import { useIsDarkMode } from 'ui/src/hooks/useIsDarkMode'
import type { SporeShadowToken } from 'ui/src/theme/sporeShadowTokens'
import { sporeShadowThemes } from 'ui/src/theme/sporeShadowTokens'
import { isInterface, isWeb } from 'utilities/src/platform'

export {
  sporeShadowDark,
  sporeShadowLight,
  sporeShadowThemes,
} from 'ui/src/theme/sporeShadowTokens'
export type {
  SporeShadowNative,
  SporeShadowTheme,
  SporeShadowToken,
} from 'ui/src/theme/sporeShadowTokens'

export type ShadowProps = Pick<
  FlexProps,
  'shadowColor' | 'shadowOffset' | 'shadowRadius' | '$platform-web'
>

function tokenToShadowProps(token: SporeShadowToken): ShadowProps {
  return (
    isInterface || isWeb
      ? {
          '$platform-web': {
            boxShadow: token.web,
          },
        }
      : {
          shadowColor: token.native.shadowColor,
          shadowOffset: token.native.shadowOffset,
          shadowRadius: token.native.shadowRadius,
        }
  ) as ShadowProps
}

export type SporeShadows = {
  short: ShadowProps
  medium: ShadowProps
}

/**
 * Spore design system shadow API.
 * Returns theme-aware shadow props (short, medium) for use on Flex/View.
 * Use this or the convenience hooks useShadowPropsShort/useShadowPropsMedium.
 */
export function useSporeShadows(): SporeShadows {
  const isDarkMode = useIsDarkMode()
  const theme = isDarkMode ? sporeShadowThemes.dark : sporeShadowThemes.light
  return {
    short: tokenToShadowProps(theme.short),
    medium: tokenToShadowProps(theme.medium),
  }
}

export function useShadowPropsShort(): ShadowProps {
  return useSporeShadows().short
}

export function useShadowPropsMedium(): ShadowProps {
  return useSporeShadows().medium
}

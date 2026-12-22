import { matchMedia } from '@tamagui/react-native-media-driver'
import { setupMatchMedia } from '@tamagui/web'
import { breakpoints, heightBreakpoints } from 'ui/src/theme'

// `createMedia` is deprecated: keep the same side effect (register matchMedia) and pass a plain object to `createTamagui`.
setupMatchMedia(matchMedia)

/** Tamagui `media` map; shape and key order are covered by `media.test.ts`. */
export const media = {
  // the order here is important: least strong to most
  xxxl: { maxWidth: breakpoints.xxxl },
  xxl: { maxWidth: breakpoints.xxl },
  xl: { maxWidth: breakpoints.xl },
  lg: { maxWidth: breakpoints.lg },
  md: { maxWidth: breakpoints.md },
  sm: { maxWidth: breakpoints.sm },
  xs: { maxWidth: breakpoints.xs },
  xxs: { maxWidth: breakpoints.xxs },
  short: { maxHeight: heightBreakpoints.short },
  midHeight: { maxHeight: heightBreakpoints.midHeight },
}

import { LayoutAnimation, UIManager } from 'react-native'
import { LayoutAnimationOptions } from 'ui/src/animations/layout/types'
import { isAndroid } from 'utilities/src/platform'

const DEFAULT_OPTIONS: Required<LayoutAnimationOptions> = {
  preset: 'easeInEaseOut',
  shouldSkip: false,
}

// Required on Android for LayoutAnimation.configureNext to take effect (RN 0.76+).
// https://reactnative.dev/docs/layoutanimation
export function enableAndroidLayoutAnimationExperimental(): void {
  if (!isAndroid) {
    return
  }
  UIManager.setLayoutAnimationEnabledExperimental?.(true)
}

enableAndroidLayoutAnimationExperimental()

export function easeInEaseOutLayoutAnimation(options?: LayoutAnimationOptions): void {
  const mergedOptions = options ? { ...DEFAULT_OPTIONS, ...options } : DEFAULT_OPTIONS

  if (mergedOptions?.shouldSkip) {
    return
  }

  LayoutAnimation.configureNext(LayoutAnimation.Presets[mergedOptions.preset])
}

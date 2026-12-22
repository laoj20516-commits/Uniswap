import type { ComponentType } from 'react'
import type { ScrollViewProps } from 'react-native'

/**
 * Webpack/CJS default interop for `react-native-reanimated`: consumers may see
 * `import * as R` with `R.default.ScrollView` instead of `R.ScrollView`, or a default
 * import that is itself wrapped as `{ default: Animated }`.
 *
 * Jest maps the package to `config/jest-presets/jest/jest-react-native-reanimated-shim.cjs`,
 * which exposes the same `__esModule` + `default` + named export shape. Use this helper in
 * app code instead of ad-hoc default-interop casts (see `ActionSheetDropdown`).
 */
export type ReanimatedModuleWithOptionalDefault<T extends object> = T & {
  default?: T
}

/** Accepts `import *`, default import, or webpack double-wrapped `{ default: T }`. */
export function resolveReanimatedModule<T extends object>(reanimatedModule: object): T {
  const mod = reanimatedModule as ReanimatedModuleWithOptionalDefault<T>
  if (mod.default !== undefined) {
    return mod.default
  }
  return reanimatedModule as T
}

type ReanimatedScrollHost = {
  ScrollView?: ComponentType<ScrollViewProps>
}

/**
 * Returns `ScrollView` from the resolved reanimated namespace (default or `import *`).
 * Throws if missing — same contract as the Jest reanimated shim's `default.ScrollView`.
 */
export function getReanimatedScrollViewComponent(
  reanimatedModule: object,
): ComponentType<ScrollViewProps> {
  const core = resolveReanimatedModule<ReanimatedScrollHost>(reanimatedModule)
  const ScrollView = core.ScrollView
  if (!ScrollView) {
    throw new Error(
      'getReanimatedScrollViewComponent: react-native-reanimated must expose ScrollView (see jest-react-native-reanimated-shim.cjs).',
    )
  }
  // Animated ScrollView props are a superset of RN ScrollView at runtime.
  return ScrollView as ComponentType<ScrollViewProps>
}

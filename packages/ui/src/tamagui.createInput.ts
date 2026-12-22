import type { CreateTamaguiProps, InferTamaguiConfig } from '@tamagui/web'
import { createTamagui } from 'tamagui'
import { testTamaguiAnimationDriver } from 'ui/src/test/testTamaguiAnimationDriver'
import { animations } from 'ui/src/theme/animations'
import { configWithoutAnimations } from 'ui/src/theme/config'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

// Drop package `settings` so we can apply the shared web/ui block below (differs on `allowedStyleValues`).
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- `settings` intentionally discarded
const { settings, ...configBaseWithoutSettings } = configWithoutAnimations

const animationsForRuntime =
  isUnitTestRuntime() && process.env.UI_JEST_USE_NOOP_TAMAGUI_ANIMATIONS === '1'
    ? testTamaguiAnimationDriver
    : animations

/**
 * Single `createTamagui` input for `apps/web` and `packages/ui`.
 *
 * Matches legacy `apps/web/src/tamagui.config.ts`: omits package default
 * `allowedStyleValues` so web CSS strings (e.g. `1rem`) stay usable; keeps the
 * same tokens/themes/fonts/media as `configWithoutAnimations`.
 */
export const tamaguiCreateInput = {
  ...configBaseWithoutSettings,
  animations: animationsForRuntime,
  settings: {
    autocompleteSpecificTokens: 'except-special' as const,
    shouldAddPrefersColorThemes: true,
    themeClassNameOnRoot: true,
    disableSSR: true,
    onlyAllowShorthands: true,
    fastSchemeChange: true,
  },
} satisfies CreateTamaguiProps

export type SharedTamaguiConfig = InferTamaguiConfig<typeof tamaguiCreateInput>

/**
 * `@tamagui/web` assigns `globalThis.__tamaguiConfig` in `createTamagui` (test dedupe path).
 * Declare it here so reads use the same type as {@link SharedTamaguiConfig} (TS global augmentation).
 *
 * @see https://www.typescriptlang.org/docs/handbook/release-notes/typescript-1-8.html#augmenting-globalmodule-scope-from-modules
 */
declare global {
  // `var` is required for global-scope augmentation (not `let`/`const`).
  // eslint-disable-next-line no-var -- TS global augmentation pattern
  var __tamaguiConfig: SharedTamaguiConfig | undefined
}

function readGlobalTamaguiConfig(): SharedTamaguiConfig | undefined {
  return globalThis.__tamaguiConfig
}

let resolvedSingleton: SharedTamaguiConfig | undefined

/**
 * One resolved config for web + `ui` package: reuses `globalThis.__tamaguiConfig`
 * in Jest (whichever entry initialized first) and memoizes in non-test.
 */
export function getOrCreateSharedTamagui(): SharedTamaguiConfig {
  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') {
    const fromGlobal = readGlobalTamaguiConfig()
    if (fromGlobal != null) {
      return fromGlobal
    }
  }
  if (resolvedSingleton != null) {
    return resolvedSingleton
  }
  resolvedSingleton = createTamagui(tamaguiCreateInput)
  return resolvedSingleton
}

import { createTamagui } from 'tamagui'
import { animations } from 'ui/src/theme/animations'
import { configWithoutAnimations } from 'ui/src/theme/config'

export type { TamaguiGroupNames } from 'ui/src/theme/config'

export const config = createTamagui({
  animations,
  ...configWithoutAnimations,
})

export default config

/** Shared Tamagui typings for packages that consume `ui` (RN / shared bundle). Web uses `apps/web/src/tamagui.config.ts` + `@tamagui/core`. */
type TamaguiConf = typeof config

declare module 'tamagui' {
  interface TamaguiCustomConfig extends TamaguiConf {
    /** Satisfies `no-empty-object-type` vs bare `extends TamaguiConf` in some ESLint setups. */
    readonly __tamaguiConfigBrand?: true
  }

  interface TypeOverride {
    groupNames(): import('./theme/config').TamaguiGroupNames
  }
}

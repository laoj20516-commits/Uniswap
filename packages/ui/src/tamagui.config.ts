import { getOrCreateSharedTamagui, type SharedTamaguiConfig } from 'ui/src/tamagui.createInput'

export type { TamaguiGroupNames } from 'ui/src/theme/config'

/** @deprecated Use {@link SharedTamaguiConfig} from `ui/src/tamagui.createInput`. */
export type { SharedTamaguiConfig as UiTamaguiConfig } from 'ui/src/tamagui.createInput'

export const config: SharedTamaguiConfig = getOrCreateSharedTamagui()

export default config

/** Shared Tamagui typings for packages that consume `ui` (RN / shared bundle). */
type TamaguiConf = SharedTamaguiConfig

declare module 'tamagui' {
  interface TamaguiCustomConfig extends TamaguiConf {
    /** Satisfies `no-empty-object-type` vs bare `extends TamaguiConf` in some ESLint setups. */
    readonly __tamaguiConfigBrand?: true
  }

  interface TypeOverride {
    groupNames(): import('./theme/config').TamaguiGroupNames
  }
}

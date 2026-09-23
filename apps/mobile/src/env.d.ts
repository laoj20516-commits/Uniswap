import { config, TamaguiGroupNames } from 'ui/src/tamagui.config'

type Conf = typeof config

declare module 'tamagui' {
  // Tamagui requires interface augmentation so app config types merge into the package.
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-empty-interface
  interface TamaguiCustomConfig extends Conf {}

  interface TypeOverride {
    groupNames(): TamaguiGroupNames
  }
}

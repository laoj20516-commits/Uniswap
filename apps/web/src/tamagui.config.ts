import { getOrCreateSharedTamagui } from 'ui/src/tamagui.createInput'
import type { TamaguiGroupNames } from 'ui/src/theme/config'

const config = getOrCreateSharedTamagui()

type Conf = typeof config

declare module '@tamagui/core' {
  // eslint-disable-next-line @typescript-eslint/no-empty-interface
  interface TamaguiCustomConfig extends Conf {}

  interface TypeOverride {
    groupNames(): TamaguiGroupNames
  }
}

export default config

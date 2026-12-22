// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../index.d.ts" />
import { config } from 'ui/src/tamagui.config'

type Conf = typeof config

declare module 'tamagui' {
  // Module augmentation: empty body is intentional (merges with Conf).
  /* eslint-disable @typescript-eslint/no-empty-interface, @typescript-eslint/no-empty-object-type */
  interface TamaguiCustomConfig extends Conf {}
  /* eslint-enable @typescript-eslint/no-empty-interface, @typescript-eslint/no-empty-object-type */

  interface TypeOverride {
    groupNames(): 'item' | 'card'
  }
}

import { animations as productionAnimationDriver } from 'ui/src/theme/animations'

/**
 * Jest-only Tamagui animation driver: keeps preset keys / helpers but replaces
 * `useAnimations` with a synchronous no-op so RN spring ticks do not schedule
 * `Animated(View)` updates outside React `act`.
 */
export const testTamaguiAnimationDriver = {
  ...productionAnimationDriver,
  useAnimations: (): { style: Record<string, unknown> } => ({ style: {} }),
}

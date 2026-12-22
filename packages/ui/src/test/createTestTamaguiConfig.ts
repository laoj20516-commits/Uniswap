import { getOrCreateSharedTamagui, type SharedTamaguiConfig } from 'ui/src/tamagui.createInput'

/**
 * Shared Tamagui config for UI package tests. Reuses the singleton from
 * {@link getOrCreateSharedTamagui} (test runtimes already swap in
 * {@link testTamaguiAnimationDriver} via `tamaguiCreateInput`).
 */
export function getSharedTestTamaguiConfig(): SharedTamaguiConfig {
  return getOrCreateSharedTamagui()
}

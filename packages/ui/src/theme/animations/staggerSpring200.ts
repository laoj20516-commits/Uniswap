import type { AnimationProp } from '@tamagui/web'

/** Spring parameters registered as `staggerSpring200` on the Tamagui animation driver (WALL-6098). */
export const STAGGER_SPRING_200_SPRING_CONFIG = {
  type: 'spring' as const,
  damping: 30,
  stiffness: 150,
  mass: 1,
}

/**
 * WALL-6098: Single registered spring (`staggerSpring200` in `theme/animations/index.ts`) +
 * Invariants: `staggerSpring200.test.ts`.
 *
 * Tamagui tuple `animation={[name, { delay }]}` — merged at runtime by the configured Tamagui animation driver.
 *
 * Tuple `delay` (and other scalar Moti transition fields) are typed via Yarn patch on `@tamagui/web`
 * (`.yarn/patches/@tamagui-web-npm-1.125.17-51d5261cab.patch`: `AnimationProp` tuple config allows
 * `number | boolean`). Drop that hunk if Tamagui upstream matches this.
 */
export const STAGGER_SPRING_200_ANIMATION_NAME = 'staggerSpring200' as const

/** Stagger steps (ms). Single source for delay values and typing. */
export const STAGGER_200MS_DELAYS = [1, 40, 80, 120, 160, 200, 240] as const

export type Stagger200MsDelayMs = (typeof STAGGER_200MS_DELAYS)[number]

/** Documented tuple shape for this stagger helper. */
export type StaggerSpring200AnimationTuple = [
  typeof STAGGER_SPRING_200_ANIMATION_NAME,
  { delay: Stagger200MsDelayMs },
]

/**
 * Staggered entrance delay by list index (same ordering as the old `200msDelayed*ms` keys).
 */
export function get200MsAnimationDelayFromIndex(index: number): AnimationProp {
  const delay = STAGGER_200MS_DELAYS[index] ?? STAGGER_200MS_DELAYS[0]
  return [STAGGER_SPRING_200_ANIMATION_NAME, { delay }]
}

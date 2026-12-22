import { createAnimations } from '@tamagui/animations-react-native'
import { Easing } from 'react-native'
import { STAGGER_SPRING_200_SPRING_CONFIG } from 'ui/src/theme/animations/staggerSpring200'

/**
 * Web + native: `@tamagui/animations-react-native` drives `Animated` from react-native-web / RN.
 * This avoids `@tamagui/animations-moti` on web, where CSS-style `transform` strings do not satisfy
 * Moti's array transform contract (`[moti]: Invalid transform value. Needs to be an array.`).
 */
export const animations = createAnimations({
  '100ms': {
    type: 'timing',
    duration: 100,
  },
  '125ms': {
    type: 'timing',
    duration: 125,
    easing: Easing.inOut(Easing.quad),
  },
  '125msDelayed': {
    type: 'timing',
    duration: 125,
    easing: Easing.inOut(Easing.quad),
    delay: 250,
  },
  '125msDelayedLong': {
    type: 'timing',
    duration: 125,
    easing: Easing.inOut(Easing.quad),
    delay: 2000,
  },
  '200ms': {
    type: 'timing',
    duration: 200,
  },
  /** Base spring for `animation={['staggerSpring200', { delay }]}` (WALL-6098). */
  staggerSpring200: STAGGER_SPRING_200_SPRING_CONFIG,
  '300ms': {
    type: 'timing',
    duration: 300,
  },
  '80ms-ease-in-out': {
    type: 'timing',
    duration: 80,
    easing: Easing.inOut(Easing.quad),
  },
  stiff: {
    type: 'spring',
    mass: 1,
    damping: 200,
    stiffness: 400,
  },
  bouncy: {
    type: 'spring',
    damping: 10,
    mass: 0.9,
    stiffness: 100,
  },
  semiBouncy: {
    type: 'spring',
    damping: 12,
    mass: 0.7,
    stiffness: 100,
  },
  lazy: {
    type: 'spring',
    damping: 20,
    stiffness: 60,
  },
  quick: {
    type: 'spring',
    damping: 20,
    mass: 1.2,
    stiffness: 250,
  },
  quicker: {
    type: 'spring',
    damping: 18,
    mass: 0.9,
    stiffness: 390,
  },
  // Same as quicker but with delay: 70. Prefer `animation={['quicker', { delay: 70 }]}` when call sites are updated.
  quickishDelayed: {
    type: 'spring',
    damping: 18,
    mass: 0.9,
    stiffness: 200,
    delay: 70,
  },
  fast: {
    type: 'spring',
    damping: 75,
    stiffness: 1000,
    mass: 1,
  },
  fastHeavy: {
    type: 'spring',
    damping: 75,
    stiffness: 1000,
    mass: 1.4,
  },
  fastExit: {
    type: 'spring',
    damping: 200,
    stiffness: 1250,
    mass: 1,
  },
  fastExitHeavy: {
    type: 'spring',
    damping: 200,
    stiffness: 1250,
    mass: 1.4,
  },
  simple: {
    type: 'timing',
    duration: 80,
  },
})

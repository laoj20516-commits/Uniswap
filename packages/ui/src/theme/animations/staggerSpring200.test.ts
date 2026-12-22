import { animations } from 'ui/src/theme/animations/index'
import {
  STAGGER_200MS_DELAYS,
  STAGGER_SPRING_200_ANIMATION_NAME,
  STAGGER_SPRING_200_SPRING_CONFIG,
  get200MsAnimationDelayFromIndex,
} from 'ui/src/theme/animations/staggerSpring200'

describe('WALL-6098 staggerSpring200', () => {
  describe('theme driver registration', () => {
    it('should register staggerSpring200 on the animation driver with the shared spring config', () => {
      expect(animations.animations.staggerSpring200).toEqual(STAGGER_SPRING_200_SPRING_CONFIG)
    })
  })

  describe('STAGGER_SPRING_200_SPRING_CONFIG', () => {
    it('should use a spring with the documented damping, stiffness, and mass', () => {
      expect(STAGGER_SPRING_200_SPRING_CONFIG).toEqual({
        type: 'spring',
        damping: 30,
        stiffness: 150,
        mass: 1,
      })
    })
  })

  describe('get200MsAnimationDelayFromIndex', () => {
    it('should return tuple animation prop with name and delay from STAGGER_200MS_DELAYS by index', () => {
      expect(get200MsAnimationDelayFromIndex(0)).toEqual([STAGGER_SPRING_200_ANIMATION_NAME, { delay: 1 }])
      expect(get200MsAnimationDelayFromIndex(3)).toEqual([STAGGER_SPRING_200_ANIMATION_NAME, { delay: 120 }])
      expect(get200MsAnimationDelayFromIndex(6)).toEqual([STAGGER_SPRING_200_ANIMATION_NAME, { delay: 240 }])
    })

    it('should fall back to the first delay when index is out of range', () => {
      expect(get200MsAnimationDelayFromIndex(99)).toEqual([STAGGER_SPRING_200_ANIMATION_NAME, { delay: 1 }])
      expect(get200MsAnimationDelayFromIndex(-1)).toEqual([STAGGER_SPRING_200_ANIMATION_NAME, { delay: 1 }])
    })
  })

  describe('STAGGER_200MS_DELAYS', () => {
    it('should expose seven monotonically non-decreasing delay steps (ms)', () => {
      expect(STAGGER_200MS_DELAYS).toEqual([1, 40, 80, 120, 160, 200, 240])
      for (let i = 1; i < STAGGER_200MS_DELAYS.length; i++) {
        expect(STAGGER_200MS_DELAYS[i]).toBeGreaterThanOrEqual(STAGGER_200MS_DELAYS[i - 1]!)
      }
    })
  })
})

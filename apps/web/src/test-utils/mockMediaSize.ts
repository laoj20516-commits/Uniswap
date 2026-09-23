/**
 * Full `UseMediaState` doubles matching production Tamagui `useMedia` (no partial casts).
 *
 * @module test-utils/mockMediaSize
 */
// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import type { UseMediaState } from '@tamagui/core'
import { mocked } from 'test-utils/mocked'
import { useMedia } from 'ui/src/tamagui/useMedia'

const MEDIA_BREAKPOINT_KEYS = [
  'xxs',
  'xs',
  'sm',
  'md',
  'lg',
  'xl',
  'xxl',
  'xxxl',
] as const satisfies ReadonlyArray<keyof UseMediaState>

/** Desktop / default: all breakpoint flags false (matches “above every breakpoint”). */
export function createMockMediaState(overrides: Partial<UseMediaState> = {}): UseMediaState {
  return {
    xxs: false,
    xs: false,
    sm: false,
    md: false,
    lg: false,
    xl: false,
    xxl: false,
    xxxl: false,
    short: false,
    midHeight: false,
    ...overrides,
  }
}

/**
 * Production-aligned media cascade: from `size` upward, breakpoint keys are true
 * (same contract as historical `mockMediaSize`).
 */
export function createMockMediaAtBreakpoint(size: keyof UseMediaState): UseMediaState {
  if (size === 'short' || size === 'midHeight') {
    return createMockMediaState({ [size]: true })
  }
  const mediaState = createMockMediaState()
  const index = MEDIA_BREAKPOINT_KEYS.indexOf(size as (typeof MEDIA_BREAKPOINT_KEYS)[number])
  if (index === -1) {
    return createMockMediaState()
  }
  MEDIA_BREAKPOINT_KEYS.forEach((key, i) => {
    if (i >= index) {
      mediaState[key] = true
    }
  })
  return mediaState
}

export function mockMediaSize(size: keyof UseMediaState): void {
  mocked(useMedia).mockReturnValue(createMockMediaAtBreakpoint(size))
}

export function mockMediaState(state: Partial<UseMediaState>): void {
  mocked(useMedia).mockReturnValue(createMockMediaState(state))
}

export default mockMediaSize

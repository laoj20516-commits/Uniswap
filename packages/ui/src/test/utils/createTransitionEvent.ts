import type { TransitionEvent } from 'react'

/**
 * Minimal `TransitionEvent` stub for modal exit hook tests (jsdom and node test runners).
 */
export function createTransitionEvent(
  propertyName: string,
  targets?: { target: EventTarget; currentTarget: EventTarget },
): TransitionEvent {
  const target = targets?.target ?? {}
  const currentTarget = targets?.currentTarget ?? target
  return {
    propertyName,
    target,
    currentTarget,
  } as TransitionEvent
}

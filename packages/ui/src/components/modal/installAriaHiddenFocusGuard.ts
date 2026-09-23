import { scheduleBlurFocusUnderAriaHiddenAncestor } from 'ui/src/components/modal/blurActiveElementIfUnderAriaHiddenAncestor'

let teardownGuard: (() => void) | null = null

/**
 * Production-safe guard: when any overlay (Tamagui dialog, AccountDrawer, Reown AppKit, etc.)
 * sets `aria-hidden` on page content while focus remains on a swap input, blur trapped focus.
 *
 * Install once at web app bootstrap (`apps/web/src/sideEffects.ts`). Idempotent.
 */
export function installAriaHiddenFocusGuard(): () => void {
  if (typeof document === 'undefined') {
    return () => undefined
  }
  if (teardownGuard) {
    return teardownGuard
  }
  teardownGuard = scheduleBlurFocusUnderAriaHiddenAncestor()
  return teardownGuard
}

/** @internal test-only reset */
export function resetAriaHiddenFocusGuardForTests(): void {
  teardownGuard?.()
  teardownGuard = null
}

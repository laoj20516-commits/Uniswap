import { zIndexes } from 'ui/src/theme'

/**
 * WEB-7196: `Dialog.Portal` must receive an **explicit, finite, sufficiently large** zIndex so it
 * stacks correctly with Adapt / Sheet on web. Tamagui forwards `zIndex={undefined}` into a CSS
 * `z-index: auto` (or skipped style) on the portal host — at that point overlay/content land in
 * the same stacking context as the page header / sticky bars and visually flicker beneath them.
 *
 * This helper consolidates the normalization in one place (see runtime-hardening rule):
 *   - non-number / non-finite (`undefined`, `null`, `NaN`, `'token'`, …) → `fallback`,
 *   - any number `< zIndexes.modalBackdrop` (would not stack above page-level fixed content) → `fallback`,
 *   - otherwise: pass-through.
 *
 * Tests: `normalizeModalPortalZIndex.test.ts` (unit) and
 * `AdaptiveWebModal.integration.web.test.tsx` (lock the portal's runtime z-index).
 */

/** Lowest acceptable z-index for a modal portal: it must stack above `modalBackdrop` / sticky / fixed. */
export const MIN_MODAL_PORTAL_Z_INDEX = zIndexes.modalBackdrop

export const DEFAULT_MODAL_PORTAL_Z_INDEX = zIndexes.modal

export function normalizeModalPortalZIndex(
  maybeZIndex: unknown,
  fallback: number = DEFAULT_MODAL_PORTAL_Z_INDEX,
): number {
  if (typeof maybeZIndex !== 'number' || !Number.isFinite(maybeZIndex)) {
    return fallback
  }
  if (maybeZIndex < MIN_MODAL_PORTAL_Z_INDEX) {
    return fallback
  }
  return maybeZIndex
}

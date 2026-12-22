/**
 * Blur the currently focused element before opening an overlay (modal, sheet, token selector).
 * Prevents Chrome a11y warnings when RemoveScroll / Dialog sets aria-hidden while focus
 * remains on a swap input or token button under the page root.
 *
 * Pair with {@link useBlurFocusUnderAriaHiddenAncestor} and {@link useFocusWhenModalOpens}
 * after the overlay mounts.
 */
export function blurActiveElementBeforeOverlay(): void {
  if (typeof document === 'undefined') {
    return
  }
  const active = document.activeElement
  if (active instanceof HTMLElement && active !== document.body) {
    active.blur()
  }
}

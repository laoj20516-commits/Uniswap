import { useEffect } from 'react'
import { scheduleBlurFocusUnderAriaHiddenAncestor } from 'ui/src/components/modal/blurActiveElementIfUnderAriaHiddenAncestor'

/**
 * Chrome a11y: RemoveScroll / Tamagui Dialog / Sheet.modal may set `aria-hidden` on an ancestor
 * while focus stays on a descendant → "Blocked aria-hidden on an element because its descendant retained focus".
 * Schedule blur (rAF + MutationObserver) so late-applied Sheet/Dialog aria-hidden is still caught.
 *
 * @see AdaptiveWebModalWebBottomSheet.tsx (sheet)
 * @see AdaptiveWebModal.tsx (centered dialog on desktop)
 * @see AccountDrawer (swap amount input under drawer/sheet)
 */
export function useBlurFocusUnderAriaHiddenAncestor(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') {
      return undefined
    }
    return scheduleBlurFocusUnderAriaHiddenAncestor()
  }, [enabled])
}

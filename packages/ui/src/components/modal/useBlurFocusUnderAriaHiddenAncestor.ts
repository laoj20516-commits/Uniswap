import { useEffect } from 'react'
import { blurActiveElementIfUnderAriaHiddenAncestor } from 'ui/src/components/modal/blurActiveElementIfUnderAriaHiddenAncestor'

/**
 * Chrome a11y: RemoveScroll / Tamagui Dialog may set `aria-hidden` on an ancestor while focus
 * stays on a descendant → "Blocked aria-hidden on an element because its descendant retained focus".
 * Blur trapped focus after paint so the browser does not apply aria-hidden incorrectly.
 *
 * @see AdaptiveWebModalWebBottomSheet.tsx (sheet)
 * @see AdaptiveWebModal.tsx (centered dialog on desktop)
 */
export function useBlurFocusUnderAriaHiddenAncestor(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof document === 'undefined') {
      return undefined
    }
    const id = window.setTimeout(() => {
      blurActiveElementIfUnderAriaHiddenAncestor()
    }, 0)
    return (): void => {
      window.clearTimeout(id)
    }
  }, [enabled])
}

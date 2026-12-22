import { type RefObject, useEffect } from 'react'

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function isElementHiddenFromAssistiveTree(el: Element): boolean {
  let node: Element | null = el
  while (node) {
    if (node.getAttribute('aria-hidden') === 'true') {
      return true
    }
    node = node.parentElement
  }
  return false
}

function getFirstFocusableIn(container: HTMLElement): HTMLElement | null {
  if (typeof container.querySelector !== 'function') {
    return null
  }
  return container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)
}

/**
 * When a modal opens, move focus into the modal and blur any focus that remains under aria-hidden.
 * Complements useBlurFocusUnderAriaHiddenAncestor (handles focus trapped under hidden ancestors after open).
 */
export function useFocusWhenModalOpens(
  isOpen: boolean,
  rootRef: RefObject<HTMLElement | null>,
  initialFocusRef?: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      return undefined
    }

    const id = window.requestAnimationFrame(() => {
      const root = rootRef.current
      if (!root || typeof root.querySelector !== 'function') {
        return
      }

      const explicit = initialFocusRef?.current
      const target =
        explicit ?? getFirstFocusableIn(root) ?? root.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)

      if (target && document.activeElement !== target) {
        target.focus({ preventScroll: true })
      }

      const active = document.activeElement
      if (active instanceof HTMLElement && isElementHiddenFromAssistiveTree(active)) {
        active.blur()
      }
    })

    return (): void => {
      window.cancelAnimationFrame(id)
    }
  }, [isOpen, rootRef, initialFocusRef])
}

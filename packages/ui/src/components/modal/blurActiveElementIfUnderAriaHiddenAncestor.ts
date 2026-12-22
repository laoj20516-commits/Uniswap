function isAriaHiddenElement(node: Element): boolean {
  return (
    node.getAttribute('aria-hidden') === 'true' || node.getAttribute('data-aria-hidden') === 'true'
  )
}

export function isElementUnderAriaHiddenAncestor(el: Element): boolean {
  let node: Element | null = el
  while (node) {
    if (isAriaHiddenElement(node)) {
      return true
    }
    node = node.parentElement
  }
  return false
}

/**
 * Blur the active element when it sits under an `aria-hidden` ancestor.
 * Used after RemoveScroll / Tamagui Dialog mark the page inert.
 */
export function blurActiveElementIfUnderAriaHiddenAncestor(): void {
  if (typeof document === 'undefined') {
    return
  }
  const el = document.activeElement
  if (!(el instanceof HTMLElement)) {
    return
  }
  if (isElementUnderAriaHiddenAncestor(el)) {
    el.blur()
  }
}

/**
 * Run {@link blurActiveElementIfUnderAriaHiddenAncestor} on the next task and animation frames
 * so late-applied `aria-hidden` from overlays is still caught.
 */
export function scheduleBlurFocusUnderAriaHiddenAncestor(): () => void {
  if (typeof document === 'undefined') {
    return () => undefined
  }

  blurActiveElementIfUnderAriaHiddenAncestor()

  const timeoutId = window.setTimeout(blurActiveElementIfUnderAriaHiddenAncestor, 0)

  let raf2 = 0
  const raf1 = window.requestAnimationFrame(() => {
    blurActiveElementIfUnderAriaHiddenAncestor()
    raf2 = window.requestAnimationFrame(blurActiveElementIfUnderAriaHiddenAncestor)
  })

  const observer =
    typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          blurActiveElementIfUnderAriaHiddenAncestor()
        })
      : null
  observer?.observe(document.body, {
    attributes: true,
    attributeFilter: ['aria-hidden', 'data-aria-hidden'],
    subtree: true,
  })

  return () => {
    window.clearTimeout(timeoutId)
    window.cancelAnimationFrame(raf1)
    if (raf2) {
      window.cancelAnimationFrame(raf2)
    }
    observer?.disconnect()
  }
}

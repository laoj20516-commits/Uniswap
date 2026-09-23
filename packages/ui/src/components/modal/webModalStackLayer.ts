import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { blurActiveElementBeforeOverlay } from 'ui/src/components/modal/blurActiveElementBeforeOverlay'
import { zIndexes } from 'ui/src/theme'

/** Space between stacked modal layers (sheet + dialog); stays below `zIndexes.tooltip` (1080). */
export const MODAL_STACK_Z_INDEX_STEP = 15

let activeModalCount = 0
const stackListeners = new Set<() => void>()

function notifyStackListeners(): void {
  stackListeners.forEach((listener) => {
    listener()
  })
}

function subscribeStackListeners(listener: () => void): () => void {
  stackListeners.add(listener)
  return () => {
    stackListeners.delete(listener)
  }
}

function getActiveModalCount(): number {
  return activeModalCount
}

/**
 * Stacking z-index for nested modals (e.g. CurrencySearch sheet + TokenWarning sheet).
 * Backdrop sits one step below content so the lower modal is fully covered.
 */
export function getStackedModalZIndexes(stackDepth: number): {
  contentZIndex: number
  backdropZIndex: number
} {
  if (stackDepth <= 0) {
    return { contentZIndex: zIndexes.modal, backdropZIndex: zIndexes.modalBackdrop }
  }
  const contentZIndex = zIndexes.modal + (stackDepth - 1) * MODAL_STACK_Z_INDEX_STEP
  const backdropZIndex = contentZIndex - MODAL_STACK_Z_INDEX_STEP
  return { contentZIndex, backdropZIndex }
}

export type WebModalStackLayer = {
  stackDepth: number
  isTopmost: boolean
  contentZIndex: number
  backdropZIndex: number
}

/**
 * Tracks open web modals/sheets so nested overlays stack above prior ones and only the
 * topmost layer receives initial focus (TokenWarning over CurrencySearch, etc.).
 */
export function useWebModalStackLayer(isOpen: boolean): WebModalStackLayer {
  const [stackDepth, setStackDepth] = useState(0)
  const openModalCount = useSyncExternalStore(
    subscribeStackListeners,
    getActiveModalCount,
    getActiveModalCount,
  )

  useLayoutEffect(() => {
    if (!isOpen) {
      setStackDepth(0)
      return undefined
    }

    activeModalCount += 1
    const depth = activeModalCount
    setStackDepth(depth)
    blurActiveElementBeforeOverlay()
    notifyStackListeners()

    return (): void => {
      activeModalCount = Math.max(0, activeModalCount - 1)
      setStackDepth(0)
      notifyStackListeners()
    }
  }, [isOpen])

  const isTopmost = isOpen && stackDepth > 0 && stackDepth === openModalCount
  const { contentZIndex, backdropZIndex } = getStackedModalZIndexes(stackDepth)

  return { stackDepth, isTopmost, contentZIndex, backdropZIndex }
}

/** @internal test-only reset */
export function resetWebModalStackLayerForTests(): void {
  activeModalCount = 0
  stackListeners.clear()
}

import { useCallback, useEffect, useRef, type TransitionEvent } from 'react'
import { WEB_MODAL_EXIT_FALLBACK_MS } from 'ui/src/components/modal/adaptiveWebModalConstants'

export function useWebDialogExitComplete(options: {
  isOpen: boolean
  enabled: boolean
  onExitAnimationComplete?: () => void
}): {
  onOverlayTransitionEnd: (e: TransitionEvent) => void
  onContentTransitionEnd: (e: TransitionEvent) => void
} {
  const { isOpen, enabled, onExitAnimationComplete } = options
  const overlayDoneRef = useRef(false)
  const contentDoneRef = useRef(false)
  const firedRef = useRef(false)
  const fallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const fireComplete = useCallback(() => {
    if (firedRef.current || !onExitAnimationComplete) {
      return
    }
    firedRef.current = true
    if (fallbackTimerRef.current) {
      clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
    onExitAnimationComplete()
  }, [onExitAnimationComplete])

  const tryComplete = useCallback(() => {
    if (overlayDoneRef.current && contentDoneRef.current) {
      fireComplete()
    }
  }, [fireComplete])

  useEffect(() => {
    if (!enabled || !onExitAnimationComplete) {
      return undefined
    }

    if (isOpen) {
      firedRef.current = false
      overlayDoneRef.current = false
      contentDoneRef.current = false
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current)
        fallbackTimerRef.current = null
      }
      return undefined
    }

    firedRef.current = false
    overlayDoneRef.current = false
    contentDoneRef.current = false
    fallbackTimerRef.current = setTimeout(() => {
      fireComplete()
    }, WEB_MODAL_EXIT_FALLBACK_MS)

    return (): void => {
      if (fallbackTimerRef.current) {
        clearTimeout(fallbackTimerRef.current)
        fallbackTimerRef.current = null
      }
    }
  }, [isOpen, enabled, onExitAnimationComplete, fireComplete])

  const onOverlayTransitionEnd = useCallback(
    (e: TransitionEvent) => {
      if (!enabled || isOpen || firedRef.current) {
        return
      }
      if (e.target !== e.currentTarget) {
        return
      }
      if (!['opacity', 'transform'].includes(e.propertyName)) {
        return
      }
      overlayDoneRef.current = true
      tryComplete()
    },
    [enabled, isOpen, tryComplete],
  )

  const onContentTransitionEnd = useCallback(
    (e: TransitionEvent) => {
      if (!enabled || isOpen || firedRef.current) {
        return
      }
      if (e.target !== e.currentTarget) {
        return
      }
      if (!['opacity', 'transform'].includes(e.propertyName)) {
        return
      }
      contentDoneRef.current = true
      tryComplete()
    },
    [enabled, isOpen, tryComplete],
  )

  return { onOverlayTransitionEnd, onContentTransitionEnd }
}

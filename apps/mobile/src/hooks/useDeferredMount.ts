import { useEffect, useRef, useState } from 'react'
import { InteractionManager } from 'react-native'

/**
 * WALL-5482: Defers mounting heavy subtrees (e.g. Explore `FlashList` in a bottom sheet) until
 * in-flight interactions/animations settle, then one animation frame. Avoids scroll/layout thrash
 * when toggling out of search or when the sheet is still settling.
 */
export function useDeferredMount(when: boolean): boolean {
  const [ready, setReady] = useState(false)
  const rafRef = useRef<number>()
  const whenRef = useRef(when)

  useEffect(() => {
    whenRef.current = when

    if (!when) {
      setReady(false)
      return undefined
    }

    let cancelled = false

    const handle = InteractionManager.runAfterInteractions(() => {
      if (cancelled) {
        return
      }
      rafRef.current = requestAnimationFrame(() => {
        if (cancelled || !whenRef.current) {
          return
        }
        setReady(true)
      })
    })

    return (): void => {
      cancelled = true
      handle.cancel()
      if (rafRef.current !== undefined) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = undefined
      }
    }
  }, [when])

  return ready
}

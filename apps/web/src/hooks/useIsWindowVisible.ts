import { useCallback, useEffect, useState } from 'react'

function isVisibilityStateSupported() {
  return 'visibilityState' in document
}

function isWindowVisible() {
  if (typeof document === 'undefined') {
    return true
  }
  return !isVisibilityStateSupported() || document.visibilityState !== 'hidden'
}

/**
 * Returns whether the window is currently visible to the user.
 * 初始值与 `document.visibilityState` 对齐，避免首帧恒为 `false` 导致依赖可见性的查询（如 `TokenSpotPrice`）被误 skip。
 */
export default function useIsWindowVisible(): boolean {
  const [focused, setFocused] = useState<boolean>(() => isWindowVisible())
  const listener = useCallback(() => {
    setFocused(isWindowVisible())
  }, [setFocused])

  useEffect(() => {
    if (!isVisibilityStateSupported()) {
      return undefined
    }
    setFocused(() => isWindowVisible())

    document.addEventListener('visibilitychange', listener)
    return () => {
      document.removeEventListener('visibilitychange', listener)
    }
  }, [listener])

  return focused
}

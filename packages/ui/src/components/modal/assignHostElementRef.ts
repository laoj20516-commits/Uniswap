import type { RefObject } from 'react'
import type { TamaguiElement } from 'tamagui'

/** Bridges Tamagui `ref` (TamaguiElement) to an HTMLElement host ref for focus/querySelector helpers. */
export function assignHostElementRef(hostRef: RefObject<HTMLElement | null>) {
  return (node: TamaguiElement | null): void => {
    // RefObject from useRef is mutable at runtime; TS types it as read-only on the callback path.
    const mutableHostRef = hostRef as { current: HTMLElement | null }
    mutableHostRef.current = node instanceof HTMLElement ? node : null
  }
}

import { useCallback, useLayoutEffect, useRef, type MutableRefObject, type Ref } from 'react'
import type { TamaguiElement } from 'tamagui'

function isDomElementWithDataset(node: unknown): node is {
  setAttribute: (name: string, value: string) => void
  removeAttribute: (name: string) => void
} {
  return (
    node != null &&
    typeof (node as { setAttribute?: unknown }).setAttribute === 'function' &&
    typeof (node as { removeAttribute?: unknown }).removeAttribute === 'function'
  )
}

function applyDomDataTestId(node: TamaguiElement | null, hostTestId: string | undefined): void {
  if (!isDomElementWithDataset(node)) {
    return
  }
  if (hostTestId && hostTestId.length > 0) {
    node.setAttribute('data-testid', hostTestId)
  } else {
    node.removeAttribute('data-testid')
  }
}

/**
 * Tamagui frames with `tag: 'button'` render a host DOM `<button>` via `React.createElement`,
 * which does not run react-native-web `createDOMProps` — so `testID` / Tamagui’s `dataSet`
 * bridge never becomes `data-testid`. Merge into the forwarded ref and mirror the resolved id
 * for RTL / Cypress on web.
 */
export function useMergeRefWithDomDataTestId(
  forwardedRef: Ref<TamaguiElement> | undefined,
  hostTestId: string | undefined,
): Ref<TamaguiElement> {
  const hostRef = useRef<TamaguiElement | null>(null)

  useLayoutEffect(() => {
    applyDomDataTestId(hostRef.current, hostTestId)
  }, [hostTestId])

  return useCallback(
    (node: TamaguiElement | null) => {
      hostRef.current = node

      if (typeof forwardedRef === 'function') {
        forwardedRef(node)
      } else if (forwardedRef) {
        const mutableRef = forwardedRef as MutableRefObject<TamaguiElement | null>
        mutableRef.current = node
      }
    },
    // Intentionally omit `hostTestId`: when only the test id changes, the DOM host is unchanged;
    // `useLayoutEffect` above reapplies `data-testid`. Recreating this callback can prevent React
    // from re-invoking the ref on the same Tamagui host during updates.
    [forwardedRef],
  )
}

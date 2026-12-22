import { useEffect, useState } from 'react'

/** Return shape from {@link useWebSheetMountGate}. */
export type WebSheetMountGateResult = Readonly<{ shouldRender: boolean }>

/**
 * WEB-6258 mount gate for Tamagui `Sheet` on web.
 *
 * @see https://linear.app/uniswap/issue/WEB-6258
 *
 * Tamagui's web `Sheet` is hydration-sensitive: if its subtree is in the React tree on first paint
 * (SSR or pre-`useEffect`), the first toggle to `open={true}` does not visually trigger the
 * presentation animation. The fix is two-stage:
 *
 *  1. **Hydration gate** — return `shouldRender = false` until the first `useEffect` has run on
 *     the client. This guarantees the Sheet subtree is **never** in the tree on the SSR / initial
 *     paint pass.
 *  2. **First-open latch** — once `isOpen` has been `true` at least once, keep `shouldRender = true`
 *     for the lifetime of the host. This is required so that the close transition can play with
 *     the Sheet still mounted (otherwise we would tear the subtree down the moment `isOpen` flips
 *     back to false and lose the exit motion).
 *
 * Consumed by `WebBottomSheet` / `AdaptiveWebModalWebBottomSheet.tsx`. When `shouldRender` is
 * false, the component returns `null` so the `<Sheet>` subtree is absent from the first paint /
 * SSR HTML.
 *
 * Lifecycle parity: after the host unmounts, latch state must not leak into a **new** React tree
 * (see `.cursor/rules/lifecycle-testing-ci-parity.mdc`).
 *
 * Invariants locked in `useWebSheetMountGate.test.ts`:
 *  - First render: `shouldRender === false` (SSR-safe).
 *  - After client mount with `isOpen === true`: `shouldRender === true`.
 *  - After client mount with `isOpen === false` and never having opened: `shouldRender === false`.
 *  - Once opened, subsequent `isOpen` toggles **never** un-latch the gate.
 *  - The latch survives multiple open/close cycles.
 *  - After the host unmounts and a **new** hook instance mounts, the first frame is SSR-safe
 *    again (state does not leak across trees).
 */
export function useWebSheetMountGate(options: { isOpen: boolean }): WebSheetMountGateResult {
  const { isOpen } = options
  const [mounted, setMounted] = useState(false)
  const [hasBeenOpened, setHasBeenOpened] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (isOpen) {
      setHasBeenOpened(true)
    }
  }, [isOpen])

  // Render only after client hydration AND (we've opened at least once OR the current frame is open).
  // The `|| isOpen` branch covers the "open on first paint" race: parents may flip `isOpen` true
  // before the `hasBeenOpened` effect commits — mount the subtree this frame so the first open
  // doesn't stay visually closed (e.g. AccountDrawer on narrow viewports).
  const shouldRender = mounted && (hasBeenOpened || isOpen)
  return { shouldRender }
}

import { act, renderHook } from '@testing-library/react'
import { useWebSheetMountGate } from 'ui/src/components/modal/useWebSheetMountGate'

/**
 * WEB-6258 + lifecycle parity (`.cursor/rules/lifecycle-testing-ci-parity.mdc`): the mount gate
 * and latch are **per hook instance** — never a global singleton — so remounts stay SSR-safe.
 */
describe('useWebSheetMountGate (WEB-6258)', () => {
  it('should return shouldRender=false on the very first render (SSR / pre-hydration safety)', () => {
    let firstFrame: { shouldRender: boolean } | undefined
    renderHook(() => {
      const value = useWebSheetMountGate({ isOpen: true })
      if (firstFrame === undefined) {
        firstFrame = value
      }
      return value
    })

    expect(firstFrame).toEqual({ shouldRender: false })
  })

  it('should mount when initial `isOpen` is true after the hydration effect commits', () => {
    // `react-test-renderer` flushes `useEffect` synchronously inside `renderHook`'s wrapping `act`,
    // so by the time we read `result.current` the gate has already latched. The "first paint"
    // SSR-safety is covered by the dedicated test above (capturing the render function's return).
    const { result } = renderHook(() => useWebSheetMountGate({ isOpen: true }))
    expect(result.current.shouldRender).toBe(true)
  })

  it('should stay unmounted while `isOpen` has never been true', () => {
    const { result, rerender } = renderHook(
      ({ isOpen }: { isOpen: boolean }) => useWebSheetMountGate({ isOpen }),
      { initialProps: { isOpen: false } },
    )

    // Force a few re-renders so the hydration effect has had room to commit. shouldRender must stay false.
    act(() => {
      rerender({ isOpen: false })
    })
    act(() => {
      rerender({ isOpen: false })
    })

    expect(result.current.shouldRender).toBe(false)
  })

  it('should latch open after the first true → keep mounted across close transitions', () => {
    const { result, rerender } = renderHook(
      ({ isOpen }: { isOpen: boolean }) => useWebSheetMountGate({ isOpen }),
      { initialProps: { isOpen: true } },
    )

    expect(result.current.shouldRender).toBe(true)

    act(() => {
      rerender({ isOpen: false })
    })
    expect(result.current.shouldRender).toBe(true)
  })

  it('should keep the latch through multiple open/close cycles', () => {
    const { result, rerender } = renderHook(
      ({ isOpen }: { isOpen: boolean }) => useWebSheetMountGate({ isOpen }),
      { initialProps: { isOpen: true } },
    )

    expect(result.current.shouldRender).toBe(true)

    for (const next of [false, true, false, true, false]) {
      act(() => {
        rerender({ isOpen: next })
      })
      expect(result.current.shouldRender).toBe(true)
    }
  })

  it('should mount on the same frame when isOpen flips true (no second-paint visible-closed bug)', () => {
    const { result, rerender } = renderHook(
      ({ isOpen }: { isOpen: boolean }) => useWebSheetMountGate({ isOpen }),
      { initialProps: { isOpen: false } },
    )

    // Drive a re-render so the hydration effect (mounted=true) commits. hasBeenOpened is still false.
    act(() => {
      rerender({ isOpen: false })
    })
    expect(result.current.shouldRender).toBe(false)

    // First open: `shouldRender` must become true on the SAME render via `mounted && isOpen`,
    // not wait for the `hasBeenOpened` effect to commit on the next paint.
    act(() => {
      rerender({ isOpen: true })
    })
    expect(result.current.shouldRender).toBe(true)
  })

  it('should restore first-render SSR safety after unmount and a fresh mount (lifecycle parity)', () => {
    let first: boolean | undefined
    const mountFresh = (): (() => void) => {
      const { unmount } = renderHook(() => {
        const value = useWebSheetMountGate({ isOpen: true })
        if (first === undefined) {
          first = value.shouldRender
        }
        return value
      })
      return unmount
    }

    const unmountA = mountFresh()
    expect(first).toBe(false)
    unmountA()

    first = undefined
    const unmountB = mountFresh()
    expect(first).toBe(false)
    unmountB()
  })

  it('should not leak latched state across trees: after open→close on instance A, instance B first frame is still SSR-safe', () => {
    const { result, rerender, unmount } = renderHook(
      ({ isOpen }: { isOpen: boolean }) => useWebSheetMountGate({ isOpen }),
      { initialProps: { isOpen: true } },
    )
    expect(result.current.shouldRender).toBe(true)

    act(() => {
      rerender({ isOpen: false })
    })
    expect(result.current.shouldRender).toBe(true)

    unmount()

    let firstFrame: boolean | undefined
    renderHook(() => {
      const value = useWebSheetMountGate({ isOpen: false })
      if (firstFrame === undefined) {
        firstFrame = value.shouldRender
      }
      return value
    })

    expect(firstFrame).toBe(false)
  })
})

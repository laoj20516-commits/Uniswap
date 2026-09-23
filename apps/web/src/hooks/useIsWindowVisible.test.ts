/**
 * 使用真实 {@link document.visibilityState} 与 {@link Document#visibilitychange}（jsdom 支持），
 * 不 mock `useIsWindowVisible`；与 `useRoutingAPITrade.test.tsx` / `useUSDPrice.test.ts` 的可见性驱动方式一致。
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import { cleanup } from '@testing-library/react'
import { act, renderHook, waitFor } from 'test-utils/renderHookUnit'
import useIsWindowVisible from 'hooks/useIsWindowVisible'

/** 与路由 / USD 单测一致：改写 `visibilityState` 并派发真实 `visibilitychange`。 */
function setDocumentVisibility(visible: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    writable: true,
    value: visible ? 'visible' : 'hidden',
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useIsWindowVisible', () => {
  beforeEach(() => {
    setDocumentVisibility(true)
  })

  afterEach(() => {
    // `renderHook` does not auto-unmount between tests; leftover subscribers would see the next test's `visibilitychange`.
    cleanup()
    setDocumentVisibility(true)
  })

  it('should return true when document starts visible', () => {
    setDocumentVisibility(true)
    const { result } = renderHook(() => useIsWindowVisible())
    expect(result.current).toBe(true)
  })

  it('should return false when document starts hidden', () => {
    setDocumentVisibility(false)
    const { result } = renderHook(() => useIsWindowVisible())
    expect(result.current).toBe(false)
  })

  it('should update to false when tab becomes hidden', async () => {
    setDocumentVisibility(true)
    const { result } = renderHook(() => useIsWindowVisible())
    expect(result.current).toBe(true)

    await act(async () => {
      setDocumentVisibility(false)
      // Hook applies updates inside `startTransition`; flush a microtask so the transition commit is observed.
      await Promise.resolve()
    })

    await waitFor(() => expect(result.current).toBe(false))
  })

  it('should update to true when tab becomes visible again', async () => {
    setDocumentVisibility(false)
    const { result } = renderHook(() => useIsWindowVisible())
    expect(result.current).toBe(false)

    await act(async () => {
      setDocumentVisibility(true)
      await Promise.resolve()
    })

    await waitFor(() => expect(result.current).toBe(true))
  })

  it('should keep multiple hook instances in sync via shared listener', async () => {
    setDocumentVisibility(true)
    const a = renderHook(() => useIsWindowVisible())
    const b = renderHook(() => useIsWindowVisible())
    expect(a.result.current).toBe(true)
    expect(b.result.current).toBe(true)

    await act(async () => {
      setDocumentVisibility(false)
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(a.result.current).toBe(false)
      expect(b.result.current).toBe(false)
    })

    await act(async () => {
      setDocumentVisibility(true)
      await Promise.resolve()
    })

    await waitFor(() => {
      expect(a.result.current).toBe(true)
      expect(b.result.current).toBe(true)
    })

    a.unmount()
    b.unmount()
  })

  it('should reflect current visibility for a new mount after previous instance unmounted', () => {
    setDocumentVisibility(true)
    const first = renderHook(() => useIsWindowVisible())
    expect(first.result.current).toBe(true)
    first.unmount()

    setDocumentVisibility(false)
    const second = renderHook(() => useIsWindowVisible())
    expect(second.result.current).toBe(false)
    second.unmount()

    setDocumentVisibility(true)
    const third = renderHook(() => useIsWindowVisible())
    expect(third.result.current).toBe(true)
    third.unmount()
  })
})

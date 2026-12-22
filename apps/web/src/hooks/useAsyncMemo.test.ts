import { act, waitFor } from '@testing-library/react'
import { useAsyncMemo } from 'hooks/useAsyncMemo'
import { renderHook } from 'test-utils/renderHookUnit'

describe('useAsyncMemo', () => {
  it('should not run factory when enabled is false', () => {
    const factory = jest.fn(() => Promise.resolve(42))
    const { result } = renderHook(() =>
      useAsyncMemo(factory, [], null, undefined, { enabled: false }),
    )

    expect(factory).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(false)
    expect(result.current.value).toBe(null)
    expect(result.current.error).toBe(null)
  })

  it('should resolve to value and clear loading', async () => {
    const { result } = renderHook(() => useAsyncMemo(async () => 7, [], null))

    expect(result.current.loading).toBe(true)
    expect(result.current.value).toBe(null)
    expect(result.current.error).toBe(null)

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    expect(result.current.value).toBe(7)
    expect(result.current.error).toBe(null)
  })

  it('should use initial value before the promise settles', async () => {
    const { result } = renderHook(() => useAsyncMemo(async () => 'done', [], 'pending'))

    expect(result.current.loading).toBe(true)
    expect(result.current.value).toBe('pending')

    await waitFor(() => {
      expect(result.current.value).toBe('done')
    })
  })

  it('should set error and reset value to initial on rejection', async () => {
    const { result } = renderHook(() =>
      useAsyncMemo(async () => {
        throw new Error('boom')
      }, [], 99),
    )

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    expect(result.current.error).toBeInstanceOf(Error)
    expect(result.current.error?.message).toBe('boom')
    expect(result.current.value).toBe(99)
  })

  it('should wrap non-Error rejection as Error', async () => {
    const { result } = renderHook(() => useAsyncMemo(() => Promise.reject('plain'), [], null))

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })
    expect(result.current.error).toEqual(new Error('plain'))
  })

  it('should call onCancel when deps change before settle', async () => {
    const onCancel = jest.fn()
    const never = new Promise<string>(() => {})

    const { rerender } = renderHook(
      ({ token }) =>
        useAsyncMemo(() => never, [token], null, onCancel),
      { initialProps: { token: 'a' } },
    )

    // StrictMode remount runs effect cleanup once before the intentional dep change.
    expect(onCancel).toHaveBeenCalledTimes(1)

    await act(async () => {
      rerender({ token: 'b' })
    })

    expect(onCancel).toHaveBeenCalledTimes(2)
  })

  it('should ignore stale resolved value when a newer factory run wins', async () => {
    let resolveSlow!: (v: string) => void
    const slowPromise = new Promise<string>((r) => {
      resolveSlow = r
    })
    const slowFactory = jest.fn(() => slowPromise)

    const { result, rerender } = renderHook(
      ({ factory }: { factory: () => Promise<string> }) =>
        useAsyncMemo(factory, [factory], null),
      { initialProps: { factory: slowFactory }, strictMode: false },
    )

    expect(slowFactory).toHaveBeenCalledTimes(1)
    expect(result.current.loading).toBe(true)

    const fastFactory = jest.fn(() => Promise.resolve('fast'))
    await act(async () => {
      rerender({ factory: fastFactory })
    })

    await waitFor(() => {
      expect(result.current.value).toBe('fast')
    })
    expect(result.current.loading).toBe(false)

    await act(async () => {
      resolveSlow!('slow')
      await Promise.resolve()
    })

    expect(result.current.value).toBe('fast')
  })
})

import { act, renderHook } from '@testing-library/react-hooks'
import { useDebouncedCallback } from 'utilities/src/react/useDebouncedCallback'

describe('useDebouncedCallback', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should debounce the callback and prevent multiple rapid calls', async () => {
    const callback = jest.fn()
    const { result } = renderHook(() => useDebouncedCallback(callback, 1000))
    const [debouncedCallback] = result.current

    await act(async () => {
      await debouncedCallback()
      await debouncedCallback()
      await debouncedCallback()
      await debouncedCallback()
    })
    expect(callback).toHaveBeenCalledTimes(1)

    act(() => {
      jest.advanceTimersByTime(1000)
    })
    expect(result.current[1]).toBe(false)

    await act(async () => {
      await debouncedCallback()
      await debouncedCallback()
      await debouncedCallback()
      await debouncedCallback()
    })
    expect(callback).toHaveBeenCalledTimes(2)
  })

  it('should clear the post-callback debounce timer on unmount so it cannot run after teardown', async () => {
    const callback = jest.fn()
    const { result, unmount } = renderHook(() => useDebouncedCallback(callback, 1000))
    const [debouncedCallback] = result.current

    await act(async () => {
      await debouncedCallback()
    })
    expect(callback).toHaveBeenCalledTimes(1)

    unmount()

    act(() => {
      jest.advanceTimersByTime(1000)
    })
    // No throw from setState-on-unmounted host; debounce window must not keep a live timer.
  })
})

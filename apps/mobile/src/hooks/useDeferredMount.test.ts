import { act, renderHook } from '@testing-library/react-native'
import { InteractionManager } from 'react-native'
import { useDeferredMount } from 'src/hooks/useDeferredMount'

describe('useDeferredMount (WALL-5482)', () => {
  let runAfterInteractionsSpy: jest.SpyInstance

  beforeEach(() => {
    runAfterInteractionsSpy = jest
      .spyOn(InteractionManager, 'runAfterInteractions')
      .mockImplementation((task) => {
        if (typeof task === 'function') {
          task()
        }
        return {
          cancel: jest.fn(),
          then: jest.fn(),
          done: jest.fn(),
        } as ReturnType<typeof InteractionManager.runAfterInteractions>
      })
    jest.spyOn(global, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      cb(0)
      return 1
    })
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('starts false then becomes true when when=true after interactions + rAF', () => {
    const { result, rerender } = renderHook(
      ({ when }: { when: boolean }) => useDeferredMount(when),
      {
        initialProps: { when: false },
      },
    )
    expect(result.current).toBe(false)

    act(() => {
      rerender({ when: true })
    })
    expect(result.current).toBe(true)
    expect(runAfterInteractionsSpy).toHaveBeenCalled()
  })

  it('resets to false when when becomes false', () => {
    const { result, rerender } = renderHook(
      ({ when }: { when: boolean }) => useDeferredMount(when),
      {
        initialProps: { when: true },
      },
    )
    expect(result.current).toBe(true)

    act(() => {
      rerender({ when: false })
    })
    expect(result.current).toBe(false)
  })
})

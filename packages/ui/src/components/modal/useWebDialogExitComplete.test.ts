import { act, renderHook } from '@testing-library/react'
import type { TransitionEvent } from 'react'
import { WEB_MODAL_EXIT_FALLBACK_MS } from 'ui/src/components/modal/adaptiveWebModalConstants'
import { useWebDialogExitComplete } from 'ui/src/components/modal/useWebDialogExitComplete'

function createTransitionEvent(propertyName: string): TransitionEvent {
  const target = {}
  return {
    propertyName,
    target,
    currentTarget: target,
  } as TransitionEvent
}

describe('useWebDialogExitComplete', () => {
  it('should fire only after both overlay and content transitionend events when closing', () => {
    const onExitAnimationComplete = jest.fn()

    const { result } = renderHook(
      ({ isOpen }) =>
        useWebDialogExitComplete({
          isOpen,
          enabled: true,
          onExitAnimationComplete,
        }),
      { initialProps: { isOpen: false } },
    )

    act(() => {
      result.current.onOverlayTransitionEnd(createTransitionEvent('opacity'))
    })
    expect(onExitAnimationComplete).not.toHaveBeenCalled()

    act(() => {
      result.current.onContentTransitionEnd(createTransitionEvent('transform'))
    })
    expect(onExitAnimationComplete).toHaveBeenCalledTimes(1)
  })

  it('should fire once via fallback timer when transition events do not arrive', () => {
    jest.useFakeTimers()
    const onExitAnimationComplete = jest.fn()

    renderHook(() =>
      useWebDialogExitComplete({
        isOpen: false,
        enabled: true,
        onExitAnimationComplete,
      }),
    )

    act(() => {
      jest.advanceTimersByTime(WEB_MODAL_EXIT_FALLBACK_MS)
    })

    expect(onExitAnimationComplete).toHaveBeenCalledTimes(1)
    jest.useRealTimers()
  })
})

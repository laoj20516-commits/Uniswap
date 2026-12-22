import { act, renderHook } from '@testing-library/react'

import { useBlurFocusUnderAriaHiddenAncestor } from 'ui/src/components/modal/useBlurFocusUnderAriaHiddenAncestor'

describe('useBlurFocusUnderAriaHiddenAncestor', () => {
  it('should blur focused element under aria-hidden ancestor when enabled', () => {
    jest.useFakeTimers()

    const trap = document.createElement('motion.div')
    trap.setAttribute('aria-hidden', 'true')
    const input = document.createElement('input')
    trap.appendChild(input)
    document.body.appendChild(trap)
    input.focus()

    const { rerender } = renderHook(({ enabled }) => useBlurFocusUnderAriaHiddenAncestor(enabled), {
      initialProps: { enabled: false },
    })

    rerender({ enabled: true })

    act(() => {
      jest.runOnlyPendingTimers()
    })

    expect(document.activeElement).not.toBe(input)

    trap.remove()
    jest.useRealTimers()
  })
})

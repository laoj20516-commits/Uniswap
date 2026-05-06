/**
 * @jest-environment jsdom
 *
 * Real Tamagui `Sheet` / `RemoveScroll` — no mocks of the modal subtree (MOB-2826 / WEB-6258 behavior).
 */
import { act, render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { WebBottomSheet } from 'ui/src/components/modal/AdaptiveWebModalWebBottomSheet'
import { WEB_MODAL_EXIT_FALLBACK_MS } from 'ui/src/components/modal/adaptiveWebModalConstants'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

describe('WebBottomSheet (AdaptiveWebModalWebBottomSheet)', () => {
  it('should render children after mount when open', async () => {
    renderWithTamagui(
      <WebBottomSheet isOpen>
        <span>bottom-sheet-content</span>
      </WebBottomSheet>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByText('bottom-sheet-content')).toBeTruthy()
  })

  it('should not mount sheet subtree until first open', async () => {
    renderWithTamagui(
      <WebBottomSheet isOpen={false}>
        <span>never-before-open</span>
      </WebBottomSheet>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.queryByText('never-before-open')).toBeNull()
  })

  it('should call onExitAnimationComplete via fallback timer after close when transition may not fire', async () => {
    jest.useFakeTimers()
    const onExitAnimationComplete = jest.fn()

    const { rerender } = renderWithTamagui(
      <WebBottomSheet isOpen onExitAnimationComplete={onExitAnimationComplete}>
        <span>sheet-body</span>
      </WebBottomSheet>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByText('sheet-body')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <WebBottomSheet isOpen={false} onExitAnimationComplete={onExitAnimationComplete}>
          <span>sheet-body</span>
        </WebBottomSheet>
      </SharedUIUniswapProvider>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      jest.advanceTimersByTime(WEB_MODAL_EXIT_FALLBACK_MS)
    })

    expect(onExitAnimationComplete).toHaveBeenCalledTimes(1)
    jest.useRealTimers()
  })

  it('should blur focused element when it sits under an aria-hidden ancestor after sheet opens', async () => {
    jest.useFakeTimers()

    const { rerender } = renderWithTamagui(
      <WebBottomSheet isOpen={false}>
        <span>later</span>
      </WebBottomSheet>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    const trap = document.createElement('div')
    trap.setAttribute('aria-hidden', 'true')
    const input = document.createElement('input')
    input.type = 'text'
    trap.appendChild(input)
    document.body.appendChild(trap)

    input.focus()
    expect(document.activeElement).toBe(input)

    rerender(
      <SharedUIUniswapProvider>
        <WebBottomSheet isOpen>
          <span>later</span>
        </WebBottomSheet>
      </SharedUIUniswapProvider>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      jest.runOnlyPendingTimers()
    })

    expect(document.activeElement).not.toBe(input)

    document.body.removeChild(trap)
    jest.useRealTimers()
  })

})

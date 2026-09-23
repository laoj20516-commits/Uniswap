/**
 * Web/jsdom + real Tamagui web stack (see `jest.config.web.cjs`).
 * Default `yarn workspace ui test` uses native-test Tamagui — run:
 * `yarn workspace ui test:web -- AdaptiveWebModal.integration.web.test.tsx`
 *
 * Pairing of overlay/content `transitionend` → `onExitAnimationComplete` is covered by
 * `useWebDialogExitComplete.test.ts`. Here we lock the full `AdaptiveWebModal` close path +
 * fallback timer (same idea as `AdaptiveWebModalWebBottomSheet.test.tsx`).
 */
jest.mock('ui/src/components/icons/CloseIconWithHover', () => ({
  CloseIconWithHover: (): null => null,
}))

import { act, render, waitFor } from '@testing-library/react'
import { AdaptiveWebModal } from 'ui/src/components/modal/AdaptiveWebModal'
import { WEB_MODAL_EXIT_FALLBACK_MS } from 'ui/src/components/modal/adaptiveWebModalConstants'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

describe('AdaptiveWebModal integration (web)', () => {
  /** Animated Overlay drops Tamagui `testID`; host `data-testid` is applied via ref (see useMergeRefWithDomDataTestId). */
  function queryModalScrim(): HTMLElement {
    const el = document.querySelector('[data-testid="adaptive-web-modal-overlay"]')
    if (!el) {
      throw new Error('Modal scrim (backdrop) not found')
    }
    return el as HTMLElement
  }

  it('should mount dialog scrim in the portal while open', async () => {
    render(
      <SharedUIUniswapProvider>
        <AdaptiveWebModal adaptToSheet={false} isOpen>
          <div>modal-content</div>
        </AdaptiveWebModal>
      </SharedUIUniswapProvider>,
    )

    await waitFor(() => {
      expect(queryModalScrim()).toBeTruthy()
    })
  })

  it('should call onExitAnimationComplete via fallback timer after close when transition may not fire', async () => {
    jest.useFakeTimers()
    const onExitAnimationComplete = jest.fn()

    const { rerender } = render(
      <SharedUIUniswapProvider>
        <AdaptiveWebModal
          adaptToSheet={false}
          isOpen
          onExitAnimationComplete={onExitAnimationComplete}
        >
          <div>modal-content</div>
        </AdaptiveWebModal>
      </SharedUIUniswapProvider>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    rerender(
      <SharedUIUniswapProvider>
        <AdaptiveWebModal
          adaptToSheet={false}
          isOpen={false}
          onExitAnimationComplete={onExitAnimationComplete}
        >
          <div>modal-content</div>
        </AdaptiveWebModal>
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
})

/**
 * @jest-environment jsdom
 *
 * Real Tamagui `Popover` / `WebBottomSheet` — no mocks of the popover subtree.
 * Focus/blur bandaids are not part of upstream AdaptiveWebPopoverContent; scroll lock
 * uses `ui` RemoveScroll (CSS overflow) on the sheet path instead.
 */
jest.mock('ui/src/components/icons/CloseIconWithHover', () => ({
  CloseIconWithHover: (): null => null,
}))

import { act, render, screen } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { Popover } from 'tamagui'
import { installNarrowViewportForTamaguiSm } from 'ui/src/components/modal/modalWebIntegrationTestUtils'
import { AdaptiveWebPopoverContent } from 'ui/src/components/popover/AdaptiveWebPopoverContent'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

function renderWithTamagui(ui: ReactElement) {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

function PopoverHarness({
  isOpen,
  children,
  webBottomSheetProps,
}: {
  isOpen: boolean
  children: ReactNode
  webBottomSheetProps?: React.ComponentProps<
    typeof AdaptiveWebPopoverContent
  >['webBottomSheetProps']
}): JSX.Element {
  return (
    <Popover open={isOpen}>
      <Popover.Trigger>
        <button type="button">popover-trigger</button>
      </Popover.Trigger>
      <AdaptiveWebPopoverContent isOpen={isOpen} webBottomSheetProps={webBottomSheetProps}>
        {children}
      </AdaptiveWebPopoverContent>
    </Popover>
  )
}

describe('AdaptiveWebPopoverContent', () => {
  it('should render children when the popover is open on a wide viewport', async () => {
    renderWithTamagui(
      <PopoverHarness isOpen>
        <span>popover-body</span>
      </PopoverHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByText('popover-body')).toBeTruthy()
  })

  it('should render popover content when opening over a focused background control', async () => {
    const backgroundInput = document.createElement('input')
    backgroundInput.type = 'text'
    document.body.appendChild(backgroundInput)
    backgroundInput.focus()

    renderWithTamagui(
      <PopoverHarness isOpen>
        <button type="button">popover-focus-target</button>
      </PopoverHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByText('popover-focus-target')).toBeTruthy()
    backgroundInput.remove()
  })

  it('should move focus into popover content when opened', async () => {
    renderWithTamagui(
      <PopoverHarness isOpen>
        <button type="button">popover-focus-target</button>
      </PopoverHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      await Promise.resolve()
    })

    const focusTarget = screen.getByRole('button', { name: 'popover-focus-target' })
    expect(document.activeElement).toBe(focusTarget)
  })

  it('should render adapted sheet content on a narrow viewport when open', async () => {
    const restoreMatchMedia = installNarrowViewportForTamaguiSm()

    try {
      renderWithTamagui(
        <PopoverHarness isOpen webBottomSheetProps={{ testID: 'adaptive-popover-sheet' }}>
          <span>popover-sheet-body</span>
        </PopoverHarness>,
      )

      await act(async () => {
        await Promise.resolve()
      })

      expect(screen.getByText('popover-sheet-body')).toBeTruthy()
    } finally {
      restoreMatchMedia()
    }
  })
})

/**
 * Web/jsdom + real Tamagui web stack (see `jest.config.web.cjs`).
 * Default `yarn workspace ui test` uses native-test Tamagui — run:
 * `yarn workspace ui test:web -- Modal.web.integration.web.test.tsx`
 *
 * Covers `uniswap` `Modal.web` → `AdaptiveWebModal` / `WebBottomSheet` (MOB-2526 `alignment`, a11y blur).
 * Viewport helpers use `ui/src/theme/media` + `breakpoints` (same as production `useMedia().sm`).
 */
jest.mock('ui/src/components/icons/CloseIconWithHover', () => ({
  CloseIconWithHover: (): null => null,
}))

import { act, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import type { AdaptiveWebModalProps } from 'ui/src/components/modal/AdaptiveWebModal.types'
import { WEB_MODAL_EXIT_FALLBACK_MS } from 'ui/src/components/modal/adaptiveWebModalConstants'
import { installNarrowViewportForTamaguiSm } from 'ui/src/components/modal/modalWebIntegrationTestUtils'
import { SharedUIUniswapProvider } from 'ui/src/test/render'

jest.mock(['uniswap', 'src', 'features', 'telemetry', 'Trace'].join('/'), () => ({
  __esModule: true,
  default: ({ children }: { children: ReactNode }): ReactNode => children,
}))

/** Same literals as `ModalLayoutAlignment` / MOB-2526 (defined in `uniswap`; not imported to avoid ui↔uniswap TS project cycle). */
type ModalLayoutAlignment = NonNullable<AdaptiveWebModalProps['alignment']>
const MODAL_LAYOUT_ALIGNMENTS: readonly ModalLayoutAlignment[] = ['center', 'top']

/** `ModalName.CurrencySearch` in uniswap telemetry constants. */
const TEST_MODAL_NAME = 'currency-search-modal'

type ModalWebIntegrationModule = {
  Modal: (props: {
    isModalOpen?: boolean
    name: string
    alignment?: ModalLayoutAlignment
    children: ReactNode
    onClose?: () => void
  }) => JSX.Element
  BottomSheetDetachedModal: (props: {
    isModalOpen?: boolean
    name: string
    alignment?: ModalLayoutAlignment
    children: ReactNode
  }) => JSX.Element
}

// Non-literal path so `packages/ui` tsconfig does not pull `uniswap` sources (TS6307).
const MODAL_WEB_MODULE = ['uniswap', 'src', 'components', 'modals', 'Modal.web'].join('/')
const { Modal, BottomSheetDetachedModal } = require(MODAL_WEB_MODULE) as ModalWebIntegrationModule

function renderModalWeb(ui: ReactElement): ReturnType<typeof render> {
  return render(<SharedUIUniswapProvider>{ui}</SharedUIUniswapProvider>)
}

function queryModalDialogScrim(): HTMLElement {
  const el = document.querySelector('[data-testid="adaptive-web-modal-overlay"]')
  if (!el) {
    throw new Error('Modal dialog scrim (backdrop) not found')
  }
  return el as HTMLElement
}

describe('Modal.web integration (MOB-2526)', () => {
  it('should render children while the modal is open', async () => {
    renderModalWeb(
      <Modal isModalOpen name={TEST_MODAL_NAME}>
        <div data-testid="modal-child">child</div>
      </Modal>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByTestId('modal-child')).toBeTruthy()
  })

  it.each(MODAL_LAYOUT_ALIGNMENTS)(
    'should render children when alignment is %s (forwarded to AdaptiveWebModal)',
    async (alignment) => {
      renderModalWeb(
        <Modal isModalOpen alignment={alignment} name={TEST_MODAL_NAME}>
          <div data-testid={`modal-child-${alignment}`}>child</div>
        </Modal>,
      )

      await act(async () => {
        await Promise.resolve()
      })

      expect(screen.getByTestId(`modal-child-${alignment}`)).toBeTruthy()
    },
  )

  it('should blur the active element when the modal opens', async () => {
    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    expect(document.activeElement).toBe(input)

    renderModalWeb(
      <Modal isModalOpen name={TEST_MODAL_NAME}>
        <div>child</div>
      </Modal>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(document.activeElement).not.toBe(input)
    input.remove()
  })

  it('should unmount children after exit fallback when the modal closes', async () => {
    jest.useFakeTimers()

    const { rerender } = renderModalWeb(
      <Modal isModalOpen name={TEST_MODAL_NAME}>
        <div data-testid="modal-child">child</div>
      </Modal>,
    )

    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByTestId('modal-child')).toBeTruthy()

    rerender(
      <SharedUIUniswapProvider>
        <Modal isModalOpen={false} name={TEST_MODAL_NAME}>
          <div data-testid="modal-child">child</div>
        </Modal>
      </SharedUIUniswapProvider>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      jest.advanceTimersByTime(WEB_MODAL_EXIT_FALLBACK_MS)
    })

    expect(screen.queryByTestId('modal-child')).toBeNull()
    jest.useRealTimers()
  })

  it('should render detached sheet children when open', async () => {
    renderModalWeb(
      <BottomSheetDetachedModal isModalOpen name={TEST_MODAL_NAME}>
        <div data-testid="detached-child">detached</div>
      </BottomSheetDetachedModal>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByTestId('detached-child')).toBeTruthy()
  })

  it('should use dialog branch for alignment top at narrow viewport (MOB-2526)', async () => {
    const restoreMatchMedia = installNarrowViewportForTamaguiSm()

    try {
      renderModalWeb(
        <Modal isModalOpen alignment="top" name={TEST_MODAL_NAME}>
          <div data-testid="modal-top-dialog">top</div>
        </Modal>,
      )

      await act(async () => {
        await Promise.resolve()
      })

      expect(screen.getByTestId('modal-top-dialog')).toBeTruthy()
      await waitFor(() => {
        expect(queryModalDialogScrim()).toBeTruthy()
      })
    } finally {
      restoreMatchMedia()
    }
  })

  it('should render center-aligned modal at narrow viewport via sheet path (MOB-2526)', async () => {
    const restoreMatchMedia = installNarrowViewportForTamaguiSm()

    try {
      renderModalWeb(
        <Modal isModalOpen alignment="center" name={TEST_MODAL_NAME}>
          <div data-testid="modal-center-sheet">center</div>
        </Modal>,
      )

      await act(async () => {
        await Promise.resolve()
      })

      expect(screen.getByTestId('modal-center-sheet')).toBeTruthy()
    } finally {
      restoreMatchMedia()
    }
  })

  it('should blur focus under aria-hidden when a nested modal opens over another', async () => {
    jest.useFakeTimers()

    const { rerender } = renderModalWeb(
      <Modal isModalOpen name={TEST_MODAL_NAME}>
        <input data-testid="underlying-search" />
      </Modal>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    const underlyingSearch = screen.getByTestId('underlying-search') as HTMLInputElement
    underlyingSearch.focus()
    expect(document.activeElement).toBe(underlyingSearch)

    rerender(
      <SharedUIUniswapProvider>
        <Modal isModalOpen name={TEST_MODAL_NAME}>
          <input data-testid="underlying-search" />
        </Modal>
        <Modal isModalOpen name="token-warning-modal">
          <button type="button">Acknowledge</button>
        </Modal>
      </SharedUIUniswapProvider>,
    )

    await act(async () => {
      jest.runAllTimers()
      await Promise.resolve()
    })

    expect(document.activeElement).not.toBe(underlyingSearch)
    jest.useRealTimers()
  })
})

/**
 * Integration: package `jest-setup.js` maps `uniswap/src/components/modals/Modal` → `Modal.native.tsx`.
 * Real `@gorhom/bottom-sheet` + providers (MOB-2526 `alignment` accepted on native).
 */
jest.mock('@gorhom/bottom-sheet', () => {
  const actual = jest.requireActual('@gorhom/bottom-sheet')
  return {
    ...actual,
    BottomSheetBackdrop: (): null => null,
  }
})

import { BottomSheetModalProvider } from '@gorhom/bottom-sheet'
import { act } from '@testing-library/react-native'
import type { ReactElement } from 'react'
import { Text } from 'react-native'
import { BottomSheetDetachedModal, Modal } from 'uniswap/src/components/modals/Modal'
import { Modal as NativeModalImplementation } from 'uniswap/src/components/modals/Modal.native'
import { MODAL_LAYOUT_ALIGNMENTS } from 'uniswap/src/components/modals/modalAlignmentConstants'
import { ModalName } from 'uniswap/src/features/telemetry/constants'
import { flushAsyncQueryUpdates } from 'uniswap/src/test/flushAsyncQueryUpdates'
import { renderWithProviders } from 'uniswap/src/test/render'

function renderNativeModal(ui: ReactElement): ReturnType<typeof renderWithProviders> {
  return renderWithProviders(<BottomSheetModalProvider>{ui}</BottomSheetModalProvider>)
}

describe('Modal native integration (MOB-2526)', () => {
  beforeAll(() => {
    if (
      typeof (Object.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect !==
      'function'
    ) {
      // eslint-disable-next-line no-extend-native -- Jest/RN: gorhom reads layout from ancestors; test-only stub.
      Object.defineProperty(Object.prototype, 'getBoundingClientRect', {
        value: () => ({ x: 0, y: 0, width: 0, height: 0, left: 0, right: 0, top: 0, bottom: 0 }),
        configurable: true,
      })
    }
  })

  afterEach(async () => {
    await flushAsyncQueryUpdates()
  })

  it('should resolve the barrel Modal import to the native implementation', () => {
    expect(Modal).toBe(NativeModalImplementation)
  })

  it('should render null when isModalOpen is false', () => {
    const { queryByText } = renderNativeModal(
      <Modal isModalOpen={false} name={ModalName.CurrencySearch}>
        <Text>modal-child</Text>
      </Modal>,
    )

    expect(queryByText('modal-child')).toBeNull()
  })

  it.each(MODAL_LAYOUT_ALIGNMENTS)(
    'should present sheet children when open with alignment %s',
    async (alignment) => {
      const { findByText } = renderNativeModal(
        <Modal
          isModalOpen
          alignment={alignment}
          name={ModalName.CurrencySearch}
          onClose={jest.fn()}
        >
          <Text>modal-child-{alignment}</Text>
        </Modal>,
      )

      await act(async () => {
        await Promise.resolve()
      })

      expect(await findByText(`modal-child-${alignment}`)).toBeTruthy()
    },
  )

  it('should present BottomSheetDetachedModal children when open', async () => {
    const { findByText } = renderNativeModal(
      <BottomSheetDetachedModal isModalOpen alignment="top" name={ModalName.CurrencySearch}>
        <Text>detached-child</Text>
      </BottomSheetDetachedModal>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(await findByText('detached-child')).toBeTruthy()
  })
})

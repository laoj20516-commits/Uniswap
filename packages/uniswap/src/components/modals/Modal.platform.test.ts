import { ModalName } from 'uniswap/src/features/telemetry/constants'
import { PlatformSplitStubError } from 'utilities/src/errors'

const minimalModalProps = {
  name: ModalName.CurrencySearch,
  children: null,
} as const

/** Load `Modal.tsx` stub (not `.native` — Jest `defaultPlatform: ios` prefers platform files). */
function loadPlatformModalStub(): typeof import('uniswap/src/components/modals/Modal') {
  return jest.requireActual(
    'uniswap/src/components/modals/Modal.tsx',
  ) as typeof import('uniswap/src/components/modals/Modal')
}

describe('Modal platform stub (Modal.tsx)', () => {
  it('should throw PlatformSplitStubError when Modal is invoked without a platform implementation', () => {
    const { Modal } = loadPlatformModalStub()
    expect(() => Modal(minimalModalProps)).toThrow(PlatformSplitStubError)
  })

  it('should throw PlatformSplitStubError when BottomSheetDetachedModal is invoked without a platform implementation', () => {
    const { BottomSheetDetachedModal } = loadPlatformModalStub()
    expect(() => BottomSheetDetachedModal(minimalModalProps)).toThrow(PlatformSplitStubError)
  })

  it('should throw PlatformSplitStubError when BottomSheetTextInput is invoked without a platform implementation', () => {
    const { BottomSheetTextInput } = loadPlatformModalStub()
    expect(() => BottomSheetTextInput({} as never)).toThrow(PlatformSplitStubError)
  })
})

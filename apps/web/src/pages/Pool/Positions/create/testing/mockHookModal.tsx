import { Flex } from 'ui/src'

/**
 * Shared HookModal test double for create-position step tests.
 * Use a named function component (not `jest.fn`) so RTL mounts stub controls in the DOM.
 */
export const mockRecordHookModal = jest.fn()

type MockHookModalProps = {
  isOpen: boolean
  address: string
  onContinue: () => void
  onClearHook: () => void
}

export function MockHookModal({ isOpen, address, onContinue, onClearHook }: MockHookModalProps) {
  mockRecordHookModal({ isOpen, address, onContinue, onClearHook })
  return (
    <Flex data-testid="hook-modal-stub" data-open={String(isOpen)} data-address={address}>
      <button type="button" data-testid="hook-modal-continue" onClick={onContinue}>
        continue
      </button>
      <button type="button" data-testid="hook-modal-clear" onClick={onClearHook}>
        clear
      </button>
    </Flex>
  )
}

export function getLastMockHookModalProps(): MockHookModalProps | undefined {
  return mockRecordHookModal.mock.calls.at(-1)?.[0] as MockHookModalProps | undefined
}

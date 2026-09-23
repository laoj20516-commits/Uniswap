import type { ModalState } from 'hooks/useModalState'

export function createMockModalState(overrides: Partial<ModalState> = {}): ModalState {
  return {
    isOpen: false,
    openModal: jest.fn(),
    closeModal: jest.fn(),
    onClose: jest.fn(),
    toggleModal: jest.fn(),
    ...overrides,
  }
}

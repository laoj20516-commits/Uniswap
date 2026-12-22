import type { TransactionSettingsContextState } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { initialTransactionSettingsState } from 'uniswap/src/features/transactions/components/settings/slice'

export function createMockTransactionSettingsContextState(
  overrides: Partial<TransactionSettingsContextState> = {},
): TransactionSettingsContextState {
  return {
    ...initialTransactionSettingsState,
    updateTransactionSettings: jest.fn(),
    ...overrides,
  }
}

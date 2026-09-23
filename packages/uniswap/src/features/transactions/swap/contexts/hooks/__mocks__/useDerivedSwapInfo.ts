import type { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'
import type { TransactionState } from 'uniswap/src/features/transactions/types/transactionState'

/** Manual mock — enable with `jest.mock('…/useDerivedSwapInfo')` (no factory). */
export const useDerivedSwapInfo = jest.fn<
  DerivedSwapInfo,
  [TransactionState & { isDebouncing?: boolean }]
>()

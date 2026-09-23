import type { SwapFormContextState } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'
import {
  useOptionalSwapFormContext,
  useSwapFormContext,
} from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'

/**
 * Inject {@link SwapFormContextState} in tests.
 *
 * Prerequisite (hoisted): `jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext')`
 * — uses `contexts/__mocks__/SwapFormContext.tsx` (real provider + stubbed hooks).
 */
export function mockSwapFormContextState(state: SwapFormContextState): void {
  jest.mocked(useSwapFormContext).mockReturnValue(state)
}

export function mockOptionalSwapFormContextState(state: SwapFormContextState | undefined): void {
  jest.mocked(useOptionalSwapFormContext).mockReturnValue(state)
}

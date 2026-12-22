import { useDerivedSwapInfo } from 'uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo'
import type { DerivedSwapInfo } from 'uniswap/src/features/transactions/swap/types/derivedSwapInfo'

/**
 * Set {@link useDerivedSwapInfo} return value in tests.
 *
 * Prerequisite (hoisted): `jest.mock('uniswap/src/features/transactions/swap/contexts/hooks/useDerivedSwapInfo')`
 * — uses `contexts/hooks/__mocks__/useDerivedSwapInfo.ts` (no factory `require`, safe for apps/web ESLint).
 */
export function mockDerivedSwapInfo(derivedSwapInfo: DerivedSwapInfo): void {
  jest.mocked(useDerivedSwapInfo).mockReturnValue(derivedSwapInfo)
}

import type { SwapFormContextState } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'

const actual = jest.requireActual<typeof import('../SwapFormContext')>('../SwapFormContext')

/** Manual mock — enable with `jest.mock('…/SwapFormContext')` (no factory). */
export const useSwapFormContext = jest.fn<SwapFormContextState, []>()
export const useOptionalSwapFormContext = jest.fn<SwapFormContextState | undefined, []>()

export const SwapFormContextProvider = actual.SwapFormContextProvider
export const SwapFormContext = actual.SwapFormContext
export const getDefaultState = actual.getDefaultState
export type { SwapFormState, SwapFormContextState } from 'uniswap/src/features/transactions/swap/contexts/SwapFormContext'

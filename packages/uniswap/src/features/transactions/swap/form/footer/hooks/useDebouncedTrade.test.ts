import { act, renderHook } from '@testing-library/react-native'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { SWAP_FORM_DEBOUNCE_TIME_MS } from 'uniswap/src/features/transactions/swap/constants'
import { useDebouncedTrade } from 'uniswap/src/features/transactions/swap/form/footer/hooks/useDebouncedTrade'
import type { IndicativeTrade, Trade } from 'uniswap/src/features/transactions/swap/types/trade'
import {
  createMockCurrencyAmount,
  createMockTradeWithStatus,
} from 'uniswap/src/test/fixtures/transactions/swap'
import { createMockSwapFormContextState } from 'uniswap/src/test/fixtures/transactions/swapFormContext'
import { mockSwapFormContextState } from 'uniswap/src/test/mocks/swapFormContextModule'

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext')

const mockTrade = { slippageTolerance: 0.5 } as Trade
const mockIndicativeTrade = { slippageTolerance: 1 } as IndicativeTrade

const defaultInputAmount = createMockCurrencyAmount(USDC_MAINNET, '1000000')
const defaultOutputAmount = createMockCurrencyAmount(DAI, '1000000000000000000')

function mockSwapFormTrade(tradeState: {
  trade?: Trade
  indicativeTrade?: IndicativeTrade
  isLoading?: boolean
  isFetching?: boolean
}): void {
  mockSwapFormContextState(
    createMockSwapFormContextState({
      derivedSwapInfo: {
        trade: createMockTradeWithStatus(defaultInputAmount, defaultOutputAmount, {
          trade: tradeState.trade ?? null,
          indicativeTrade: tradeState.indicativeTrade,
          isLoading: tradeState.isLoading ?? false,
          isFetching: tradeState.isFetching,
        }),
      },
    }),
  )
}

describe('useDebouncedTrade', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should debounce trade updates and keep the previous trade while loading', () => {
    mockSwapFormTrade({ trade: mockTrade })
    const { result, rerender } = renderHook(() => useDebouncedTrade())

    act(() => {
      jest.advanceTimersByTime(SWAP_FORM_DEBOUNCE_TIME_MS)
    })
    expect(result.current).toBe(mockTrade)

    mockSwapFormTrade({ trade: { slippageTolerance: 2 } as Trade, isLoading: true })
    rerender({})

    expect(result.current).toBe(mockTrade)

    act(() => {
      jest.advanceTimersByTime(SWAP_FORM_DEBOUNCE_TIME_MS)
    })
    expect(result.current).toEqual({ slippageTolerance: 2 })
  })

  it('should prefer indicative trade when classic trade is absent', () => {
    mockSwapFormTrade({ indicativeTrade: mockIndicativeTrade })

    const { result } = renderHook(() => useDebouncedTrade())

    act(() => {
      jest.advanceTimersByTime(SWAP_FORM_DEBOUNCE_TIME_MS)
    })

    expect(result.current).toBe(mockIndicativeTrade)
  })

  it('should clear trade after loading finishes with no quote', () => {
    mockSwapFormTrade({ trade: mockTrade })
    const { result, rerender } = renderHook(() => useDebouncedTrade())

    act(() => {
      jest.advanceTimersByTime(SWAP_FORM_DEBOUNCE_TIME_MS)
    })

    mockSwapFormTrade({ isLoading: false })
    rerender({})

    act(() => {
      jest.advanceTimersByTime(SWAP_FORM_DEBOUNCE_TIME_MS)
    })

    expect(result.current).toBeUndefined()
  })
})

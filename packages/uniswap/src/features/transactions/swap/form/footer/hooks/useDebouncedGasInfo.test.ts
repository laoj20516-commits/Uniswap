import { act, renderHook } from '@testing-library/react-native'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SWAP_FORM_DEBOUNCE_TIME_MS } from 'uniswap/src/features/transactions/swap/constants'
import { useSwapTxContext } from 'uniswap/src/features/transactions/swap/contexts/SwapTxContext'
import { useDebouncedGasInfo } from 'uniswap/src/features/transactions/swap/form/footer/hooks/useDebouncedGasInfo'
import { useSwapTxGasQueryMeta } from 'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/hooks'
import {
  createMockCurrencyAmount,
  createMockTradeWithStatus,
} from 'uniswap/src/test/fixtures/transactions/swap'
import { createMockSwapFormContextState } from 'uniswap/src/test/fixtures/transactions/swapFormContext'
import { mockSwapFormContextState } from 'uniswap/src/test/mocks/swapFormContextModule'
import { CurrencyField } from 'uniswap/src/types/currency'

const defaultInputAmount = createMockCurrencyAmount(USDC_MAINNET, '1000000')
const defaultOutputAmount = createMockCurrencyAmount(DAI, '1000000000000000000')

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext')

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapTxContext', () => ({
  useSwapTxContext: jest.fn(),
}))

jest.mock(
  'uniswap/src/features/transactions/swap/review/services/swapTxAndGasInfoService/hooks',
  () => ({
    useSwapTxGasQueryMeta: jest.fn(),
  }),
)

jest.mock('uniswap/src/features/gas/hooks', () => ({
  useFormattedUniswapXGasFeeInfo: jest.fn(() => undefined),
  useGasFeeFormattedDisplayAmounts: jest.fn(),
  useGasFeeHighRelativeToValue: jest.fn(() => false),
}))

const { useGasFeeFormattedDisplayAmounts } = jest.requireMock('uniswap/src/features/gas/hooks') as {
  useGasFeeFormattedDisplayAmounts: jest.Mock
}

function setupMocks({
  gasFeeFormatted,
  tradeLoading,
  isSwapTxGasSkeleton,
}: {
  gasFeeFormatted?: string
  tradeLoading?: boolean
  isSwapTxGasSkeleton?: boolean
}): void {
  mockSwapFormContextState(
    createMockSwapFormContextState({
      derivedSwapInfo: {
        chainId: UniverseChainId.Mainnet,
        currencyAmountsUSDValue: {
          [CurrencyField.INPUT]: undefined,
          [CurrencyField.OUTPUT]: undefined,
        },
        currencyAmounts: { [CurrencyField.INPUT]: undefined, [CurrencyField.OUTPUT]: undefined },
        exactCurrencyField: CurrencyField.INPUT,
        trade: createMockTradeWithStatus(defaultInputAmount, defaultOutputAmount, {
          trade: null,
          isLoading: tradeLoading ?? false,
          isFetching: false,
        }),
      },
    }),
  )

  jest.mocked(useSwapTxContext).mockReturnValue({
    gasFee: { isLoading: false, error: null, value: '1' },
  } as ReturnType<typeof useSwapTxContext>)

  jest.mocked(useSwapTxGasQueryMeta).mockReturnValue({
    isPlaceholderData: false,
    isHookPlaceholderData: false,
    isSwapTxGasSkeleton: isSwapTxGasSkeleton ?? false,
  })

  useGasFeeFormattedDisplayAmounts.mockReturnValue({
    gasFeeFormatted,
    gasFeeUSD: gasFeeFormatted ? 1 : undefined,
  })
}

describe('useDebouncedGasInfo', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('should debounce fiat gas display and report loading while debouncing', () => {
    setupMocks({ gasFeeFormatted: '$1.00' })
    const { result, rerender } = renderHook(() => useDebouncedGasInfo())

    act(() => {
      jest.advanceTimersByTime(SWAP_FORM_DEBOUNCE_TIME_MS)
    })
    expect(result.current.fiatPriceFormatted).toBe('$1.00')
    expect(result.current.isLoading).toBe(false)

    setupMocks({ gasFeeFormatted: '$2.00' })
    rerender({})
    expect(result.current.isLoading).toBe(true)
    expect(result.current.fiatPriceFormatted).toBe('$1.00')

    act(() => {
      jest.advanceTimersByTime(SWAP_FORM_DEBOUNCE_TIME_MS)
    })
    expect(result.current.fiatPriceFormatted).toBe('$2.00')
    expect(result.current.isLoading).toBe(false)
  })

  it('should include swap tx gas skeleton in loading state', () => {
    setupMocks({ isSwapTxGasSkeleton: true })
    const { result } = renderHook(() => useDebouncedGasInfo())

    expect(result.current.isLoading).toBe(true)
    expect(result.current.swapTxGasQueryMeta?.isSwapTxGasSkeleton).toBe(true)
  })
})

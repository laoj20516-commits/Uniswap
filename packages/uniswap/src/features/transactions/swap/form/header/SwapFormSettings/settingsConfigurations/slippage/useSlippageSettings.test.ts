import { renderHook } from '@testing-library/react-native'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { useTransactionSettingsContext } from 'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext'
import { useSlippageSettings } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/settingsConfigurations/slippage/useSlippageSettings'
import type { SwapFormSettingsSlippageParams } from 'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/swapFormSettingsSlippageParamsContext'
import {
  createMockCurrencyAmount,
  createMockDerivedSwapInfo,
  createMockTradeWithSlippageTolerance,
} from 'uniswap/src/test/fixtures/transactions/swap'
import { createMockSwapFormContextState } from 'uniswap/src/test/fixtures/transactions/swapFormContext'
import { createMockTransactionSettingsContextState } from 'uniswap/src/test/fixtures/transactions/transactionSettingsContext'
import { mockOptionalSwapFormContextState } from 'uniswap/src/test/mocks/swapFormContextModule'

jest.mock('uniswap/src/features/transactions/swap/contexts/SwapFormContext')

jest.mock(
  'uniswap/src/features/transactions/swap/form/header/SwapFormSettings/swapFormSettingsSlippageParamsContext',
  (): {
    useSwapFormSettingsSlippageParams: (
      localParams?: SwapFormSettingsSlippageParams,
    ) => SwapFormSettingsSlippageParams
  } => ({
    useSwapFormSettingsSlippageParams: (
      localParams?: SwapFormSettingsSlippageParams,
    ): SwapFormSettingsSlippageParams => localParams ?? {},
  }),
)

jest.mock(
  'uniswap/src/features/transactions/components/settings/contexts/TransactionSettingsContext',
  () => ({
    useTransactionSettingsContext: jest.fn(),
  }),
)

jest.mock('react-i18next', () => ({
  useTranslation: (): { t: (key: string) => string } => ({
    t: (key: string): string => key,
  }),
}))

jest.mock('ui/src/components/buttons/PlusMinusButton', () => ({
  PlusMinusButtonType: { Plus: 'plus', Minus: 'minus' },
}))

jest.mock('react-native-reanimated', () => jest.requireActual('react-native-reanimated/mock'))

jest.mock('ui/src/animations/errorShakeAnimation', () => ({
  errorShakeAnimation: jest.fn(),
}))

const updateTransactionSettings = jest.fn()

const defaultInputAmount = createMockCurrencyAmount(USDC_MAINNET, '1000000')
const defaultOutputAmount = createMockCurrencyAmount(DAI, '1000000000000000000')

function mockSwapFormContextWithSlippage(slippageTolerance: number): void {
  mockOptionalSwapFormContextState(
    createMockSwapFormContextState({
      derivedSwapInfo: createMockDerivedSwapInfo(
        USDC_MAINNET,
        DAI,
        '1000000',
        '1000000000000000000',
        {
          trade: createMockTradeWithSlippageTolerance(
            defaultInputAmount,
            defaultOutputAmount,
            slippageTolerance,
          ),
        },
      ),
    }),
  )
}

describe('useSlippageSettings', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(useTransactionSettingsContext).mockReturnValue(
      createMockTransactionSettingsContextState({
        customSlippageTolerance: undefined,
        autoSlippageTolerance: 0.5,
        updateTransactionSettings,
      }),
    )
    mockOptionalSwapFormContextState(undefined)
  })

  it('should use autoSlippageToleranceOverride when swap context is absent', () => {
    const { result } = renderHook(() => useSlippageSettings({ autoSlippageToleranceOverride: 2.5 }))

    expect(result.current.autoSlippageTolerance).toBe(2.5)
  })

  it('should prefer trade auto slippage when swap context is present', () => {
    mockSwapFormContextWithSlippage(1.25)

    const { result } = renderHook(() => useSlippageSettings())

    expect(result.current.autoSlippageTolerance).toBe(1.25)
  })

  it('should sync trade auto slippage into transaction settings when auto mode is enabled', () => {
    mockSwapFormContextWithSlippage(1.75)

    renderHook(() => useSlippageSettings())

    expect(updateTransactionSettings).toHaveBeenCalledWith({ autoSlippageTolerance: 1.75 })
  })

  it('should use bridge trade slippage of zero', () => {
    const { result } = renderHook(() => useSlippageSettings({ isBridgeTrade: true }))

    expect(result.current.currentSlippageTolerance).toBe(0)
  })

  it('should not sync trade slippage when custom slippage is set', () => {
    jest.mocked(useTransactionSettingsContext).mockReturnValue(
      createMockTransactionSettingsContextState({
        customSlippageTolerance: 3,
        autoSlippageTolerance: 0.5,
        updateTransactionSettings,
      }),
    )

    mockSwapFormContextWithSlippage(1.75)

    renderHook(() => useSlippageSettings())

    expect(updateTransactionSettings).not.toHaveBeenCalled()
  })
})

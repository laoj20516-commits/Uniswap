import { Percent } from '@uniswap/sdk-core'
import { LimitFormFeeSection } from 'pages/Swap/Limit/LimitFormFeeSection'
import { LimitContext } from 'state/limit/LimitContext'
import { render, screen, within } from 'test-utils/render'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { LimitsExpiry } from 'uniswap/src/types/limits'
import { SwapTab } from 'uniswap/src/types/screens/interface'

jest.mock('hooks/useUSDPrice', () => ({
  useCurrencyAmountFiatValue: () => ({ data: undefined, isLoading: false }),
}))

jest.mock('state/swap/useSwapContext', () => ({
  useSwapAndLimitContext: jest.fn(),
}))

import { useSwapAndLimitContext } from 'state/swap/useSwapContext'

const mockUseSwapAndLimitContext = useSwapAndLimitContext as jest.MockedFunction<
  typeof useSwapAndLimitContext
>

const baseSwapContext = {
  currencyState: { inputCurrency: DAI, outputCurrency: USDC_MAINNET },
  setCurrencyState: jest.fn(),
  currentTab: SwapTab.Limit,
  setCurrentTab: jest.fn(),
}

function renderWithLimitContext(derivedLimitInfo: {
  currencyBalances: Record<string, unknown>
  parsedAmounts: Record<string, unknown>
  fee?: {
    percent: Percent
    amount: string
    recipient: string
  }
}) {
  return render(
    <LimitContext.Provider
      value={{
        limitState: {
          inputAmount: '',
          limitPrice: '',
          limitPriceEdited: false,
          limitPriceInverted: false,
          outputAmount: '',
          expiry: LimitsExpiry.Week,
          isInputAmountFixed: true,
        },
        setLimitState: jest.fn(),
        derivedLimitInfo,
      }}
    >
      <LimitFormFeeSection />
    </LimitContext.Provider>,
  )
}

describe('LimitFormFeeSection', () => {
  let consoleErrorSpy: jest.SpyInstance

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockUseSwapAndLimitContext.mockReturnValue(
      baseSwapContext as unknown as ReturnType<typeof useSwapAndLimitContext>,
    )
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('should not render fee section when derivedLimitInfo.fee is undefined', () => {
    renderWithLimitContext({
      currencyBalances: {},
      parsedAmounts: {},
      fee: undefined,
    })
    expect(screen.queryByTestId('limit-form-fee-section')).not.toBeInTheDocument()
  })

  it('should render fee row when derivedLimitInfo.fee and outputCurrency are set', () => {
    renderWithLimitContext({
      currencyBalances: {},
      parsedAmounts: {},
      fee: {
        percent: new Percent(25, 10_000),
        amount: '1000',
        recipient: '0x0000000000000000000000000000000000000002',
      },
    })
    const section = screen.getByTestId('limit-form-fee-section')
    expect(section).toBeInTheDocument()
    // Label splits "Fee" and "(0.25%)" across text nodes; use substring match.
    expect(within(section).getByText('Fee', { exact: false })).toBeInTheDocument()
  })

  it('should not render when fee is set but outputCurrency is missing', () => {
    mockUseSwapAndLimitContext.mockReturnValue({
      ...baseSwapContext,
      currencyState: { inputCurrency: DAI, outputCurrency: undefined },
    } as unknown as ReturnType<typeof useSwapAndLimitContext>)

    renderWithLimitContext({
      currencyBalances: {},
      parsedAmounts: {},
      fee: {
        percent: new Percent(25, 10_000),
        amount: '1000',
        recipient: '0x0000000000000000000000000000000000000002',
      },
    })
    expect(screen.queryByTestId('limit-form-fee-section')).not.toBeInTheDocument()
  })
})

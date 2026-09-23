import { Percent } from '@uniswap/sdk-core'
import { LimitFormFeeSection } from 'pages/Swap/Limit/LimitFormFeeSection'
import { LimitContext } from 'state/limit/LimitContext'
import { screen, within } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { DAI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { LimitsExpiry } from 'uniswap/src/types/limits'
import { SwapTab } from 'uniswap/src/types/screens/interface'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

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

async function renderWithLimitContext(derivedLimitInfo: {
  currencyBalances: Record<string, unknown>
  parsedAmounts: Record<string, unknown>
  fee?: {
    percent: Percent
    amount: string
    recipient: string
  }
}) {
  return renderAndFlush(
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

  it('should not render fee section when derivedLimitInfo.fee is undefined', async () => {
    await renderWithLimitContext({
      currencyBalances: {},
      parsedAmounts: {},
      fee: undefined,
    })
    expect(screen.queryByTestId(TestID.LimitFormFeeSection)).not.toBeInTheDocument()
  })

  it('should render fee row when derivedLimitInfo.fee and outputCurrency are set', async () => {
    await renderWithLimitContext({
      currencyBalances: {},
      parsedAmounts: {},
      fee: {
        percent: new Percent(25, 10_000),
        amount: '1000',
        recipient: '0x0000000000000000000000000000000000000002',
      },
    })
    const section = screen.getByTestId(TestID.LimitFormFeeSection)
    expect(section).toBeInTheDocument()
    // Label splits "Fee" and "(0.25%)" across text nodes; use substring match.
    expect(within(section).getByText('Fee', { exact: false })).toBeInTheDocument()
  })

  it('should not render when fee is set but outputCurrency is missing', async () => {
    mockUseSwapAndLimitContext.mockReturnValue({
      ...baseSwapContext,
      currencyState: { inputCurrency: DAI, outputCurrency: null },
    } as unknown as ReturnType<typeof useSwapAndLimitContext>)

    await renderWithLimitContext({
      currencyBalances: {},
      parsedAmounts: {},
      fee: {
        percent: new Percent(25, 10_000),
        amount: '1000',
        recipient: '0x0000000000000000000000000000000000000002',
      },
    })
    expect(screen.queryByTestId(TestID.LimitFormFeeSection)).not.toBeInTheDocument()
  })
})

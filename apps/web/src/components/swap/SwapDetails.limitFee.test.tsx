import { Percent } from '@uniswap/sdk-core'
import { SwapDetails } from 'components/swap/SwapDetails'
import { LIMIT_ORDER_TRADE, TEST_ALLOWED_SLIPPAGE } from 'test-utils/constants'
import { render, screen } from 'test-utils/render'

jest.mock('hooks/useUSDPrice', () => ({
  useCurrencyAmountFiatValue: () => ({ data: undefined, isLoading: false }),
  useUSDPrice: () => ({ data: undefined, isLoading: false }),
}))

describe('SwapDetails limit + derivedLimitSwapFee', () => {
  let consoleErrorSpy: jest.SpyInstance

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('shows fee percent from derivedLimitSwapFee when trade has no swapFee', () => {
    const derivedLimitSwapFee = {
      percent: new Percent(40, 10_000),
      amount: '0',
      recipient: '0x0000000000000000000000000000000000000456',
    }
    render(
      <SwapDetails
        isLoading
        trade={LIMIT_ORDER_TRADE}
        allowedSlippage={TEST_ALLOWED_SLIPPAGE}
        swapResult={undefined}
        onConfirm={jest.fn()}
        swapErrorMessage={undefined}
        disabledConfirm={false}
        fiatValueInput={{
          data: undefined,
          isLoading: false,
        }}
        fiatValueOutput={{
          data: undefined,
          isLoading: false,
        }}
        showAcceptChanges={false}
        onAcceptChanges={jest.fn()}
        derivedLimitSwapFee={derivedLimitSwapFee}
      />,
    )
    // Label renders "Fee" and "(0.4%)" as sibling text nodes; default getByText is exact match on whole node.
    expect(screen.getByText(/Fee\s*\(0\.4%\)/)).toBeInTheDocument()
  })
})

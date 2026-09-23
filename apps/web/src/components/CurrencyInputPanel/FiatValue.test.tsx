import { CurrencyAmount } from '@uniswap/sdk-core'
import { FiatValue } from 'components/CurrencyInputPanel/FiatValue'
import { WETH } from 'uniswap/src/test/fixtures'
import { renderInterfaceUI, screen } from 'test-utils/renderInterfaceUI'

describe('FiatValue', () => {
  const oneWei = CurrencyAmount.fromRawAmount(WETH, 1)

  it('should render formatted fiat amount when data is zero', () => {
    renderInterfaceUI(
      <FiatValue
        fiatValue={{ data: 0, isLoading: false }}
        currencyAmount={CurrencyAmount.fromRawAmount(WETH, 0)}
        testId="fiat-value-test"
      />,
    )

    expect(screen.getByTestId('fiat-value-test')).toHaveTextContent('$0.00')
  })

  it('should hide fiat subtext when there is no parsed amount and no USD quote', () => {
    renderInterfaceUI(
      <FiatValue fiatValue={{ data: undefined, isLoading: false }} testId="fiat-value-test" />,
    )

    expect(screen.queryByTestId('fiat-value-test')).not.toBeInTheDocument()
    expect(screen.queryByText('-')).not.toBeInTheDocument()
  })

  it('should show unavailable copy when amount is positive but USD quote is missing', () => {
    renderInterfaceUI(
      <FiatValue
        fiatValue={{ data: undefined, isLoading: false }}
        currencyAmount={oneWei}
        testId="fiat-value-test"
      />,
    )

    expect(screen.getByTestId('fiat-value-test')).toHaveTextContent('swap.fiatValue.unavailable')
    expect(screen.queryByText('-')).not.toBeInTheDocument()
  })

  it('should show loading skeleton while fiat value is loading', () => {
    const { container } = renderInterfaceUI(
      <FiatValue
        fiatValue={{ data: undefined, isLoading: true }}
        currencyAmount={oneWei}
        testId="fiat-value-test"
      />,
    )

    expect(screen.queryByTestId('fiat-value-test')).not.toBeInTheDocument()
    expect(container.firstChild).not.toBeNull()
  })
})

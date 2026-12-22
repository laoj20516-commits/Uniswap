import 'test-utils/tokens/mocks'

import Error, { PendingModalError } from 'components/ConfirmSwapModal/Error'
import { LIMIT_ORDER_TRADE, TEST_TRADE_EXACT_INPUT } from 'test-utils/constants'
import { renderInterfaceUI, screen } from 'test-utils/renderInterfaceUI'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('components/ConfirmSwapModal/TradeSummary', () => ({
  TradeSummary: () => <div data-testid="trade-summary-stub" />,
}))

describe('ConfirmSwapModal/Error', () => {
  it.each([
    ['classic trade', PendingModalError.CONFIRMATION_ERROR, TEST_TRADE_EXACT_INPUT, 'Swap failed'],
    [
      'classic trade',
      PendingModalError.PERMIT_ERROR,
      TEST_TRADE_EXACT_INPUT,
      'Permit approval failed',
    ],
    [
      'classic trade',
      PendingModalError.TOKEN_APPROVAL_ERROR,
      TEST_TRADE_EXACT_INPUT,
      'Token approval failed',
    ],
    ['classic trade', PendingModalError.WRAP_ERROR, TEST_TRADE_EXACT_INPUT, 'Wrap failed'],
    ['limit order', PendingModalError.CONFIRMATION_ERROR, LIMIT_ORDER_TRADE, 'Limit failed'],
    ['limit order', PendingModalError.WRAP_ERROR, LIMIT_ORDER_TRADE, 'Wrap failed'],
  ])('renders %p correctly, with error= %p', (_, errorType, trade, expectedError) => {
    renderInterfaceUI(<Error errorType={errorType} trade={trade} onRetry={jest.fn()} showTrade={true} />)

    expect(screen.getByTestId(TestID.PendingModalFailureIcon)).toBeInTheDocument()
    expect(screen.getByTestId('trade-summary-stub')).toBeInTheDocument()
    expect(screen.getByText(expectedError)).toBeVisible()
    expect(screen.getByRole('button', { name: /try again/i })).toBeEnabled()
  })
})

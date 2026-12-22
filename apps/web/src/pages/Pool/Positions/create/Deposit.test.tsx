import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { useUpdatedAmountsFromDependentAmount } from 'components/Liquidity/hooks/useDependentAmountFallback'
import { useAccount } from 'hooks/useAccount'
import {
  useCreatePositionContext,
  useCreateTxContext,
  useDepositContext,
  usePriceRangeContext,
} from 'pages/Pool/Positions/create/CreatePositionContext'
import { DepositStep } from 'pages/Pool/Positions/create/Deposit'
import userEvent from '@testing-library/user-event'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import {
  createMockCreatePositionContext,
  createMockCreateTxContext,
  createMockDepositContext,
  createMockPriceRangeContext,
} from 'test-utils/createPositionContextTestDoubles'
import { DAI, WETH } from 'uniswap/src/test/fixtures'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

const openDrawer = jest.fn()

jest.mock('hooks/useAccount')
jest.mock('components/AccountDrawer/MiniPortfolio/hooks')
jest.mock('components/Liquidity/DepositInputForm', () => ({
  DepositInputForm: () => null,
}))
jest.mock('pages/Pool/Positions/create/ConfirmCreatePositionModal', () => ({
  __esModule: true,
  default: () => null,
}))
jest.mock('pages/Pool/Positions/create/CreatePositionContext', () => {
  const actual = jest.requireActual('pages/Pool/Positions/create/CreatePositionContext')
  return {
    ...actual,
    useCreatePositionContext: jest.fn(),
    useDepositContext: jest.fn(),
    usePriceRangeContext: jest.fn(),
    useCreateTxContext: jest.fn(),
  }
})
jest.mock('components/Liquidity/hooks/useDependentAmountFallback')
jest.mock('pages/Pool/Positions/create/CreatePositionModal', () => ({
  CreatePositionModal: () => null,
}))

const useAccountMock = jest.mocked(useAccount)
const useAccountDrawerMock = jest.mocked(useAccountDrawer)
const useCreatePositionContextMock = jest.mocked(useCreatePositionContext)
const useDepositContextMock = jest.mocked(useDepositContext)
const usePriceRangeContextMock = jest.mocked(usePriceRangeContext)
const useCreateTxContextMock = jest.mocked(useCreateTxContext)
const useUpdatedAmountsMock = jest.mocked(useUpdatedAmountsFromDependentAmount)

function setupDepositContexts({ isConnected }: { isConnected: boolean }) {
  useAccountMock.mockReturnValue(
    isConnected
      ? createMockAppAccountConnected({
          address: '0x0000000000000000000000000000000000000001',
          chainId: 1,
        })
      : createMockAppAccountDisconnected(),
  )
  useAccountDrawerMock.mockReturnValue({
    isOpen: false,
    open: openDrawer,
    close: jest.fn(),
    toggle: jest.fn(),
  })
  const baseCreatePositionContext = createMockCreatePositionContext()
  useCreatePositionContextMock.mockReturnValue(
    createMockCreatePositionContext({
      derivedPositionInfo: {
        ...baseCreatePositionContext.derivedPositionInfo,
        currencies: [WETH, DAI],
      },
    }),
  )
  usePriceRangeContextMock.mockReturnValue(createMockPriceRangeContext())
  useDepositContextMock.mockReturnValue(
    createMockDepositContext({
      derivedDepositInfo: {
        formattedAmounts: {},
        currencyAmounts: undefined,
        currencyAmountsUSDValue: {},
        currencyBalances: {},
        error: isConnected ? 'common.noAmount.error' : 'common.connectWallet.button',
      },
    }),
  )
  useCreateTxContextMock.mockReturnValue(createMockCreateTxContext())
  useUpdatedAmountsMock.mockReturnValue({
    updatedFormattedAmounts: {},
    updatedUSDAmounts: {},
    updatedDeposit0Disabled: false,
    updatedDeposit1Disabled: false,
  })
}

describe('DepositStep connect wallet CTA', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should open account drawer when disconnected user presses connect wallet', async () => {
    setupDepositContexts({ isConnected: false })
    const user = userEvent.setup()

    await renderAndFlush(<DepositStep />)

    const button = screen.getByTestId(TestID.CreatePositionDepositButton)
    expect(button).not.toHaveAttribute('aria-disabled', 'true')

    await user.click(button)
    expect(openDrawer).toHaveBeenCalledTimes(1)
  })

  it('should disable review button when connected but deposit is invalid', async () => {
    setupDepositContexts({ isConnected: true })

    await renderAndFlush(<DepositStep />)

    const button = screen.getByTestId(TestID.CreatePositionDepositButton)
    expect(button).toHaveAttribute('aria-disabled', 'true')
  })
})

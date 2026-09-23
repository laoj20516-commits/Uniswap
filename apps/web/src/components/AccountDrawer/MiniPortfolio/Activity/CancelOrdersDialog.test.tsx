import { WETH9 } from '@uniswap/sdk-core'
import {
  CancelOrdersDialog,
  CancellationState,
} from 'components/AccountDrawer/MiniPortfolio/Activity/CancelOrdersDialog'
import { useTransactionGasFee } from 'hooks/useTransactionGasFee'
import { SignatureType, UniswapXOrderDetails } from 'state/signatures/types'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { UniswapXOrderStatus } from 'types/uniswapx'
import { DAI } from 'uniswap/src/constants/tokens'
import { TransactionType } from 'uniswap/src/features/transactions/types/transactionDetails'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const mockOrderDetails: UniswapXOrderDetails = {
  type: SignatureType.SIGN_UNISWAPX_ORDER,
  orderHash: '0x1234',
  status: UniswapXOrderStatus.OPEN,
  swapInfo: {
    isUniswapXOrder: true,
    type: TransactionType.Swap,
    tradeType: 0,
    inputCurrencyId: DAI.address,
    outputCurrencyId: WETH9[UniverseChainId.Mainnet].address,
    inputCurrencyAmountRaw: '252074033564766400000',
    expectedOutputCurrencyAmountRaw: '106841079134757921',
    minimumOutputCurrencyAmountRaw: '106841079134757921',
    settledOutputCurrencyAmountRaw: '106841079134757921',
  },
  encodedOrder: '0xencodedOrder',
  id: '0x1234',
  addedTime: 3,
  chainId: UniverseChainId.Mainnet,
  expiry: 4,
  offerer: '0x1234',
}

jest.mock('hooks/useTransactionGasFee', () => ({
  GasSpeed: { Normal: 'normal', Fast: 'fast', Urgent: 'urgent' },
  useTransactionGasFee: jest.fn(),
}))

jest.mock('components/AccountDrawer/MiniPortfolio/Activity/utils', () => ({
  useCreateCancelTransactionRequest: jest.fn(),
}))

// GasEstimateDisplay → useUSDCValue → useUSDCPrice → useTrade 会发真实报价请求；jsdom 下 XHR 失败会 console.error
// 勿 requireActual(useUSDCPrice)：会经 useTrade → saga 等形成循环依赖；仅 requireActual sdk-core / tokens 安全
jest.mock('uniswap/src/features/transactions/hooks/useUSDCPrice', () => {
  const { CurrencyAmount } = jest.requireActual('@uniswap/sdk-core') as typeof import('@uniswap/sdk-core')
  const { USDC } = jest.requireActual('uniswap/src/constants/tokens') as typeof import('uniswap/src/constants/tokens')
  const fixedUsdcValue = CurrencyAmount.fromRawAmount(USDC, '1500000') // $1.50（6 decimals）
  return {
    STABLECOIN_AMOUNT_OUT: {} as Record<number, never>,
    useUSDCPrice: jest.fn(() => ({ price: undefined, isLoading: false })),
    useUSDCValue: jest.fn(() => fixedUsdcValue),
    useUSDCValueWithStatus: jest.fn(() => ({ value: fixedUsdcValue, isLoading: false })),
  }
})

/** wei string passed to CurrencyAmount.fromRawAmount(nativeOnChain(...), value) */
const MOCK_GAS_FEE_VALUE_WEI = '500000000000000' // 5e14 wei

describe('CancelOrdersDialog', () => {
  beforeEach(() => {
    jest.mocked(useTransactionGasFee).mockReturnValue({
      value: MOCK_GAS_FEE_VALUE_WEI,
      isLoading: false,
    })
  })

  it('should render order cancel correctly', async () => {
    const mockOnCancel = jest.fn()
    const mockOnConfirm = jest.fn()
    await renderAndFlush(
      <CancelOrdersDialog
        onCancel={mockOnCancel}
        onConfirm={mockOnConfirm}
        isVisible={true}
        orders={[mockOrderDetails]}
        cancelState={CancellationState.REVIEWING_CANCELLATION}
      />,
    )

    expect(screen.getByText('Cancel order')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Your swap could execute before cancellation is processed. Your network costs cannot be refunded. Do you wish to proceed?',
      ),
    ).toBeInTheDocument()
  })
  it('should render limit order text', async () => {
    const mockOnCancel = jest.fn()
    const mockOnConfirm = jest.fn()
    await renderAndFlush(
      <CancelOrdersDialog
        onCancel={mockOnCancel}
        onConfirm={mockOnConfirm}
        isVisible={true}
        orders={[{ ...mockOrderDetails, type: SignatureType.SIGN_LIMIT }]}
        cancelState={CancellationState.REVIEWING_CANCELLATION}
      />,
    )

    expect(screen.getByText('Cancel limit')).toBeInTheDocument()
    expect(
      screen.getByText(
        'Your swap could execute before cancellation is processed. Your network costs cannot be refunded. Do you wish to proceed?',
      ),
    ).toBeInTheDocument()
  })
})

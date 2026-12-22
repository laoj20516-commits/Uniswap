import { CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import JSBI from 'jsbi'
import { useDefaultInitialPrice } from 'pages/Pool/Positions/create/hooks/useDefaultInitialPrice'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { PositionField } from 'types/position'
import { PollingInterval } from 'uniswap/src/constants/misc'
import { USDC } from 'uniswap/src/constants/tokens'
import { useTrade } from 'uniswap/src/features/transactions/swap/hooks/useTrade'
import { ETH } from 'uniswap/src/test/fixtures'

jest.mock('uniswap/src/features/transactions/swap/hooks/useTrade', () => ({
  useTrade: jest.fn(),
}))

const useTradeMock = jest.mocked(useTrade)

describe('useDefaultInitialPrice', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should call useTrade with correct parameters', async () => {
    useTradeMock.mockReturnValue({
      trade: null,
      isLoading: false,
      error: null,
      isIndicativeLoading: false,
      indicativeTrade: undefined,
      gasEstimates: undefined,
    })

    const currencies = {
      [PositionField.TOKEN0]: USDC,
      [PositionField.TOKEN1]: ETH,
    }

    await renderHookAndFlush(() => useDefaultInitialPrice({ currencies }))

    expect(useTrade).toHaveBeenNthCalledWith(1, {
      amountSpecified: CurrencyAmount.fromRawAmount(
        currencies[PositionField.TOKEN0],
        JSBI.BigInt(10 ** currencies[PositionField.TOKEN0].decimals),
      ),
      otherCurrency: currencies[PositionField.TOKEN1],
      tradeType: TradeType.EXACT_INPUT,
      pollInterval: PollingInterval.Slow,
      skip: undefined,
    })
  })

  it('should return undefined when useTrade returns an error', async () => {
    useTradeMock.mockReturnValue({
      trade: null,
      isLoading: false,
      error: new Error('test error'),
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const currencies = {
      [PositionField.TOKEN0]: USDC,
      [PositionField.TOKEN1]: ETH,
    }

    const { result } = await renderHookAndFlush(() => useDefaultInitialPrice({ currencies }))

    expect(result.current).toEqual({ price: undefined, isLoading: false })
  })

  it('should return isLoading true when useTrade is loading', async () => {
    useTradeMock.mockReturnValue({
      trade: null,
      isLoading: true,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const currencies = {
      [PositionField.TOKEN0]: USDC,
      [PositionField.TOKEN1]: ETH,
    }

    const { result } = await renderHookAndFlush(() => useDefaultInitialPrice({ currencies }))

    expect(result.current).toEqual({ price: undefined, isLoading: true })
  })

  it('should return price when useTrade returns a trade', async () => {
    useTradeMock.mockReturnValue({
      trade: {
        inputAmount: CurrencyAmount.fromRawAmount(ETH, JSBI.BigInt(1 * 10 ** ETH.decimals)),
        outputAmount: CurrencyAmount.fromRawAmount(USDC, JSBI.BigInt(2000 * 10 ** USDC.decimals)),
      } as any,
      isLoading: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const currencies = {
      [PositionField.TOKEN0]: ETH,
      [PositionField.TOKEN1]: USDC,
    }

    const { result } = await renderHookAndFlush(() => useDefaultInitialPrice({ currencies }))

    expect(result.current.price?.toSignificant(8)).toEqual('2000')
    expect(result.current.price?.invert()?.toSignificant(8)).toEqual('0.0005')
    expect(result.current.isLoading).toEqual(false)
  })
})

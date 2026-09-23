import { Currency, CurrencyAmount, Price, Token, TradeType } from '@uniswap/sdk-core'
import { PollingInterval } from 'uniswap/src/constants/misc'
import { UNI, USDC_MAINNET } from 'uniswap/src/constants/tokens'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import {
  STABLECOIN_AMOUNT_OUT,
  useUSDCPrice,
  useUSDCValue,
  useUSDCValueWithStatus,
} from 'uniswap/src/features/transactions/hooks/useUSDCPrice'
import { useTrade } from 'uniswap/src/features/transactions/swap/hooks/useTrade'
import {
  createMockClassicEthUsdcPriceTrade,
  createMockClassicTradeWithEmptyRoutes,
} from 'uniswap/src/test/fixtures/transactions/classicTrade'
import { createMockUniswapXTrade } from 'uniswap/src/test/fixtures/transactions/swap'
import { renderHook } from 'uniswap/src/test/test-utils'

const ONE_ETH_RAW = '1000000000000000000'
const THREE_THOUSAND_USDC_RAW = '3000000000'

jest.mock('uniswap/src/features/transactions/swap/hooks/useTrade', () => ({
  useTrade: jest.fn(),
}))

const mockUseTrade = jest.mocked(useTrade)

const MAINNET = UniverseChainId.Mainnet
const ETH = NativeCurrency.onChain(MAINNET)
const USDC = USDC_MAINNET

describe('STABLECOIN_AMOUNT_OUT', () => {
  it('should include mainnet USDC quote amount from chainInfo', () => {
    const amount = STABLECOIN_AMOUNT_OUT[UniverseChainId.Mainnet]
    const fromChainInfo = getChainInfo(UniverseChainId.Mainnet).spotPriceStablecoinAmount
    expect(amount.currency.equals(USDC)).toBe(true)
    expect(amount.quotient.toString()).toBe(fromChainInfo.quotient.toString())
    expect(amount.quotient.toString()).toBe('100000000000')
  })
})

describe('useUSDCPrice', () => {
  beforeEach(() => {
    mockUseTrade.mockReset()
    mockUseTrade.mockReturnValue({
      trade: null,
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })
  })

  it('should return undefined price and not loading when chain has no stablecoin mapping', async () => {
    const unknownToken = new Token(
      99_999,
      '0x0000000000000000000000000000000000000001',
      18,
      'UNK',
      'Unknown',
    )

    const { result } = await renderHook(() => useUSDCPrice(unknownToken))

    expect(result.current).toEqual({ price: undefined, isLoading: false })
    expect(mockUseTrade).toHaveBeenCalledWith(
      expect.objectContaining({
        amountSpecified: undefined,
        otherCurrency: unknownToken,
        isUSDQuote: true,
        skip: true,
      }),
    )
  })

  it('should return 1:1 stablecoin price without requesting a USD quote amount', async () => {
    const { result } = await renderHook(() => useUSDCPrice(USDC))

    expect(result.current.isLoading).toBe(false)
    expect(result.current.price?.baseCurrency.equals(USDC)).toBe(true)
    expect(result.current.price?.quoteCurrency.equals(USDC)).toBe(true)
    expect(result.current.price?.toSignificant(6)).toBe('1')
    expect(mockUseTrade).toHaveBeenCalledWith(
      expect.objectContaining({
        amountSpecified: undefined,
        otherCurrency: USDC,
        tradeType: TradeType.EXACT_OUTPUT,
        isUSDQuote: true,
        skip: true,
      }),
    )
  })

  it('should request USD quote with stablecoin output amount and EXACT_OUTPUT for non-stable currencies', async () => {
    await renderHook(() => useUSDCPrice(ETH))

    expect(mockUseTrade).toHaveBeenCalledWith({
      amountSpecified: STABLECOIN_AMOUNT_OUT[MAINNET],
      otherCurrency: ETH,
      tradeType: TradeType.EXACT_OUTPUT,
      pollInterval: PollingInterval.Fast,
      isUSDQuote: true,
      skip: false,
    })
  })

  it('should forward custom pollInterval to useTrade', async () => {
    await renderHook(() => useUSDCPrice(ETH, PollingInterval.Slow))

    expect(mockUseTrade).toHaveBeenCalledWith(
      expect.objectContaining({
        pollInterval: PollingInterval.Slow,
      }),
    )
  })

  it('should derive price from classic trade midPrice when quote succeeds', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const { result } = await renderHook(() => useUSDCPrice(ETH))

    expect(result.current.isLoading).toBe(false)
    expect(result.current.price?.baseCurrency.equals(ETH)).toBe(true)
    expect(result.current.price?.quoteCurrency.equals(USDC)).toBe(true)
    const oneEth = CurrencyAmount.fromRawAmount(ETH, ONE_ETH_RAW)
    const quoted = result.current.price?.quote(oneEth)
    expect(quoted?.currency.equals(USDC)).toBe(true)
    expect(quoted?.quotient.toString()).toBe(THREE_THOUSAND_USDC_RAW)
  })

  it('should return undefined price while loading when trade is not yet available', async () => {
    mockUseTrade.mockReturnValue({
      trade: null,
      isLoading: true,
      isFetching: true,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const { result } = await renderHook(() => useUSDCPrice(ETH))

    expect(result.current).toEqual({ price: undefined, isLoading: true })
  })

  it('should return undefined price when trade is not classic routing', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockUniswapXTrade(USDC, UNI[MAINNET]),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const { result } = await renderHook(() => useUSDCPrice(ETH))

    expect(result.current).toEqual({ price: undefined, isLoading: false })
  })

  it('should stay loading while refetching when trade is not yet available', async () => {
    mockUseTrade.mockReturnValue({
      trade: null,
      isLoading: false,
      isFetching: true,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const { result } = await renderHook(() => useUSDCPrice(ETH))

    expect(result.current).toEqual({ price: undefined, isLoading: true })
  })

  it('should keep last price during background refetch when trade is temporarily invalid', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const { result, rerender } = await renderHook(() => useUSDCPrice(ETH))

    expect(result.current.price?.baseCurrency.equals(ETH)).toBe(true)

    mockUseTrade.mockReturnValue({
      trade: null,
      isLoading: false,
      isFetching: true,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })
    rerender()

    expect(result.current.isLoading).toBe(true)
    expect(result.current.price?.baseCurrency.equals(ETH)).toBe(true)
  })

  it('should clear stale last price when currency changes', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    let currency: Currency = ETH
    const { result, rerender } = await renderHook(() => useUSDCPrice(currency))

    expect(result.current.price?.baseCurrency.equals(ETH)).toBe(true)

    currency = USDC
    rerender()
    expect(result.current.price?.baseCurrency.equals(USDC)).toBe(true)
    expect(result.current.price?.quoteCurrency.equals(USDC)).toBe(true)
  })

  it('should return undefined price when classic trade has no routes', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicTradeWithEmptyRoutes(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const { result } = await renderHook(() => useUSDCPrice(ETH))

    expect(result.current).toEqual({ price: undefined, isLoading: false })
  })
})

describe('useUSDCValue', () => {
  beforeEach(() => {
    mockUseTrade.mockReset()
  })

  it('should return null when currency amount is missing', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const { result } = await renderHook(() => useUSDCValue(undefined))

    expect(result.current).toBeNull()
  })

  it('should quote USDC value from classic midPrice', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const ethAmount = CurrencyAmount.fromRawAmount(ETH, ONE_ETH_RAW)
    const { result } = await renderHook(() => useUSDCValue(ethAmount))

    expect(result.current?.currency.equals(USDC)).toBe(true)
    expect(result.current?.quotient.toString()).toBe(THREE_THOUSAND_USDC_RAW)
  })

  it('should return null when price quote throws', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const quoteSpy = jest.spyOn(Price.prototype, 'quote').mockImplementation(() => {
      throw new Error('quote failed')
    })

    const ethAmount = CurrencyAmount.fromRawAmount(ETH, ONE_ETH_RAW)
    const { result } = await renderHook(() => useUSDCValue(ethAmount))

    expect(result.current).toBeNull()
    quoteSpy.mockRestore()
  })
})

describe('useUSDCValueWithStatus', () => {
  beforeEach(() => {
    mockUseTrade.mockReset()
  })

  it('should return null value and loading flag from useUSDCPrice', async () => {
    mockUseTrade.mockReturnValue({
      trade: null,
      isLoading: true,
      isFetching: true,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const ethAmount = CurrencyAmount.fromRawAmount(ETH, ONE_ETH_RAW)
    const { result } = await renderHook(() => useUSDCValueWithStatus(ethAmount))

    expect(result.current).toEqual({ value: null, isLoading: true })
  })

  it('should return quoted value and isLoading false when price is available', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const ethAmount = CurrencyAmount.fromRawAmount(ETH, ONE_ETH_RAW)
    const { result } = await renderHook(() => useUSDCValueWithStatus(ethAmount))

    expect(result.current.isLoading).toBe(false)
    expect(result.current.value?.currency.equals(USDC)).toBe(true)
    expect(result.current.value?.quotient.toString()).toBe(THREE_THOUSAND_USDC_RAW)
  })

  it('should return null value and not loading when quote throws', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const quoteSpy = jest.spyOn(Price.prototype, 'quote').mockImplementation(() => {
      throw new Error('quote failed')
    })

    const ethAmount = CurrencyAmount.fromRawAmount(ETH, ONE_ETH_RAW)
    const { result } = await renderHook(() => useUSDCValueWithStatus(ethAmount))

    expect(result.current.value).toBeNull()
    expect(result.current.isLoading).toBe(false)
    quoteSpy.mockRestore()
  })

  it('should preserve loading from useUSDCPrice when quote throws while a stale price is shown', async () => {
    mockUseTrade.mockReturnValue({
      trade: createMockClassicEthUsdcPriceTrade(),
      isLoading: false,
      isFetching: false,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })

    const quoteSpy = jest.spyOn(Price.prototype, 'quote').mockImplementation(() => {
      throw new Error('quote failed')
    })

    const ethAmount = CurrencyAmount.fromRawAmount(ETH, ONE_ETH_RAW)
    const { result, rerender } = await renderHook(() => useUSDCValueWithStatus(ethAmount))

    mockUseTrade.mockReturnValue({
      trade: null,
      isLoading: false,
      isFetching: true,
      error: null,
      indicativeTrade: undefined,
      isIndicativeLoading: false,
      gasEstimates: undefined,
    })
    rerender()

    expect(result.current.value).toBeNull()
    expect(result.current.isLoading).toBe(true)
    quoteSpy.mockRestore()
  })
})

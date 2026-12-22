import { Currency, CurrencyAmount, Token, TradeType } from '@uniswap/sdk-core'
import { FeeAmount, Pool, Route } from '@uniswap/v3-sdk'
import { UNI, USDC, USDC_OPTIMISM, USDC_OPTIMISM_LEGACY, WBTC, WRAPPED_NATIVE_CURRENCY } from 'uniswap/src/constants/tokens'
import { ClassicQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { ClassicTrade, Trade } from 'uniswap/src/features/transactions/swap/types/trade'
import { validateTrade } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { CurrencyField } from 'uniswap/src/types/currency'
import { getLogger } from 'utilities/src/logger/logger'

jest.mock('utilities/src/logger/logger', () => {
  const mock = {
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    setDatadogEnabled: jest.fn(),
  }
  return { getLogger: (): typeof mock => mock }
})

const mockPool = new Pool(
  UNI[UniverseChainId.Mainnet],
  WBTC,
  FeeAmount.HIGH,
  '2437312313659959819381354528',
  '10272714736694327408',
  -69633,
)

function buildUniToWbtcTrade(): ClassicTrade {
  return new ClassicTrade({
    quote: { quote: {} } as ClassicQuoteResponse,
    v4Routes: [],
    v3Routes: [
      {
        routev3: new Route<Currency, Currency>([mockPool], UNI[UniverseChainId.Mainnet], WBTC),
        inputAmount: CurrencyAmount.fromRawAmount(UNI[UniverseChainId.Mainnet], 1000),
        outputAmount: CurrencyAmount.fromRawAmount(WBTC, 1000),
      },
    ],
    v2Routes: [],
    mixedRoutes: [],
    tradeType: TradeType.EXACT_INPUT,
    deadline: Date.now() + 60 * 30 * 1000,
  })
}

describe('validateTrade', () => {
  beforeEach(() => {
    jest.mocked(getLogger().warn).mockClear()
  })

  it('should log a warn when token addresses mismatch and logMismatch defaults to true', () => {
    const trade = buildUniToWbtcTrade()
    const exactAmount = CurrencyAmount.fromRawAmount(UNI[UniverseChainId.Mainnet], 1000)

    const result = validateTrade({
      trade,
      currencyIn: USDC,
      currencyOut: WBTC,
      exactAmount,
      exactCurrencyField: CurrencyField.INPUT,
    })

    expect(result).toBeNull()
    expect(getLogger().warn).toHaveBeenCalledTimes(1)
  })

  it('should not log a warn when logMismatch is false but still discard the trade', () => {
    const trade = buildUniToWbtcTrade()
    const exactAmount = CurrencyAmount.fromRawAmount(UNI[UniverseChainId.Mainnet], 1000)

    const result = validateTrade({
      trade,
      currencyIn: USDC,
      currencyOut: WBTC,
      exactAmount,
      exactCurrencyField: CurrencyField.INPUT,
      logMismatch: false,
    })

    expect(result).toBeNull()
    expect(getLogger().warn).not.toHaveBeenCalled()
  })

  it('should accept trade when exact output wei differs but skipExactAmountMatch is true (USD spot / Buy)', () => {
    const trade = buildUniToWbtcTrade()
    const exactAmount = CurrencyAmount.fromRawAmount(WBTC, '999') // mismatch vs trade output 1000

    const result = validateTrade({
      trade,
      currencyIn: UNI[UniverseChainId.Mainnet],
      currencyOut: WBTC,
      exactAmount,
      exactCurrencyField: CurrencyField.OUTPUT,
      logMismatch: false,
      skipExactAmountMatch: true,
    })

    expect(result).toBe(trade)
  })

  it('should accept Optimism canonical USDC vs legacy USDC.e on the trade leg when raw amounts match (interface/quote alias)', () => {
    const wethWrapped = WRAPPED_NATIVE_CURRENCY[UniverseChainId.Optimism]
    if (!wethWrapped) {
      throw new Error('Expected WRAPPED_NATIVE_CURRENCY for Optimism in test')
    }
    const wethOp: Token = wethWrapped
    const outRaw = String(1_000 * 10 ** 6)
    const trade = {
      inputAmount: CurrencyAmount.fromRawAmount(wethOp, '1000000000000000000'),
      outputAmount: CurrencyAmount.fromRawAmount(USDC_OPTIMISM_LEGACY, outRaw),
    } as Trade

    const exactAmount = CurrencyAmount.fromRawAmount(USDC_OPTIMISM, outRaw)

    const result = validateTrade({
      trade,
      currencyIn: wethOp,
      currencyOut: USDC_OPTIMISM,
      exactAmount,
      exactCurrencyField: CurrencyField.OUTPUT,
      logMismatch: false,
    })

    expect(result).toBe(trade)
  })
})

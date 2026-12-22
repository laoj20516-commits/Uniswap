import { Currency, CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import { FeeAmount, Pool, Route } from '@laotl5342/v3-sdk'
import { UNI, WBTC } from 'uniswap/src/constants/tokens'
import { ClassicQuoteResponse } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { Routing } from 'uniswap/src/data/tradingApi/__generated__'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { BridgeTrade, ClassicTrade } from 'uniswap/src/features/transactions/swap/types/trade'
import { requireAcceptNewTrade, validatePermit } from 'uniswap/src/features/transactions/swap/utils/trade'

export const mockPool = new Pool(
  UNI[UniverseChainId.Mainnet],
  WBTC,
  FeeAmount.HIGH,
  '2437312313659959819381354528',
  '10272714736694327408',
  -69633,
)

describe(requireAcceptNewTrade, () => {
  describe('ClassicTrade', () => {
    const oldTrade = new ClassicTrade({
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

    it('returns false when prices are within threshold', () => {
      const newTrade = new ClassicTrade({
        quote: { quote: {} } as ClassicQuoteResponse,
        v4Routes: [],
        v3Routes: [
          {
            routev3: new Route<Currency, Currency>([mockPool], UNI[UniverseChainId.Mainnet], WBTC),
            inputAmount: CurrencyAmount.fromRawAmount(UNI[UniverseChainId.Mainnet], 1000),
            // Update this number if `ACCEPT_NEW_TRADE_THRESHOLD` changes
            outputAmount: CurrencyAmount.fromRawAmount(WBTC, 990),
          },
        ],
        v2Routes: [],
        mixedRoutes: [],
        tradeType: TradeType.EXACT_INPUT,
        deadline: Date.now() + 60 * 30 * 1000,
      })
      expect(requireAcceptNewTrade(oldTrade, newTrade)).toBe(false)
    })

    it('returns true when prices move above threshold', () => {
      const newTrade = new ClassicTrade({
        quote: { quote: {} } as ClassicQuoteResponse,
        v4Routes: [],
        v3Routes: [
          {
            routev3: new Route<Currency, Currency>([mockPool], UNI[UniverseChainId.Mainnet], WBTC),
            inputAmount: CurrencyAmount.fromRawAmount(UNI[UniverseChainId.Mainnet], 1000),
            // Update this number if `ACCEPT_NEW_TRADE_THRESHOLD` changes
            outputAmount: CurrencyAmount.fromRawAmount(WBTC, 979),
          },
        ],
        v2Routes: [],
        mixedRoutes: [],
        tradeType: TradeType.EXACT_INPUT,
        deadline: Date.now() + 60 * 30 * 1000,
      })
      expect(requireAcceptNewTrade(oldTrade, newTrade)).toBe(true)
    })

    it('returns false when new price is better', () => {
      const newTrade = new ClassicTrade({
        quote: { quote: {} } as ClassicQuoteResponse,
        v4Routes: [],
        v3Routes: [
          {
            routev3: new Route<Currency, Currency>([mockPool], UNI[UniverseChainId.Mainnet], WBTC),
            inputAmount: CurrencyAmount.fromRawAmount(UNI[UniverseChainId.Mainnet], 1000),
            outputAmount: CurrencyAmount.fromRawAmount(WBTC, 2000000),
          },
        ],
        v2Routes: [],
        mixedRoutes: [],
        tradeType: TradeType.EXACT_INPUT,
        deadline: Date.now() + 60 * 30 * 1000,
      })
      expect(requireAcceptNewTrade(oldTrade, newTrade)).toBe(false)
    })
  })

  describe('BridgeTrade', () => {
    const oldTrade = new BridgeTrade({
      quote: {
        quote: {
          input: {
            amount: '1000',
          },
          output: {
            amount: '990',
          },
        },
        requestId: '123',
        routing: Routing.BRIDGE,
        permitData: null,
      },
      currencyIn: UNI[UniverseChainId.Mainnet],
      currencyOut: WBTC,
      tradeType: TradeType.EXACT_INPUT,
    })

    it('returns false when output amount is within threshold', () => {
      const newTrade = new BridgeTrade({
        quote: {
          quote: {
            input: {
              amount: '1000',
            },
            output: {
              amount: '981',
            },
          },
          requestId: '123',
          routing: Routing.BRIDGE,
          permitData: null,
        },
        currencyIn: UNI[UniverseChainId.Mainnet],
        currencyOut: WBTC,
        tradeType: TradeType.EXACT_INPUT,
      })
      expect(requireAcceptNewTrade(oldTrade, newTrade)).toBe(false)
    })

    it('returns true when output amount is below threshold', () => {
      const newTrade = new BridgeTrade({
        quote: {
          quote: {
            input: {
              amount: '1000',
            },
            output: {
              amount: '979',
            },
          },
          requestId: '123',
          routing: Routing.BRIDGE,
          permitData: null,
        },
        currencyIn: UNI[UniverseChainId.Mainnet],
        currencyOut: WBTC,
        tradeType: TradeType.EXACT_INPUT,
      })
      expect(requireAcceptNewTrade(oldTrade, newTrade)).toBe(true)
    })

    it('returns false when new trade is better', () => {
      const newTrade = new BridgeTrade({
        quote: {
          quote: {
            input: {
              amount: '1000',
            },
            output: {
              amount: '1001',
            },
          },
          requestId: '123',
          routing: Routing.BRIDGE,
          permitData: null,
        },
        currencyIn: UNI[UniverseChainId.Mainnet],
        currencyOut: WBTC,
        tradeType: TradeType.EXACT_INPUT,
      })
      expect(requireAcceptNewTrade(oldTrade, newTrade)).toBe(false)
    })
  })
})

describe(validatePermit, () => {
  const domain = {
    name: 'Permit2',
    chainId: 1,
    verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  }

  it('should accept PermitSingle typed data', () => {
    const result = validatePermit({
      domain,
      types: {
        PermitSingle: [
          { name: 'details', type: 'PermitDetails' },
          { name: 'spender', type: 'address' },
          { name: 'sigDeadline', type: 'uint256' },
        ],
        PermitDetails: [
          { name: 'token', type: 'address' },
          { name: 'amount', type: 'uint160' },
          { name: 'expiration', type: 'uint48' },
          { name: 'nonce', type: 'uint48' },
        ],
      },
      values: {
        details: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '1',
          expiration: '2',
          nonce: '3',
        },
        spender: '0x1234567890123456789012345678901234567890',
        sigDeadline: '4',
      },
    })
    expect(result).toBeDefined()
    expect(result?.values.details).toMatchObject({ token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' })
  })

  it('should accept PermitBatch typed data with details array', () => {
    const result = validatePermit({
      domain,
      types: {
        PermitBatch: [
          { name: 'details', type: 'PermitDetails[]' },
          { name: 'spender', type: 'address' },
          { name: 'sigDeadline', type: 'uint256' },
        ],
        PermitDetails: [
          { name: 'token', type: 'address' },
          { name: 'amount', type: 'uint160' },
          { name: 'expiration', type: 'uint48' },
          { name: 'nonce', type: 'uint48' },
        ],
      },
      values: {
        details: [
          {
            token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
            amount: '1',
            expiration: '2',
            nonce: '3',
          },
          {
            token: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
            amount: '4',
            expiration: '5',
            nonce: '6',
          },
        ],
        spender: '0x1234567890123456789012345678901234567890',
        sigDeadline: '7',
      },
    })
    expect(result).toBeDefined()
    expect(Array.isArray(result?.values.details)).toBe(true)
    expect((result?.values.details as unknown[]).length).toBe(2)
  })

  it('should return undefined when PermitBatch details is empty', () => {
    expect(
      validatePermit({
        domain,
        types: {
          PermitBatch: [{ name: 'details', type: 'PermitDetails[]' }],
        },
        values: {
          details: [],
          spender: '0x1234567890123456789012345678901234567890',
          sigDeadline: '7',
        },
      }),
    ).toBeUndefined()
  })

  it('should accept UniswapX PermitWitnessTransferFrom typed data', () => {
    const result = validatePermit({
      domain,
      types: {
        PermitWitnessTransferFrom: [
          { name: 'permitted', type: 'TokenPermissions' },
          { name: 'spender', type: 'address' },
          { name: 'nonce', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
          { name: 'witness', type: 'V2DutchOrder' },
        ],
        TokenPermissions: [
          { name: 'token', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
        V2DutchOrder: [
          { name: 'info', type: 'OrderInfo' },
          { name: 'cosigner', type: 'address' },
        ],
        OrderInfo: [{ name: 'reactor', type: 'address' }],
      },
      values: {
        permitted: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '300000000',
        },
        spender: '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066',
        nonce: '1',
        deadline: 1_713_903_805,
        witness: {
          info: { reactor: '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066' },
          cosigner: '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
        },
      },
    })
    expect(result).toBeDefined()
    expect(result?.values).toMatchObject({
      spender: '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066',
      permitted: { token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
    })
  })

  it('should return undefined when neither details nor witness transfer fields are present', () => {
    expect(
      validatePermit({
        domain,
        types: { PermitSingle: [{ name: 'spender', type: 'address' }] },
        values: {
          spender: '0x1234567890123456789012345678901234567890',
          sigDeadline: '4',
        },
      }),
    ).toBeUndefined()
  })
})

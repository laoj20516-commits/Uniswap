// @ts-nocheck

const mockGenerateUnifiedRoutingQuote = jest.fn()

jest.mock('../../../services/generateUnifiedRoutingQuote.js', () => ({
  generateUnifiedRoutingQuote: (...args: unknown[]) => mockGenerateUnifiedRoutingQuote(...args),
}))

jest.mock('../../../utils/logger.js', () => ({
  getLogger: () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  }),
}))

import { buildRoutingConfigForUnifiedQuote } from '@uniswap/trading-api-route-types'
import { DEFAULT_NATIVE_ADDRESS } from '../../../constants/chainAddresses.js'
import { warmupE2eLimitMarketPriceQuote, warmupTierCLimitMarketPriceOnStartup } from './limitMarketPriceWarmupOnStartup.js'

describe('warmupE2eLimitMarketPriceQuote', () => {
  const prevPlaywright = process.env.PLAYWRIGHT_E2E
  const prevIsE2e = process.env.IS_E2E_TEST

  beforeEach(() => {
    mockGenerateUnifiedRoutingQuote.mockReset()
    process.env.PLAYWRIGHT_E2E = '1'
    delete process.env.IS_E2E_TEST
  })

  afterEach(() => {
    if (prevPlaywright === undefined) {
      delete process.env.PLAYWRIGHT_E2E
    } else {
      process.env.PLAYWRIGHT_E2E = prevPlaywright
    }
    if (prevIsE2e === undefined) {
      delete process.env.IS_E2E_TEST
    } else {
      process.env.IS_E2E_TEST = prevIsE2e
    }
  })

  it('should no-op outside E2E env', async () => {
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
    await warmupE2eLimitMarketPriceQuote()
    expect(mockGenerateUnifiedRoutingQuote).not.toHaveBeenCalled()
  })

  it('should warm post-ingress URA native (0xeeee)→USDC EXACT_INPUT LIMIT_ORDER', async () => {
    mockGenerateUnifiedRoutingQuote.mockResolvedValue({
      routing: 'LIMIT_ORDER',
      quote: {
        chainId: 1,
        limitPrice: '2000',
        midPriceFormatted: '2000.00',
        input: {
          token: DEFAULT_NATIVE_ADDRESS,
          amount: '1000000000000000000',
          decimals: '18',
        },
        output: {
          token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          amount: '2000000000',
          decimals: '6',
        },
        tradeType: 'EXACT_INPUT',
      },
      allQuotes: [],
    })

    await warmupE2eLimitMarketPriceQuote()

    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledTimes(1)
    expect(mockGenerateUnifiedRoutingQuote.mock.calls[0][0]).toEqual({
      tokenIn: DEFAULT_NATIVE_ADDRESS,
      tokenInChainId: 1,
      tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      tokenOutChainId: 1,
      amount: '1000000000000000000',
      type: 'EXACT_INPUT',
      intent: 'limit_market_price',
      configs: [buildRoutingConfigForUnifiedQuote({ routingType: 'LIMIT_ORDER' })],
    })
  })

  it('should throw when generateUnifiedRoutingQuote fails', async () => {
    mockGenerateUnifiedRoutingQuote.mockRejectedValueOnce(new Error('rpc down'))
    await expect(warmupE2eLimitMarketPriceQuote()).rejects.toThrow('rpc down')
  })

  it('should throw when midPriceFormatted is missing', async () => {
    mockGenerateUnifiedRoutingQuote.mockResolvedValue({
      routing: 'LIMIT_ORDER',
      quote: {
        chainId: 1,
        limitPrice: '2000',
        input: {
          token: DEFAULT_NATIVE_ADDRESS,
          amount: '1000000000000000000',
          decimals: '18',
        },
        output: {
          token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          amount: '2000000000',
          decimals: '6',
        },
      },
      allQuotes: [],
    })
    await expect(warmupE2eLimitMarketPriceQuote()).rejects.toThrow(
      'LIMIT_ORDER missing display midPriceFormatted',
    )
  })

  it('should throw when response decimals are not TokenInRouteDecimals strings', async () => {
    mockGenerateUnifiedRoutingQuote.mockResolvedValue({
      routing: 'LIMIT_ORDER',
      quote: {
        chainId: 1,
        limitPrice: '2000',
        midPriceFormatted: '2000.00',
        input: {
          token: DEFAULT_NATIVE_ADDRESS,
          amount: '1000000000000000000',
          decimals: 18,
        },
        output: {
          token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          amount: '2000000000',
          decimals: 6,
        },
      },
      allQuotes: [],
    })
    await expect(warmupE2eLimitMarketPriceQuote()).rejects.toThrow(
      'LIMIT_ORDER input/output.decimals must be TokenInRouteDecimals (string)',
    )
  })

  it('should throw when LIMIT_ORDER input.token is not DEFAULT_NATIVE_ADDRESS', async () => {
    mockGenerateUnifiedRoutingQuote.mockResolvedValue({
      routing: 'LIMIT_ORDER',
      quote: {
        chainId: 1,
        limitPrice: '2000',
        midPriceFormatted: '2000.00',
        input: {
          token: 'ETH',
          amount: '1000000000000000000',
          decimals: '18',
        },
        output: {
          token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          amount: '2000000000',
          decimals: '6',
        },
      },
      allQuotes: [],
    })
    await expect(warmupE2eLimitMarketPriceQuote()).rejects.toThrow(
      'LIMIT_ORDER input.token must be DEFAULT_NATIVE_ADDRESS',
    )
  })
})

describe('warmupTierCLimitMarketPriceOnStartup', () => {
  const prevTier = process.env.LOCAL_DATA_TIER
  const prevDisable = process.env.DISABLE_SWAP_WARMUP
  const prevLimitWarmup = process.env.LIMIT_MARKET_PRICE_WARMUP

  beforeEach(() => {
    mockGenerateUnifiedRoutingQuote.mockReset()
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
    process.env.LOCAL_DATA_TIER = 'C'
    delete process.env.DISABLE_SWAP_WARMUP
    delete process.env.LIMIT_MARKET_PRICE_WARMUP
  })

  afterEach(() => {
    if (prevTier === undefined) {
      delete process.env.LOCAL_DATA_TIER
    } else {
      process.env.LOCAL_DATA_TIER = prevTier
    }
    if (prevDisable === undefined) {
      delete process.env.DISABLE_SWAP_WARMUP
    } else {
      process.env.DISABLE_SWAP_WARMUP = prevDisable
    }
    if (prevLimitWarmup === undefined) {
      delete process.env.LIMIT_MARKET_PRICE_WARMUP
    } else {
      process.env.LIMIT_MARKET_PRICE_WARMUP = prevLimitWarmup
    }
  })

  const limitOrderQuote = {
    chainId: 1,
    limitPrice: '2000',
    midPriceFormatted: '2000.00',
    input: {
      token: DEFAULT_NATIVE_ADDRESS,
      amount: '1000000000000000000',
      decimals: '18',
    },
    output: {
      token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      amount: '2000000000',
      decimals: '6',
    },
    tradeType: 'EXACT_INPUT',
  }

  it('should no-op when tier C warmup is disabled', async () => {
    process.env.LIMIT_MARKET_PRICE_WARMUP = 'false'
    await warmupTierCLimitMarketPriceOnStartup()
    expect(mockGenerateUnifiedRoutingQuote).not.toHaveBeenCalled()
  })

  it('should warm native→USDC and WBTC→ETH LIMIT_ORDER on tier C', async () => {
    mockGenerateUnifiedRoutingQuote
      .mockResolvedValueOnce({
        routing: 'LIMIT_ORDER',
        quote: limitOrderQuote,
        allQuotes: [],
      })
      .mockResolvedValueOnce({
        routing: 'LIMIT_ORDER',
        quote: {
          ...limitOrderQuote,
          input: {
            token: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
            amount: '100000',
            decimals: '8',
          },
          output: {
            token: DEFAULT_NATIVE_ADDRESS,
            amount: '1000000000000000000',
            decimals: '18',
          },
          tradeType: 'EXACT_OUTPUT',
        },
        allQuotes: [],
      })

    await warmupTierCLimitMarketPriceOnStartup()

    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledTimes(2)
    expect(mockGenerateUnifiedRoutingQuote.mock.calls[1][0]).toMatchObject({
      tokenIn: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599',
      tokenOut: DEFAULT_NATIVE_ADDRESS,
      type: 'EXACT_OUTPUT',
      intent: 'limit_market_price',
    })
  })
})

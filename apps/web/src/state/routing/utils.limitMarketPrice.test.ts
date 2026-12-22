import { pickLimitOrderMarketPriceFields } from 'state/routing/utils'
import {
  URAQuoteType,
  type ClassicQuoteData,
  type URAQuoteResponse,
  type UraLimitOrderQuoteData,
  type V3PoolInRoute,
} from 'state/routing/types'

/** Matches limit reference / E2E fixture (`limitOrderEthUsdcMarketPriceQuote.json`). */
const ETH_NATIVE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
const USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const WETH_USDC_V3_POOL = '0x88e6A0c2dDD26FEEb64F039a2c41296FcB3f5640'

const INPUT_RAW = '1000000000000000000'
const OUTPUT_RAW = '2053272578'
const USDC_IN_RAW = '2106000000'
const WBTC = '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'
const WBTC_IN_RAW = '2955679'

function buildWethUsdcV3Hop(): V3PoolInRoute {
  return {
    type: 'v3-pool',
    address: WETH_USDC_V3_POOL,
    fee: '500',
    sqrtRatioX96: '79228162514264337593543950336',
    liquidity: '1',
    tickCurrent: '0',
    tokenIn: {
      chainId: 1,
      address: WETH,
      symbol: 'WETH',
      decimals: '18',
    },
    tokenOut: {
      chainId: 1,
      address: USDC,
      symbol: 'USDC',
      decimals: '6',
    },
    amountIn: INPUT_RAW,
    amountOut: OUTPUT_RAW,
  }
}

function buildNestedClassicQuote(overrides: {
  amount?: string
  quote?: string
  amountDecimals?: string
  quoteDecimals?: string
  tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  midPriceFormatted?: string
}): ClassicQuoteData {
  const amount = overrides.amount ?? INPUT_RAW
  const quote = overrides.quote ?? OUTPUT_RAW
  const amountDecimals = overrides.amountDecimals ?? '18'
  const quoteDecimals = overrides.quoteDecimals ?? '6'
  return {
    requestId: 'req',
    quoteId: 'classic',
    blockNumber: '19000000',
    amount,
    amountDecimals,
    quote,
    quoteDecimals,
    quoteGasAdjusted: quote,
    quoteGasAdjustedDecimals: quoteDecimals,
    route: [[buildWethUsdcV3Hop()]],
    routeString: '[V3] WETH --> USDC',
    tradeType: overrides.tradeType ?? 'EXACT_INPUT',
    portionBips: 0,
    portionAmount: '0',
    portionRecipient: '0x0000000000000000000000000000000000000000',
    ...(overrides.midPriceFormatted ? { midPriceFormatted: overrides.midPriceFormatted } : {}),
  }
}

function buildLimitOrderQuote(overrides: {
  limitPrice?: string
  midPriceFormatted?: string
  midPriceFormattedInverted?: string
  classicReferenceAmounts?: { inputRaw: string; outputRaw: string }
  tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  inputToken?: string
  outputToken?: string
  inputDecimals?: string
  outputDecimals?: string
}): UraLimitOrderQuoteData {
  return {
    requestId: 'req',
    quoteId: 'q',
    chainId: 1,
    input: {
      token: overrides.inputToken ?? ETH_NATIVE,
      amount: INPUT_RAW,
      decimals: overrides.inputDecimals ?? '18',
    },
    output: {
      token: overrides.outputToken ?? USDC,
      amount: OUTPUT_RAW,
      decimals: overrides.outputDecimals ?? '6',
    },
    tradeType: overrides.tradeType ?? 'EXACT_INPUT',
    limitPrice: overrides.limitPrice ?? '2053',
    ...(overrides.midPriceFormatted ? { midPriceFormatted: overrides.midPriceFormatted } : {}),
    ...(overrides.midPriceFormattedInverted ?
      { midPriceFormattedInverted: overrides.midPriceFormattedInverted }
    : {}),
    ...(overrides.classicReferenceAmounts ?
      { classicReferenceAmounts: overrides.classicReferenceAmounts }
    : {}),
  }
}

type LimitOrderQuoteOverrides = Parameters<typeof buildLimitOrderQuote>[0]

function buildLimitOrderResponse(
  overrides: LimitOrderQuoteOverrides & {
    nested?: Parameters<typeof buildNestedClassicQuote>[0]
  },
): URAQuoteResponse {
  const nested = overrides.nested
  return {
    routing: URAQuoteType.LIMIT_ORDER,
    quote: buildLimitOrderQuote(overrides),
    classicRouteEndpointsUseWrappedNative: true,
    allQuotes:
      nested ?
        [
          {
            routing: URAQuoteType.CLASSIC,
            quote: buildNestedClassicQuote(nested),
            allQuotes: [],
          },
        ]
      : [],
  }
}

describe('pickLimitOrderMarketPriceFields', () => {
  it('should return midPriceFormatted when limitPrice is 0 but API mid is valid', () => {
    const fields = pickLimitOrderMarketPriceFields(
      buildLimitOrderResponse({
        limitPrice: '0',
        midPriceFormatted: '2053.27',
        classicReferenceAmounts: {
          inputRaw: '1000000000000000000',
          outputRaw: '2053272578',
        },
      }),
    )
    expect(fields).toBeDefined()
    expect(fields?.limitPrice).toBe('0')
    expect(fields?.midPriceFormatted).toBe('2053.27')
    expect(fields?.classicReferenceAmounts?.inputRaw).toBe('1000000000000000000')
  })

  it('should derive tokenIn/tokenOut mid from classicReferenceAmounts when API mid used wrong decimals', () => {
    const fields = pickLimitOrderMarketPriceFields(
      buildLimitOrderResponse({
        limitPrice: '2053',
        midPriceFormatted: '0.00000000210656',
        classicReferenceAmounts: {
          inputRaw: INPUT_RAW,
          outputRaw: OUTPUT_RAW,
        },
      }),
    )
    expect(fields?.midPriceFormatted).toBe('2053.27')
    expect(fields?.midPriceFormattedInverted).toBe('0.000487027')
  })

  it('should set straight/inverted mid for USDC→ETH EXACT_OUTPUT per official tokenIn/tokenOut axis', () => {
    const fields = pickLimitOrderMarketPriceFields(
      buildLimitOrderResponse({
        limitPrice: '0',
        tradeType: 'EXACT_OUTPUT',
        inputToken: USDC,
        outputToken: ETH_NATIVE,
        inputDecimals: '6',
        outputDecimals: '18',
        classicReferenceAmounts: {
          inputRaw: USDC_IN_RAW,
          outputRaw: INPUT_RAW,
        },
      }),
    )
    expect(fields?.midPriceFormatted).toBe('0.000474834')
    expect(fields?.midPriceFormattedInverted).toBe('2106')
  })

  it('should recover EXACT_OUTPUT classicReferenceAmounts from nested CLASSIC when top-level is stripped', () => {
    const ethOut = INPUT_RAW
    const usdcIn = USDC_IN_RAW
    const fields = pickLimitOrderMarketPriceFields(
      buildLimitOrderResponse({
        limitPrice: '0',
        tradeType: 'EXACT_OUTPUT',
        inputToken: USDC,
        outputToken: ETH_NATIVE,
        inputDecimals: '6',
        outputDecimals: '18',
        nested: {
          tradeType: 'EXACT_OUTPUT',
          amount: ethOut,
          quote: usdcIn,
          amountDecimals: '18',
          quoteDecimals: '6',
        },
      }),
    )
    expect(fields?.limitPrice).toBe('0')
    expect(fields?.classicReferenceAmounts).toEqual({
      inputRaw: usdcIn,
      outputRaw: ethOut,
    })
  })

  it('should format WBTC→ETH EXACT_OUTPUT mid from classicReferenceAmounts with 8/18 decimals', () => {
    const fields = pickLimitOrderMarketPriceFields(
      buildLimitOrderResponse({
        limitPrice: '338331733588',
        tradeType: 'EXACT_OUTPUT',
        inputToken: WBTC,
        outputToken: ETH_NATIVE,
        inputDecimals: '8',
        outputDecimals: '18',
        midPriceFormatted: '0.0000000001',
        classicReferenceAmounts: {
          inputRaw: WBTC_IN_RAW,
          outputRaw: INPUT_RAW,
        },
      }),
    )
    expect(fields?.midPriceFormatted).toBe('33.8332')
    expect(fields?.midPriceFormattedInverted).toBe('0.0295568')
  })

  it('should compute mid from nested classic when top mid missing and quoteDecimals is wrong', () => {
    const fields = pickLimitOrderMarketPriceFields(
      buildLimitOrderResponse({
        limitPrice: '2053',
        nested: {
          amount: INPUT_RAW,
          quote: OUTPUT_RAW,
          amountDecimals: '18',
          quoteDecimals: '18',
        },
      }),
    )
    expect(fields?.midPriceFormatted).toBe('2053.27')
    expect(fields?.midPriceFormattedInverted).toBe('0.000487027')
  })
})

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { DEFAULT_NATIVE_ADDRESS } from '../../../constants/chainAddresses.js'
import type { GenerateUnifiedRoutingQuoteOptions } from '../../../services/generateUnifiedRoutingQuote.js'
import type {
  ClassicQuoteData,
  DutchOrderV2QuoteData,
  QuoteRequest,
  URAQuoteResponse,
} from '../../../services/quoteService.types.js'
import { deadlineFromNowUnixSec } from '../../../services/time-helpers/index.js'

const WARMUP_USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const WARMUP_ONE_NATIVE_RAW = '1000000000000000000'

function createWarmupClassicQuoteData(): ClassicQuoteData {
  return {
    requestId: 'req-swap-warmup-classic',
    quoteId: 'quote-swap-warmup-classic',
    blockNumber: '12345678',
    amount: WARMUP_ONE_NATIVE_RAW,
    amountDecimals: '18',
    quote: '2000000000',
    quoteDecimals: '6',
    quoteGasAdjusted: '1995000000',
    quoteGasAdjustedDecimals: '6',
    gasUseEstimate: '150000',
    gasUseEstimateUSD: '5.50',
    gasPriceWei: '30000000000',
    gasUseEstimateQuote: '4500000',
    gasUseEstimateQuoteDecimals: '6',
    route: [],
    routeString: 'ETH -> USDC',
    marketPrice: {
      baseToken: {
        chainId: 1,
        address: DEFAULT_NATIVE_ADDRESS,
        decimals: 18,
      },
      quoteToken: {
        chainId: 1,
        address: WARMUP_USDC_MAINNET,
        decimals: 6,
      },
      pricePerBaseUnitRaw: '2000000000',
    },
  }
}

function createWarmupClassicUraResponse(): URAQuoteResponse {
  return {
    routing: 'CLASSIC',
    quote: createWarmupClassicQuoteData(),
    allQuotes: [],
  }
}

function createWarmupDutchV2QuoteData(): DutchOrderV2QuoteData {
  return {
    orderInfo: {
      chainId: 1,
      permit2Address: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
      reactor: '0x0000000000000068F116a8976cFe2470e0199a8e',
      swapper: '0x0000000000000000000000000000000000000002',
      nonce: '1',
      deadline: deadlineFromNowUnixSec(60),
      additionalValidationContract: '0x0000000000000000000000000000000000000000',
      additionalValidationData: '0x',
      input: {
        token: DEFAULT_NATIVE_ADDRESS,
        startAmount: WARMUP_ONE_NATIVE_RAW,
        endAmount: WARMUP_ONE_NATIVE_RAW,
      },
      outputs: [
        {
          token: WARMUP_USDC_MAINNET,
          startAmount: '2000000000',
          endAmount: '1900000000',
          recipient: '0x0000000000000000000000000000000000000002',
        },
      ],
      cosigner: '0x0000000000000000000000000000000000000003',
    },
    encodedOrder: '0x1234',
    quoteId: 'quote-swap-warmup-dutch-v2',
    requestId: 'req-swap-warmup-dutch-v2',
    orderHash: '0xhashswapwarmupv2',
    deadlineBufferSecs: 300,
    slippageTolerance: '0.5',
    permitData: {
      domain: {
        name: 'Permit2',
        chainId: 1,
        verifyingContract: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
      },
      types: {},
      values: {},
    },
    portionBips: 0,
    portionAmount: '0',
    portionRecipient: '0x0000000000000000000000000000000000000002',
  }
}

function createWarmupDutchV2UraResponse(): URAQuoteResponse {
  return {
    routing: 'DUTCH_V2',
    quote: createWarmupDutchV2QuoteData(),
    allQuotes: [],
  }
}

const mockGenerateUnifiedRoutingQuote = jest.fn<
  (request: QuoteRequest, options?: GenerateUnifiedRoutingQuoteOptions) => Promise<URAQuoteResponse>
>()

jest.mock('../../../services/generateUnifiedRoutingQuote.js', () => ({
  generateUnifiedRoutingQuote: (request: QuoteRequest, options?: GenerateUnifiedRoutingQuoteOptions) =>
    mockGenerateUnifiedRoutingQuote(request, options),
}))

import { warmupSwapQuoteOnStartup } from './swapQuoteWarmupOnStartup.js'

describe('warmupSwapQuoteOnStartup', () => {
  const env = process.env

  beforeEach(() => {
    mockGenerateUnifiedRoutingQuote.mockReset()
    process.env = { ...env }
    delete process.env.DISABLE_SWAP_WARMUP
    delete process.env.SWAP_QUOTE_WARMUP
    delete process.env.SWAP_QUOTE_WARMUP_UNISWAPX
    delete process.env.LOCAL_DATA_TIER
  })

  afterEach(() => {
    process.env = env
  })

  it('should skip when LOCAL_DATA_TIER is not C and SWAP_QUOTE_WARMUP is unset', async () => {
    process.env.LOCAL_DATA_TIER = 'A'
    await warmupSwapQuoteOnStartup()
    expect(mockGenerateUnifiedRoutingQuote).not.toHaveBeenCalled()
  })

  it('should warm CLASSIC, USD spot, and FASTEST paths when LOCAL_DATA_TIER=C', async () => {
    process.env.LOCAL_DATA_TIER = 'C'
    mockGenerateUnifiedRoutingQuote
      .mockResolvedValueOnce(createWarmupClassicUraResponse())
      .mockResolvedValueOnce(createWarmupClassicUraResponse())
      .mockResolvedValueOnce(createWarmupDutchV2UraResponse())

    await warmupSwapQuoteOnStartup()

    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledTimes(3)
    const classicRequest = mockGenerateUnifiedRoutingQuote.mock.calls[0]?.[0]
    expect(classicRequest?.configs?.[0]?.routingType).toBe('CLASSIC')
    const usdSpotRequest = mockGenerateUnifiedRoutingQuote.mock.calls[1]?.[0]
    expect(usdSpotRequest?.isUSDQuote).toBe(true)
    expect(usdSpotRequest?.intent).toBe('pricing')
    const fastestRequest = mockGenerateUnifiedRoutingQuote.mock.calls[2]?.[0]
    expect(fastestRequest?.configs?.[0]?.routingType).toBe('DUTCH_V2')
  })

  it('should keep CLASSIC warmup when FASTEST warmup fails', async () => {
    process.env.LOCAL_DATA_TIER = 'C'
    mockGenerateUnifiedRoutingQuote
      .mockResolvedValueOnce(createWarmupClassicUraResponse())
      .mockResolvedValueOnce(createWarmupClassicUraResponse())
      .mockRejectedValueOnce(new Error('DUTCH_V2 cold'))

    await warmupSwapQuoteOnStartup()

    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledTimes(3)
  })
})

// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严，本文件以集成 mock 为主
/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { BRIDGE_QUOTE_UNAVAILABLE_MESSAGE, BridgeQuoteUnavailableError } from '../../constants/bridgeQuote.js'

/** Full-suite workers can be CPU-starved; keep mapping tests deterministic without raising product timeouts. */
jest.setTimeout(30_000)

jest.mock('../../services/generateUnifiedRoutingQuote.js', () => ({
  generateUnifiedRoutingQuote: jest.fn(),
  generateUnifiedRoutingQuoteAfterOfficialFallback: jest.fn(),
  generateUnifiedRoutingQuoteWithProvider: jest.fn(),
}))

jest.mock('../../services/tryOfficialTradingApiQuotePassthrough.js', () => ({
  tryOfficialTradingApiQuotePassthrough: jest.fn(async () => ({ handled: false })),
}))

jest.mock('./services/swapService.js', () => ({
  __esModule: true,
  ...jest.requireActual('./services/swapService.js'),
  getGasEstimatesForClassicQuote: jest.fn().mockResolvedValue([]),
}))

import * as unifiedQuote from '../../services/generateUnifiedRoutingQuote.js'
import * as passthroughQuote from '../../services/tryOfficialTradingApiQuotePassthrough.js'
import * as swapService from './services/swapService.js'
import tradingApiRouter from './index.js'

const mockGenerateUnifiedRoutingQuote = unifiedQuote.generateUnifiedRoutingQuote as jest.MockedFunction<
  typeof unifiedQuote.generateUnifiedRoutingQuote
>
const mockTryOfficialTradingApiQuotePassthrough = passthroughQuote.tryOfficialTradingApiQuotePassthrough as jest.MockedFunction<
  typeof passthroughQuote.tryOfficialTradingApiQuotePassthrough
>
const mockGetGasEstimatesForClassicQuote = swapService.getGasEstimatesForClassicQuote as jest.MockedFunction<
  typeof swapService.getGasEstimatesForClassicQuote
>
import type {
  URAQuoteResponse,
  DutchOrderV2QuoteData,
  DutchOrderV3QuoteData,
  BridgeQuoteData,
  PriorityOrderQuoteData,
  ClassicQuoteData,
} from '../../services/quoteService.types.js'
import type { QuoteResponse, BridgeQuote, PriorityQuote, DutchQuoteV3, DutchQuoteV2, ClassicQuote } from '../../types/tradingApi.js'
import { getCurrentUnixTimestamp, deadlineFromNowUnixSec } from '../../services/time-helpers/index.js'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

describe('/v1/quote integration (mapping to Trading API models)', () => {
  let app: Express

  beforeEach(() => {
    mockGenerateUnifiedRoutingQuote.mockReset()
    mockTryOfficialTradingApiQuotePassthrough.mockReset()
    mockTryOfficialTradingApiQuotePassthrough.mockResolvedValue({ handled: false })
    mockGetGasEstimatesForClassicQuote.mockReset()
    mockGetGasEstimatesForClassicQuote.mockResolvedValue([])
    app = createTestApp()
  })

  it('maps internal DUTCH_V3 quote to Trading API DutchQuoteV3 shape', async () => {
    const mainnetWeth = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
    const internalQuote: DutchOrderV3QuoteData = {
      orderInfo: {
        reactor: '0x0000000000000000000000000000000000000001',
        swapper: '0x0000000000000000000000000000000000000002',
        nonce: '1',
        deadline: deadlineFromNowUnixSec(60),
        additionalValidationContract: '0x0000000000000000000000000000000000000000',
        additionalValidationData: '0x',
        input: {
          startAmount: '1000000000000000000',
          maxAmount: '1000000000000000000',
          adjustmentPerGweiBaseFee: '0',
          curve: {
            relativeBlocks: [],
            relativeAmounts: [],
          },
        },
        outputs: [
          {
            token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            startAmount: '2000000000',
            minAmount: '1900000000',
            adjustmentPerGweiBaseFee: '0',
            curve: {
              relativeBlocks: [],
              relativeAmounts: [],
            },
            recipient: '0x0000000000000000000000000000000000000002',
          },
        ],
        exclusiveFiller: '0x0000000000000000000000000000000000000000',
        exclusivityOverrideBps: '0',
        permit2Signature: '0x',
        startingBaseFee: '1',
      },
      // Resolved wrapped-native input (not request 0x000…0) for API DutchOrderInfoV3.input.token
      inputToken: mainnetWeth,
      encodedOrder: '0x1234',
      quoteId: 'quote-v3-1',
      requestId: 'req-v3-1',
      orderHash: '0xhashv3',
      deadlineBufferSecs: 300,
      slippageTolerance: '0.5',
      permitData: {
        domain: {
          name: 'Permit2',
          chainId: 1,
          verifyingContract: '0x0000000000000000000000000000000000000003',
        },
        types: {},
        values: {},
      },
      portionBips: 0,
      portionAmount: '0',
      portionRecipient: '0x0000000000000000000000000000000000000002',
    }

    const uraResponse: URAQuoteResponse = {
      routing: 'DUTCH_V3',
      quote: internalQuote,
      allQuotes: [],
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'UNISWAPX',
      })
      .expect(200)

    const body = res.body as QuoteResponse

    expect(body.routing).toBe('DUTCH_V3')
    // encodedOrder 和 orderInfo 需从内部结构正确透传
    const quoteV3 = body.quote as DutchQuoteV3
    // 验证基本字段映射
    expect(quoteV3.encodedOrder).toBe(internalQuote.encodedOrder)
    expect(quoteV3.orderId).toBe(internalQuote.orderHash || internalQuote.quoteId)
    expect(quoteV3.quoteId).toBe(internalQuote.quoteId)
    expect(quoteV3.slippageTolerance).toBe(Number(internalQuote.slippageTolerance))
    expect(quoteV3.deadlineBufferSecs).toBe(internalQuote.deadlineBufferSecs)
    expect(quoteV3.portionBips).toBe(internalQuote.portionBips)
    expect(quoteV3.portionAmount).toBe(internalQuote.portionAmount)
    expect(quoteV3.portionRecipient).toBe(internalQuote.portionRecipient)

    // 验证 orderInfo 字段映射
    expect(quoteV3.orderInfo.reactor).toBe(internalQuote.orderInfo.reactor)
    expect(quoteV3.orderInfo.swapper).toBe(internalQuote.orderInfo.swapper)
    expect(quoteV3.orderInfo.nonce).toBe(internalQuote.orderInfo.nonce)
    expect(quoteV3.orderInfo.deadline).toBe(internalQuote.orderInfo.deadline)
    expect(quoteV3.orderInfo.startingBaseFee).toBe(internalQuote.orderInfo.startingBaseFee)
    expect(quoteV3.orderInfo.input.startAmount).toBe(internalQuote.orderInfo.input.startAmount)
    expect(quoteV3.orderInfo.input.maxAmount).toBe(internalQuote.orderInfo.input.maxAmount)
    expect(quoteV3.orderInfo.outputs[0].token).toBe(internalQuote.orderInfo.outputs[0].token)
    expect(quoteV3.orderInfo.outputs[0].startAmount).toBe(internalQuote.orderInfo.outputs[0].startAmount)
    expect(quoteV3.orderInfo.outputs[0].minAmount).toBe(internalQuote.orderInfo.outputs[0].minAmount)
    // orderInfo.chainId / input.token：chainId from request; token prefers quote.inputToken (WETH)
    expect(quoteV3.orderInfo.chainId).toBe(1)
    expect(quoteV3.orderInfo.input.token).toBe(mainnetWeth)
    // permitData / requestId 由 getPermitDataFromQuote / getRequestIdFromQuote 映射
    expect(body.permitData).toBeDefined()
    expect(body.permitData).toEqual(internalQuote.permitData)
    expect(body.requestId).toBe(internalQuote.requestId)
  })

  it('maps internal DUTCH_V2 quote when BEST_PRICE + protocols include UNISWAPX_V2 (official: X under BEST_PRICE)', async () => {
    const internalQuote: DutchOrderV2QuoteData = {
      orderInfo: {
        chainId: 1,
        permit2Address: '0x0000000000000000000000000000000000000001',
        reactor: '0x0000000000000000000000000000000000000002',
        swapper: '0x0000000000000000000000000000000000000002',
        nonce: '1',
        deadline: deadlineFromNowUnixSec(60),
        additionalValidationContract: '0x0000000000000000000000000000000000000000',
        additionalValidationData: '0x',
        input: {
          token: DEFAULT_NATIVE_ADDRESS,
          startAmount: '1000000000000000000',
          endAmount: '1000000000000000000',
        },
        outputs: [
          {
            token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            startAmount: '2000000000',
            endAmount: '1900000000',
            recipient: '0x0000000000000000000000000000000000000002',
          },
        ],
        cosigner: '0x0000000000000000000000000000000000000003',
      },
      encodedOrder: '0x1234',
      quoteId: 'quote-v2-1',
      requestId: 'req-v2-1',
      orderHash: '0xhashv2',
      deadlineBufferSecs: 300,
      slippageTolerance: '0.5',
      permitData: {
        domain: {
          name: 'Permit2',
          chainId: 1,
          verifyingContract: '0x0000000000000000000000000000000000000003',
        },
        types: {},
        values: {},
      },
      portionBips: 0,
      portionAmount: '0',
      portionRecipient: '0x0000000000000000000000000000000000000002',
    }

    const uraResponse: URAQuoteResponse = {
      routing: 'DUTCH_V2',
      quote: internalQuote,
      allQuotes: [],
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
        protocols: ['V2', 'V3', 'V4', 'UNISWAPX_V2'],
      })
      .expect(200)

    const body = res.body as QuoteResponse

    expect(body.routing).toBe('DUTCH_V2')
    const quoteV2 = body.quote as DutchQuoteV2
    expect(quoteV2.encodedOrder).toBe(internalQuote.encodedOrder)
    expect(quoteV2.orderId).toBe(internalQuote.orderHash || internalQuote.quoteId)
    expect(quoteV2.quoteId).toBe(internalQuote.quoteId)
    expect(quoteV2.slippageTolerance).toBe(Number(internalQuote.slippageTolerance))
    expect(quoteV2.deadlineBufferSecs).toBe(internalQuote.deadlineBufferSecs)
    expect(quoteV2.orderInfo.swapper).toBe(internalQuote.orderInfo.swapper)
    expect(quoteV2.orderInfo.reactor).toBe(internalQuote.orderInfo.reactor)
    expect(quoteV2.orderInfo.input.token).toBe(internalQuote.orderInfo.input.token)
    expect(quoteV2.orderInfo.input.startAmount).toBe(internalQuote.orderInfo.input.startAmount)
    expect(quoteV2.orderInfo.outputs[0].token).toBe(internalQuote.orderInfo.outputs[0].token)
    expect(quoteV2.orderInfo.outputs[0].startAmount).toBe(internalQuote.orderInfo.outputs[0].startAmount)
    expect(body.requestId).toBe(internalQuote.requestId)
  })

  it('FASTEST uses CLASSIC only (official: UniswapX is not considered)', async () => {
    const classicQuote: ClassicQuoteData = {
      requestId: 'req-fastest-classic',
      quoteId: 'classic-fastest',
      blockNumber: '1',
      amount: '1000000000000000000',
      amountDecimals: '18',
      quote: '2000000000',
      quoteDecimals: '6',
      quoteGasAdjusted: '1990000000',
      quoteGasAdjustedDecimals: '6',
      gasUseEstimate: '150000',
      gasUseEstimateUSD: '0.01',
      gasPriceWei: '1000000000',
      gasUseEstimateQuote: '1000000',
      gasUseEstimateQuoteDecimals: '6',
      route: [],
      routeString: 'ETH -> USDC',
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValue({
      routing: 'CLASSIC',
      quote: classicQuote,
      allQuotes: [],
    })

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'FASTEST',
        protocols: ['UNISWAPX_V2', 'V3'],
      })
      .expect(200)

    expect(res.body.routing).toBe('CLASSIC')
    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledTimes(1)
    const callArg = mockGenerateUnifiedRoutingQuote.mock.calls[0]?.[0] as {
      configs?: Array<{ routingType?: string }>
    }
    expect(callArg.configs?.[0]?.routingType).toBe('CLASSIC')
  })

  it('maps internal PRIORITY quote to Trading API PriorityQuote shape', async () => {
    const internalPriorityQuote: PriorityOrderQuoteData = {
      orderInfo:{
        reactor: '0x0000000000000000000000000000000000000001',
        swapper: '0x0000000000000000000000000000000000000002',
        nonce: '1',
        deadline: deadlineFromNowUnixSec(60),
        additionalValidationContract: '0x0000000000000000000000000000000000000000',
        additionalValidationData: '0x',
        input: {
          token: DEFAULT_NATIVE_ADDRESS,
          amount: '1000000000000000000',
          mpsPerPriorityFeeWei: '1',
        },
        outputs: [
          {
            token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
            amount: '2000000000',
            mpsPerPriorityFeeWei: '1',
            recipient: '0x0000000000000000000000000000000000000002',
          },
        ],
        exclusiveFiller: '0x0000000000000000000000000000000000000000',
        exclusivityOverrideBps: '0',
        permit2Signature: '0x',
        mpsPerPriorityFeeWei: '1',
        baselinePriorityFeeWei: '0',
        auctionStartBlock: '0',
      },
      startTimeBufferSecs: 0,
      deadlineBufferSecs: 300,
      amountInMpsPerPriorityFeeWei: 1,
      amountOutMpsPerPriorityFeeWei: 1,
      permitData: {
        domain: {
          name: 'Permit2',
          chainId: 1,
          verifyingContract: '0x0000000000000000000000000000000000000003',
        },
        types: {},
        values: {},
      },
      quoteId: 'priority-quote-1',
      requestId: 'req-priority-1',
      encodedOrder: '0x5678',
      orderHash: '0xhashpriority',
      slippageTolerance: '1.0',
    }

    const uraResponse: URAQuoteResponse = {
      routing: 'PRIORITY',
      quote: internalPriorityQuote,
      allQuotes: [],
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(200)

    const body = res.body as QuoteResponse

    expect(body.routing).toBe('PRIORITY')
    const priorityQuote = body.quote as PriorityQuote

    // 验证基本字段映射
    expect(priorityQuote.encodedOrder).toBe(internalPriorityQuote.encodedOrder)
    expect(priorityQuote.orderId).toBe(internalPriorityQuote.orderHash || internalPriorityQuote.quoteId)
    expect(priorityQuote.quoteId).toBe(internalPriorityQuote.quoteId)
    expect(priorityQuote.slippageTolerance).toBe(Number(internalPriorityQuote.slippageTolerance))
    expect(priorityQuote.deadlineBufferSecs).toBe(internalPriorityQuote.deadlineBufferSecs)

    // 验证 orderInfo 字段映射
    expect(priorityQuote.orderInfo.reactor).toBe(internalPriorityQuote.orderInfo.reactor)
    expect(priorityQuote.orderInfo.swapper).toBe(internalPriorityQuote.orderInfo.swapper)
    expect(priorityQuote.orderInfo.nonce).toBe(internalPriorityQuote.orderInfo.nonce)
    expect(priorityQuote.orderInfo.deadline).toBe(internalPriorityQuote.orderInfo.deadline)
    expect(priorityQuote.orderInfo.additionalValidationContract).toBe(internalPriorityQuote.orderInfo.additionalValidationContract)
    expect(priorityQuote.orderInfo.additionalValidationData).toBe(internalPriorityQuote.orderInfo.additionalValidationData)
    expect(priorityQuote.orderInfo.input.token).toBe(internalPriorityQuote.orderInfo.input.token)
    expect(priorityQuote.orderInfo.input.amount).toBe(internalPriorityQuote.orderInfo.input.amount)
    expect(priorityQuote.orderInfo.input.mpsPerPriorityFeeWei).toBe(internalPriorityQuote.orderInfo.input.mpsPerPriorityFeeWei)
    expect(priorityQuote.orderInfo.outputs[0].token).toBe(internalPriorityQuote.orderInfo.outputs[0].token)
    expect(priorityQuote.orderInfo.outputs[0].amount).toBe(internalPriorityQuote.orderInfo.outputs[0].amount)
    expect(priorityQuote.orderInfo.outputs[0].mpsPerPriorityFeeWei).toBe(internalPriorityQuote.orderInfo.outputs[0].mpsPerPriorityFeeWei)
    expect(priorityQuote.orderInfo.outputs[0].recipient).toBe(internalPriorityQuote.orderInfo.outputs[0].recipient)
    // Trading API PriorityOrderInfo 中包含的字段
    expect(priorityQuote.orderInfo.baselinePriorityFeeWei).toBe(internalPriorityQuote.orderInfo.baselinePriorityFeeWei)
    expect(priorityQuote.orderInfo.auctionStartBlock).toBe(internalPriorityQuote.orderInfo.auctionStartBlock)
    // Trading API PriorityOrderInfo 要求 cosigner 字段（在映射时添加）
    expect(priorityQuote.orderInfo.cosigner).toBeDefined()
    expect(typeof priorityQuote.orderInfo.cosigner).toBe('string')
    // Trading API PriorityOrderInfo 要求 chainId 字段（在映射时添加）
    expect(priorityQuote.orderInfo.chainId).toBeDefined()
    expect(priorityQuote.orderInfo.chainId).toBe(1)
    // slippageTolerance 应为 number
    expect(typeof priorityQuote.slippageTolerance).toBe('number')
    expect(priorityQuote.slippageTolerance).toBe(1.0)
  })

  it('maps internal BRIDGE quote to Trading API BridgeQuote shape', async () => {
    const internalBridgeQuote: BridgeQuoteData = {
      quoteId: 'bridge-quote-1',
      requestId: 'req-bridge-1',
      chainId: 1,
      destinationChainId: 42161,
      swapper: '0x0000000000000000000000000000000000000002',
      input: {
        token: DEFAULT_NATIVE_ADDRESS,
        amount: '1000000000000000000',
        decimals: '18',
      },
      output: {
        token: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
        amount: '999000000',
        decimals: '6',
      },
      tradeType: 'EXACT_INPUT',
      quoteTimestamp: getCurrentUnixTimestamp(),
      gasPrice: '30000000000',
      gasUseEstimate: '100000',
      gasFee: '3000000000000000',
      gasFeeUSD: '1.23',
      portionBips: 0,
      portionAmount: '0',
      portionRecipient: '0x0000000000000000000000000000000000000002',
      estimatedFillTimeMs: 300000,
      exclusiveRelayer: '0x0000000000000000000000000000000000000000',
      exclusivityDeadline: deadlineFromNowUnixSec(5),
      fillDeadline: deadlineFromNowUnixSec(60),
    }

    const uraResponse: URAQuoteResponse = {
      routing: 'BRIDGE',
      quote: internalBridgeQuote,
      allQuotes: [],
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(200)

    const body = res.body as QuoteResponse

    expect(body.routing).toBe('BRIDGE')
    const bridgeQuote = body.quote as BridgeQuote

    // 验证基本字段映射
    expect(bridgeQuote.chainId).toBe(internalBridgeQuote.chainId)
    expect(bridgeQuote.destinationChainId).toBe(internalBridgeQuote.destinationChainId)
    expect(bridgeQuote.swapper).toBe(internalBridgeQuote.swapper)
    expect(bridgeQuote.quoteId).toBe(internalBridgeQuote.quoteId)
    expect(bridgeQuote.tradeType).toBe(internalBridgeQuote.tradeType)
    expect(bridgeQuote.quoteTimestamp).toBe(internalBridgeQuote.quoteTimestamp)
    expect(bridgeQuote.estimatedFillTimeMs).toBe(internalBridgeQuote.estimatedFillTimeMs)
    expect(bridgeQuote.exclusivityDeadline).toBe(internalBridgeQuote.exclusivityDeadline)
    expect(bridgeQuote.fillDeadline).toBe(internalBridgeQuote.fillDeadline)

    // 验证 input/output 字段映射
    expect(bridgeQuote.input?.token).toBe(internalBridgeQuote.input?.token)
    expect(bridgeQuote.input?.amount).toBe(internalBridgeQuote.input?.amount)
    expect(bridgeQuote.output?.token).toBe(internalBridgeQuote.output?.token)
    expect(bridgeQuote.output?.amount).toBe(internalBridgeQuote.output?.amount)

    // 验证 gas 相关字段
    expect(bridgeQuote.gasPrice).toBe(internalBridgeQuote.gasPrice)
    expect(bridgeQuote.gasUseEstimate).toBe(internalBridgeQuote.gasUseEstimate)
    expect(bridgeQuote.gasFee).toBe(internalBridgeQuote.gasFee)
    expect(bridgeQuote.gasFeeUSD).toBe(internalBridgeQuote.gasFeeUSD)

    // 验证 portion 字段
    expect(bridgeQuote.portionBips).toBe(internalBridgeQuote.portionBips)
    expect(bridgeQuote.portionAmount).toBe(internalBridgeQuote.portionAmount)
    expect(bridgeQuote.portionRecipient).toBe(internalBridgeQuote.portionRecipient)
  })

  it('BEST_PRICE + UNISWAPX_V2: when DUTCH_V2 fails, falls back to CLASSIC and returns 200 with CLASSIC quote', async () => {
    const internalClassicQuote: ClassicQuoteData = {
      requestId: 'req-fallback-1',
      quoteId: 'quote-fallback-1',
      blockNumber: '12345678',
      amount: '1000000000000000000',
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
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          decimals: 6,
        },
        pricePerBaseUnitRaw: '2000000000',
      },
    }
    const classicUraResponse: URAQuoteResponse = {
      routing: 'CLASSIC',
      quote: internalClassicQuote,
      allQuotes: [],
    }
    mockGenerateUnifiedRoutingQuote.mockRejectedValueOnce(new Error('DUTCH_V2 not supported on this chain'))
    mockGenerateUnifiedRoutingQuote.mockResolvedValueOnce(classicUraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
        protocols: ['V2', 'V3', 'V4', 'UNISWAPX_V2'],
      })
      .expect(200)

    const body = res.body as QuoteResponse
    expect(body.routing).toBe('CLASSIC')
    expect(body.quote).toBeDefined()
    const classicQuote = body.quote as ClassicQuote
    expect(classicQuote.quoteId).toBe(internalClassicQuote.quoteId)
    expect(classicQuote.routeString).toBe(internalClassicQuote.routeString)
    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledTimes(2)
  })

  it('BEST_PRICE + UNISWAPX_V2: when DUTCH_V2 hits the quote deadline, still falls back to CLASSIC', async () => {
    const internalClassicQuote: ClassicQuoteData = {
      requestId: 'req-deadline-fallback-1',
      quoteId: 'quote-deadline-fallback-1',
      blockNumber: '12345678',
      amount: '1000000000000000000',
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
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          decimals: 6,
        },
        pricePerBaseUnitRaw: '2000000000',
      },
    }
    const classicUraResponse: URAQuoteResponse = {
      routing: 'CLASSIC',
      quote: internalClassicQuote,
      allQuotes: [],
    }
    mockGenerateUnifiedRoutingQuote.mockRejectedValueOnce(new Error('quote request deadline exceeded'))
    mockGenerateUnifiedRoutingQuote.mockResolvedValueOnce(classicUraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
        protocols: ['V2', 'V3', 'V4', 'UNISWAPX_V2'],
      })
      .expect(200)

    const body = res.body as QuoteResponse
    expect(body.routing).toBe('CLASSIC')
    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledTimes(2)
  })

  it('exposes localFirstShortcuts on /v1/quote in test env when generateQuote returns it', async () => {
    const internalClassicQuote: ClassicQuoteData = {
      requestId: 'req-local-shortcuts-1',
      quoteId: 'quote-local-shortcuts-1',
      blockNumber: '12345678',
      amount: '1000000000000000000',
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
    }
    const classicUraResponse: URAQuoteResponse = {
      routing: 'CLASSIC',
      quote: internalClassicQuote,
      allQuotes: [],
      localFirstShortcuts: { skippedGasProbe: true, skippedOnChainRefresh: false },
    }
    mockGenerateUnifiedRoutingQuote.mockResolvedValueOnce(classicUraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(200)

    const body = res.body as QuoteResponse & {
      localFirstShortcuts?: { skippedGasProbe: boolean; skippedOnChainRefresh: boolean }
    }
    expect(body.localFirstShortcuts).toEqual({
      skippedGasProbe: true,
      skippedOnChainRefresh: false,
    })
  })

  it('handles quoteService errors gracefully', async () => {
    mockGenerateUnifiedRoutingQuote.mockRejectedValue(new Error('Quote generation failed'))

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(500)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('InternalServerError')
  })

  it('maps bridge quote unavailability to BridgeQuoteUnavailable (frontend-friendly business code)', async () => {
    mockGenerateUnifiedRoutingQuote.mockRejectedValue(new BridgeQuoteUnavailableError())

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 10,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0x1111111111111111111111111111111111111111',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(500)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('BridgeQuoteUnavailable')
    expect(String(res.body.detail)).toContain(BRIDGE_QUOTE_UNAVAILABLE_MESSAGE)
  })

  it('should return 404 for retired /v1/indicative_quote (use /v1/quote + FASTEST)', async () => {
    const res = await request(app)
      .post('/api/trading/v1/indicative_quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 480,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: DEFAULT_NATIVE_ADDRESS,
      })
      .expect(404)

    expect(res.status).toBe(404)
  })

  it('validates required request fields', async () => {
    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        // Missing required fields: type, amount, tokenIn, tokenOut, swapper
        tokenInChainId: 1,
        tokenOutChainId: 1,
      })
      .expect(400)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('rejects amount zero with 400 RequestValidationError', async () => {
    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '0',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(400)

    expect(res.body.errorCode).toBe('RequestValidationError')
    expect(res.body.detail).toMatch(/amount must be a positive integer string/)
  })

  it('returns 500 QuoteGenerationError when DUTCH_V3 quote has no outputs', async () => {
    const v3InternalNoOutputs: DutchOrderV3QuoteData = {
      orderInfo: {
        reactor: '0x0000000000000000000000000000000000000001',
        swapper: '0x0000000000000000000000000000000000000002',
        nonce: '1',
        deadline: deadlineFromNowUnixSec(60),
        additionalValidationContract: '0x0000000000000000000000000000000000000000',
        additionalValidationData: '0x',
        input: {
          startAmount: '1000000000000000000',
          maxAmount: '1000000000000000000',
          adjustmentPerGweiBaseFee: '0',
          curve: { relativeBlocks: [], relativeAmounts: [] },
        },
        outputs: [],
        exclusiveFiller: '0x0000000000000000000000000000000000000000',
        exclusivityOverrideBps: '0',
        permit2Signature: '0x',
        startingBaseFee: '1',
      },
      inputToken: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      encodedOrder: '0x1234',
      quoteId: 'quote-v3-empty',
      requestId: 'req-empty',
      orderHash: '0xhash',
      deadlineBufferSecs: 300,
      slippageTolerance: '0.5',
      permitData: { domain: { name: 'Permit2', chainId: 1, verifyingContract: '0x0000000000000000000000000000000000000003' }, types: {}, values: {} },
      portionBips: 0,
      portionAmount: '0',
      portionRecipient: '0x0000000000000000000000000000000000000002',
    }
    mockGenerateUnifiedRoutingQuote.mockResolvedValue({
      routing: 'DUTCH_V3',
      quote: v3InternalNoOutputs,
      allQuotes: [],
    })

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'UNISWAPX',
      })
      .expect(500)

    expect(res.body.errorCode).toBe('QuoteGenerationError')
    expect(res.body.detail).toMatch(/no outputs/)
  })

  it('handles invalid chainId gracefully', async () => {
    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 999999, // Invalid chain ID (not in supported list)
        tokenOutChainId: 999999,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })

    // Should return 400 for invalid chainId
    expect([400, 500]).toContain(res.status)
    expect(res.body).toHaveProperty('errorCode')
  })

  it('maps internal CLASSIC quote to Trading API ClassicQuote shape', async () => {
    // route: [] 与前端一致：apps/web state/routing/utils computeRoutes 在 routes.length===0 时返回 []（无池级路径仍可带 aggregate amount/quote）。
    // 生产端 quoteService.buildClassicQuoteData 在 amount>0 时始终写入 marketPrice，与 route 是否为空无关；夹具应同时反映这两点。
    const internalClassicQuote: ClassicQuoteData = {
      requestId: 'req-classic-1',
      quoteId: 'quote-classic-1',
      blockNumber: '12345678',
      amount: '1000000000000000000',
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
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          decimals: 6,
        },
        pricePerBaseUnitRaw: '2000000000',
      },
    }

    const uraResponse: URAQuoteResponse = {
      routing: 'CLASSIC',
      quote: internalClassicQuote,
      allQuotes: [],
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(200)

    const body = res.body as QuoteResponse

    expect(body.routing).toBe('CLASSIC')
    const classicQuote = body.quote as ClassicQuote

    // 验证基本字段映射
    expect(classicQuote.quoteId).toBe(internalClassicQuote.quoteId)
    expect(classicQuote.blockNumber).toBe(internalClassicQuote.blockNumber)
    expect(classicQuote.routeString).toBe(internalClassicQuote.routeString)
    expect(classicQuote.gasUseEstimate).toBe(internalClassicQuote.gasUseEstimate)
    expect(classicQuote.gasPrice).toBe(internalClassicQuote.gasPriceWei)

    // 验证 input/output 字段
    expect(classicQuote.input?.amount).toBe(internalClassicQuote.amount)
    expect(classicQuote.output?.amount).toBe(internalClassicQuote.quote)

    // 验证 gas 相关字段
    expect(classicQuote.gasFee).toBeDefined()
    expect(classicQuote.gasFeeUSD).toBe(internalClassicQuote.gasUseEstimateUSD)
    // 向后兼容：旧字段仍保留；新字段 marketPrice 提供显式 base/quote 契约
    expect((body as QuoteResponse & { marketPricePerBaseUnitQuoteRaw?: string }).marketPricePerBaseUnitQuoteRaw).toBe('2000000000')
    const marketPrice = (body as QuoteResponse & {
      marketPrice?: {
        baseToken: { chainId: number; address: string; decimals: number }
        quoteToken: { chainId: number; address: string; decimals: number }
        pricePerBaseUnitRaw: string
      }
    }).marketPrice
    expect(marketPrice?.baseToken.chainId).toBe(1)
    expect(marketPrice?.baseToken.address).toBe(DEFAULT_NATIVE_ADDRESS)
    expect(marketPrice?.baseToken.decimals).toBe(18)
    expect(marketPrice?.quoteToken.chainId).toBe(1)
    expect(marketPrice?.quoteToken.address).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    expect(marketPrice?.quoteToken.decimals).toBe(6)
    expect(marketPrice?.pricePerBaseUnitRaw).toBe('2000000000')

    // CLASSIC 无 permitData，getPermitDataFromQuote 应返回 null；requestId 来自 internal
    expect(body.permitData).toBeNull()
    expect(body.requestId).toBe(internalClassicQuote.requestId)
  })

  it('forwards slippageTolerance into generateUnifiedRoutingQuote (quoteService + AlphaRouter)', async () => {
    mockGenerateUnifiedRoutingQuote.mockResolvedValue({
      routing: 'CLASSIC',
      quote: {
        requestId: 'req-slippage',
        quoteId: 'quote-slippage',
        blockNumber: '1',
        amount: '1000000000000000000',
        amountDecimals: '18',
        quote: '2000000000',
        quoteDecimals: '6',
        route: [],
        routeString: 'DAI -> USDT',
        slippage: 20,
      },
      allQuotes: [],
    })

    await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
        tokenOut: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
        swapper: '0x0000000000000000000000000000000000000002',
        slippageTolerance: 20,
      })
      .expect(200)

    expect(mockGenerateUnifiedRoutingQuote).toHaveBeenCalledWith(
      expect.objectContaining({
        classicSlippageTolerance: '20',
        configs: [
          expect.objectContaining({
            routingType: 'CLASSIC',
            slippageTolerance: 20,
          }),
        ],
      }),
      expect.anything(),
    )
  })

  it('falls back to route-based market price when marketPrice is missing', async () => {
    const internalClassicQuote: ClassicQuoteData = {
      requestId: 'req-classic-fallback-market-1',
      quoteId: 'quote-classic-fallback-market-1',
      blockNumber: '12345679',
      amount: '1000000000000000000',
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
      route: [[{
        type: 'v3-pool',
        tokenIn: {
          address: DEFAULT_NATIVE_ADDRESS,
          chainId: 1,
          symbol: 'ETH',
          decimals: 18,
        },
        tokenOut: {
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          chainId: 1,
          symbol: 'USDC',
          decimals: 6,
        },
        sqrtRatioX96: '1',
        liquidity: '1',
        tickCurrent: '0',
        fee: '500',
      }]],
      routeString: 'ETH -> USDC',
    }

    const uraResponse: URAQuoteResponse = {
      routing: 'CLASSIC',
      quote: internalClassicQuote,
      allQuotes: [],
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(200)

    const body = res.body as QuoteResponse & {
      marketPricePerBaseUnitQuoteRaw?: string
      marketPrice?: {
        baseToken: { chainId: number; address: string; decimals: number }
        quoteToken: { chainId: number; address: string; decimals: number }
        pricePerBaseUnitRaw: string
      }
    }

    expect(body.routing).toBe('CLASSIC')
    expect(body.marketPricePerBaseUnitQuoteRaw).toBe('2000000000')
    expect(body.marketPrice?.pricePerBaseUnitRaw).toBe('2000000000')
    expect(body.marketPrice?.baseToken.address).toBe(DEFAULT_NATIVE_ADDRESS)
    expect(body.marketPrice?.quoteToken.address).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('returns 200 classic response for empty-route zero-quote (frontend NOT_FOUND contract)', async () => {
    const internalClassicQuote: ClassicQuoteData = {
      requestId: 'req-classic-not-found-1',
      quoteId: 'quote-classic-not-found-1',
      blockNumber: '12345680',
      amount: '1000000000000000000',
      amountDecimals: '18',
      quote: '0',
      quoteDecimals: '6',
      quoteGasAdjusted: '0',
      quoteGasAdjustedDecimals: '6',
      gasUseEstimate: '0',
      gasUseEstimateUSD: '0',
      gasPriceWei: '0',
      gasUseEstimateQuote: '0',
      gasUseEstimateQuoteDecimals: '6',
      route: [],
      routeString: '',
      marketPrice: {
        baseToken: {
          chainId: 1,
          address: DEFAULT_NATIVE_ADDRESS,
          decimals: 18,
        },
        quoteToken: {
          chainId: 1,
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          decimals: 6,
        },
        pricePerBaseUnitRaw: '0',
      },
    }

    mockGenerateUnifiedRoutingQuote.mockResolvedValueOnce({
      routing: 'CLASSIC',
      quote: internalClassicQuote,
      allQuotes: [],
    })

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(200)

    const body = res.body as QuoteResponse
    expect((body as { errorCode?: string }).errorCode).toBeUndefined()
    expect(body.routing).toBe('CLASSIC')
    const classicQuote = body.quote as ClassicQuote
    expect(classicQuote.quote).toBe('0')
    expect(classicQuote.route).toEqual([])
  })

  it('returns gasEstimates on ClassicQuote when request includes gasStrategies', async () => {
    // Production attaches by default; Anvil exclusive (.env.defaults) gates on QUOTE_ANVIL_ATTACH_GAS_ESTIMATES.
    const prevAttach = process.env.QUOTE_ATTACH_GAS_ESTIMATES
    const prevAnvilAttach = process.env.QUOTE_ANVIL_ATTACH_GAS_ESTIMATES
    process.env.QUOTE_ATTACH_GAS_ESTIMATES = 'true'
    process.env.QUOTE_ANVIL_ATTACH_GAS_ESTIMATES = 'true'
    try {
      const internalClassicQuote: ClassicQuoteData = {
        requestId: 'req-gas-1',
        quoteId: 'quote-gas-1',
        blockNumber: '12345678',
        amount: '1000000000000000000',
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
      }
      mockGenerateUnifiedRoutingQuote.mockResolvedValue({
        routing: 'CLASSIC',
        quote: internalClassicQuote,
        allQuotes: [],
      })

      const mockGasEstimates = [
        { gasFee: '10000000000000000', gasLimit: '200000', gasPrice: '50000000000' },
      ]
      mockGetGasEstimatesForClassicQuote.mockResolvedValueOnce(mockGasEstimates)

      const res = await request(app)
        .post('/api/trading/v1/quote')
        .send({
          type: 'EXACT_INPUT',
          amount: '1000000000000000000',
          tokenInChainId: 1,
          tokenOutChainId: 1,
          tokenIn: DEFAULT_NATIVE_ADDRESS,
          tokenOut: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          swapper: '0x0000000000000000000000000000000000000002',
          routingPreference: 'BEST_PRICE',
          gasStrategies: [
            {
              limitInflationFactor: 1.15,
              displayLimitInflationFactor: 1.2,
              priceInflationFactor: 1.2,
              percentileThresholdFor1559Fee: 60,
            },
          ],
        })
        .expect(200)

      const body = res.body as QuoteResponse
      expect(body.routing).toBe('CLASSIC')
      const classicQuote = body.quote as ClassicQuote & { gasEstimates?: Array<{ gasFee: string; gasLimit: string; gasPrice?: string }> }
      expect(classicQuote.gasEstimates).toBeDefined()
      expect(classicQuote.gasEstimates).toHaveLength(1)
      expect(classicQuote.gasEstimates![0]).toHaveProperty('gasFee')
      expect(classicQuote.gasEstimates![0].gasFee).toEqual(mockGasEstimates[0].gasFee)
      expect(classicQuote.gasEstimates![0]).toHaveProperty('gasLimit')
      expect(classicQuote.gasEstimates![0].gasLimit).toEqual(mockGasEstimates[0].gasLimit)
      expect(classicQuote.gasEstimates![0]).toHaveProperty('gasPrice')
      expect(classicQuote.gasEstimates![0].gasPrice).toEqual(mockGasEstimates[0].gasPrice)
      expect(mockGetGasEstimatesForClassicQuote).toHaveBeenCalledTimes(1)
    } finally {
      if (prevAttach === undefined) {
        delete process.env.QUOTE_ATTACH_GAS_ESTIMATES
      } else {
        process.env.QUOTE_ATTACH_GAS_ESTIMATES = prevAttach
      }
      if (prevAnvilAttach === undefined) {
        delete process.env.QUOTE_ANVIL_ATTACH_GAS_ESTIMATES
      } else {
        process.env.QUOTE_ANVIL_ATTACH_GAS_ESTIMATES = prevAnvilAttach
      }
    }
  })
})


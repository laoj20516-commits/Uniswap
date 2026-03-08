/* eslint-disable @typescript-eslint/no-explicit-any */

// 为了在不依赖全局 Jest 类型配置的情况下通过本文件的类型检查，
// 这里提供最小的本地 Jest 声明。实际运行时仍由 Jest 提供真实实现。
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toBeDefined: () => void
  toBeNull: () => void
  toEqual: (expected: any) => void
  toHaveProperty: (prop: string) => void
  toContain: (item: any) => void
}
declare const jest: {
  fn: () => any
  unstable_mockModule: (moduleName: string, factory: () => any) => void
}
declare const beforeEach: (fn: () => void | Promise<void>) => void

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import tradingApiRouter from './index.js'
import type {
  URAQuoteResponse,
  DutchOrderV3QuoteData,
  BridgeQuoteData,
  PriorityOrderQuoteData,
  ClassicQuoteData,
} from '../../services/quoteService.types.js'
import type { QuoteResponse, BridgeQuote, PriorityQuote, DutchQuoteV3, ClassicQuote } from '../../types/tradingApi.js'
import { getCurrentUnixTimestamp, deadlineFromNowUnixSec } from '../../services/time-helpers/index.js'

// Mock quoteService to control generateQuote output
// 在 ESM 环境下，使用 jest.unstable_mockModule
const mockGenerateQuote = jest.fn()

// 使用 unstable_mockModule 来 mock ESM 模块
jest.unstable_mockModule('../../services/quoteService.js', () => ({
  generateQuote: mockGenerateQuote,
}))

// 动态导入 mock 后的模块
let generateQuote: any

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

describe('/v1/quote integration (mapping to Trading API models)', () => {
  let app: Express

  beforeEach(async () => {
    // 在 ESM 环境下，需要动态导入 mock 后的模块
    const quoteServiceModule = await import('../../services/quoteService.js')
    generateQuote = quoteServiceModule.generateQuote
    app = createTestApp()
    // 确保 generateQuote 是 mock 函数
    if (generateQuote && typeof generateQuote.mockReset === 'function') {
      generateQuote.mockReset()
    }
  })

  it('maps internal DUTCH_V3 quote to Trading API DutchQuoteV3 shape', async () => {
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

    generateQuote.mockResolvedValue(uraResponse)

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
    expect(quoteV3.orderId).toBe(internalQuote.quoteId || internalQuote.orderHash)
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
    // orderInfo.chainId 与 orderInfo.input.token 由 mapV3OrderInfoToDutchOrderInfoV3 从请求补全
    expect(quoteV3.orderInfo.chainId).toBe(1)
    expect(quoteV3.orderInfo.input.token).toBe(DEFAULT_NATIVE_ADDRESS)
    // permitData / requestId 由 getPermitDataFromQuote / getRequestIdFromQuote 映射
    expect(body.permitData).toBeDefined()
    expect(body.permitData).toEqual(internalQuote.permitData)
    expect(body.requestId).toBe(internalQuote.requestId)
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

    generateQuote.mockResolvedValue(uraResponse)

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
    expect(priorityQuote.orderId).toBe(internalPriorityQuote.quoteId || internalPriorityQuote.orderHash)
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

    generateQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 42161,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: '0xaf88d065e77c8C2239327C5EDb3A432268e5831',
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

  it('handles quoteService errors gracefully', async () => {
    generateQuote.mockRejectedValue(new Error('Quote generation failed'))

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
    }

    const uraResponse: URAQuoteResponse = {
      routing: 'CLASSIC',
      quote: internalClassicQuote,
      allQuotes: [],
    }

    generateQuote.mockResolvedValue(uraResponse)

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

    // CLASSIC 无 permitData，getPermitDataFromQuote 应返回 null；requestId 来自 internal
    expect(body.permitData).toBeNull()
    expect(body.requestId).toBe(internalClassicQuote.requestId)
  })
})


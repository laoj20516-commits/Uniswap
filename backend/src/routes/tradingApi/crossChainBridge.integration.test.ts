// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严，本文件以集成 mock 为主
/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS } from './config/swappableTokensConfig.js'
import { QUOTE_SUPPORTED_CHAIN_IDS } from '../../utils/quoteQueryParamsSchema.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../constants/chainAddresses.js'
import { getCurrentUnixTimestamp, deadlineFromNowUnixSec } from '../../services/time-helpers/index.js'
import type { GetSwappableTokensResponse } from '../../types/tradingApi.js'
import { SafetyLevel } from '../../types/tradingApi.js'
import type { BridgeQuoteData, URAQuoteResponse } from '../../services/quoteService.types.js'
import type { BridgeQuote, QuoteResponse } from '../../types/tradingApi.js'
import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'

jest.mock('./services/swappableTokensService.js', () => ({
  getSwappableTokensService: jest.fn(),
}))

jest.mock('../../services/quoteService.js', () => ({
  generateQuote: jest.fn(),
}))

import * as swappableTokensService from './services/swappableTokensService.js'
import * as quoteService from '../../services/quoteService.js'
import tradingApiRouter from './index.js'

const mockGetSwappableTokensService =
  swappableTokensService.getSwappableTokensService as jest.MockedFunction<
    typeof swappableTokensService.getSwappableTokensService
  >
const mockGenerateQuote = quoteService.generateQuote as jest.MockedFunction<typeof quoteService.generateQuote>

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

const project = {
  logo: { url: 'https://didcmo2jyrnku.cloudfront.net/assets/eth.png' },
  safetyLevel: SafetyLevel.VERIFIED,
  isSpam: false,
}

function crossNetworkEthToken(chainId: number): GetSwappableTokensResponse['tokens'][number] {
  return {
    chainId,
    address: NATIVE_ADDRESS_FOR_TRADING_API,
    symbol: 'ETH',
    name: `ETH (${chainId})`,
    decimals: 18,
    project,
  }
}

describe('Cross-chain bridge integration (minimal checklist)', () => {
  let app: Express

  beforeEach(() => {
    mockGetSwappableTokensService.mockReset()
    mockGenerateQuote.mockReset()
    app = createTestApp()
  })

  it('QUOTE_SUPPORTED_CHAIN_IDS includes every official cross-network ETH display chain', () => {
    for (const chainId of OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS) {
      expect(QUOTE_SUPPORTED_CHAIN_IDS).toContain(chainId)
    }
    expect(QUOTE_SUPPORTED_CHAIN_IDS).toContain(59144)
  })

  it('GET swappable_tokens returns all official cross-network ETH destination chainIds', async () => {
    const tokens = OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS.map((chainId) =>
      crossNetworkEthToken(chainId),
    )
    mockGetSwappableTokensService.mockResolvedValue({
      requestId: 'req-cross-chain-swappable',
      tokens,
    })

    const res = await request(app)
      .get('/api/trading/v1/swappable_tokens')
      .query({ tokenIn: NATIVE_ADDRESS_FOR_TRADING_API, tokenInChainId: 1 })
      .expect(200)

    const body = res.body as GetSwappableTokensResponse
    const chainIds = body.tokens.map((t) => t.chainId).sort((a, b) => a - b)
    expect(chainIds).toEqual([...OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS].sort((a, b) => a - b))
    expect(chainIds).toContain(130)
    expect(chainIds).toContain(8453)
  })

  it('POST quote maps mainnet ETH → Unichain ETH to routing BRIDGE', async () => {
    const internalBridgeQuote: BridgeQuoteData = {
      quoteId: 'bridge-quote-unichain',
      requestId: 'req-bridge-unichain',
      chainId: 1,
      destinationChainId: 130,
      swapper: '0x0000000000000000000000000000000000000002',
      input: {
        token: DEFAULT_NATIVE_ADDRESS,
        amount: '1000000000000000000',
        decimals: '18',
      },
      output: {
        token: DEFAULT_NATIVE_ADDRESS,
        amount: '990000000000000000',
        decimals: '18',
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

    mockGenerateQuote.mockResolvedValue(uraResponse)

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 130,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: DEFAULT_NATIVE_ADDRESS,
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'BEST_PRICE',
      })
      .expect(200)

    const body = res.body as QuoteResponse
    expect(body.routing).toBe('BRIDGE')
    const bridgeQuote = body.quote as BridgeQuote
    expect(bridgeQuote.destinationChainId).toBe(130)
    expect(bridgeQuote.chainId).toBe(1)
  })
})

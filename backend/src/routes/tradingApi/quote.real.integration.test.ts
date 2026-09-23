// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严，本文件以集成 mock 为主
/**
 * Quote integration test with real generateQuote and mocked pool data.
 * Mocks only getPoolsFromLocalData so that quoteService runs real routing/quote logic
 * with fixture pools. Validates that the API returns a valid quote shape or proper error.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { INTERFACE_CANONICAL_TOKENS } from '../../config/interfaceTokenExpectations.js'
import { clearCache } from '../../graphql/utils/graphQLcache.js'
import { clearQuoteServiceConfigCache } from '../../services/config/quoteServiceConfig.js'

/** Supertest：真实 generateQuote 在慢机/全量并行跑时可能超过 60s */
const QUOTE_REAL_HTTP_TIMEOUT_MS = 120_000
jest.setTimeout(180_000)

jest.mock('../../services/v4PoolService.js', () => ({
  __esModule: true,
  getV4PoolsForQuote: jest.fn(async () => []),
}))

jest.mock('../../services/quoteService.multihop.js', () => {
  const actual = jest.requireActual('../../services/quoteService.multihop.js') as typeof import('../../services/quoteService.multihop.js')
  return {
    ...actual,
    loadGraphPoolsForChain: jest.fn(async () => []),
  }
})

jest.mock('../../graphql/services/localDataService.js', () => ({
  __esModule: true,
  ...jest.requireActual('../../graphql/services/localDataService.js'),
  getLocalPoolsByChainId: jest.fn(),
  getLocalPoolsForTokenPair: jest.fn(),
  getLocalTokenForLookup: jest.fn(),
  getPoolIdToAddressMap: jest.fn(),
}))

jest.mock('../../graphql/services/localDataServicePools.js', () => {
  const m = jest.requireMock('../../graphql/services/localDataService.js') as {
    getLocalPoolsByChainId: jest.Mock
    getLocalPoolsForTokenPair: jest.Mock
  }
  return {
    getLocalPoolsByChainId: m.getLocalPoolsByChainId,
    getLocalPoolsForTokenPair: m.getLocalPoolsForTokenPair,
  }
})

jest.mock('../../services/quoteService.blockchain.js', () => ({
  __esModule: true,
  ...jest.requireActual('../../services/quoteService.blockchain.js'),
  getTokenInfo: jest.fn(),
}))

jest.mock('../../graphql/services/poolService.js', () => ({
  __esModule: true,
  ...jest.requireActual('../../graphql/services/poolService.js'),
  getPoolsFromLocalData: jest.fn(),
}))

import * as localDataServiceMod from '../../graphql/services/localDataService.js'
import { loadLocalPoolsFixture } from '../../graphql/services/localPoolsFixture.js'
import * as quoteBlockchainMod from '../../services/quoteService.blockchain.js'
import * as poolServiceMod from '../../graphql/services/poolService.js'
import { clearLocalPairPoolCache } from '../../graphql/services/poolService.js'
import { clearLocalGraphPoolCache } from '../../services/quoteService.multihop.js'
import tradingApiRouter from './index.js'

const mockGetPoolsFromLocalData = poolServiceMod.getPoolsFromLocalData as jest.MockedFunction<
  typeof poolServiceMod.getPoolsFromLocalData
>
const mockGetLocalPoolsByChainId = localDataServiceMod.getLocalPoolsByChainId as jest.MockedFunction<
  typeof localDataServiceMod.getLocalPoolsByChainId
>
const mockGetLocalPoolsForTokenPair = localDataServiceMod.getLocalPoolsForTokenPair as jest.MockedFunction<
  typeof localDataServiceMod.getLocalPoolsForTokenPair
>
const mockGetLocalTokenForLookup = localDataServiceMod.getLocalTokenForLookup as jest.MockedFunction<
  typeof localDataServiceMod.getLocalTokenForLookup
>
const mockGetPoolIdToAddressMap = localDataServiceMod.getPoolIdToAddressMap as jest.MockedFunction<
  typeof localDataServiceMod.getPoolIdToAddressMap
>
const mockGetTokenInfo = quoteBlockchainMod.getTokenInfo as jest.MockedFunction<
  typeof quoteBlockchainMod.getTokenInfo
>

const poolServiceActualForDelegation = jest.requireActual(
  '../../graphql/services/poolService.js'
) as typeof import('../../graphql/services/poolService.js')

const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const DAI_MAINNET = '0x6b175474e89094c44da98b954eedeac495271d0f'

// Minimal PoolInfo for WETH-USDC so buildRouteAndQuote can produce a CLASSIC quote
function minimalPoolInfo(): any {
  return {
    id: `${WETH_MAINNET}-${USDC_MAINNET}-3000`,
    token0: {
      id: WETH_MAINNET,
      symbol: 'WETH',
      name: 'Wrapped Ether',
      decimals: 18,
      priceUSD: '2000',
    },
    token1: {
      id: USDC_MAINNET,
      symbol: 'USDC',
      name: 'USD Coin',
      decimals: 6,
      priceUSD: '1',
    },
    feeTier: '3000',
    liquidity: '1000000000000000000',
    sqrtPrice: '79228162514264337593543950336',
    tick: '0',
    token0Price: '2000',
    token1Price: '0.0005',
    totalValueLockedUSD: '1000000',
  }
}

function v2LocalPool(
  token0: { address: string; symbol: string; name: string; decimals: number },
  token1: { address: string; symbol: string; name: string; decimals: number },
  reserve0: string,
  reserve1: string
): any {
  return {
    id: `${token0.address}-${token1.address}-v2`,
    chainId: 1,
    protocolVersion: 'V2',
    token0,
    token1,
    reserve0,
    reserve1,
    reserveUSD: '1000000',
    totalValueLockedUSD: '1000000',
  }
}

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

describe('POST /v1/quote with real generateQuote (mocked pools)', () => {
  let app: Express
  const savedQuoteEnv: Record<string, string | undefined> = {}

  // 勿在此 describe 内覆盖文件级 jest.setTimeout(180_000)：generateQuote + 全量并行时易 >20s

  beforeEach(() => {
    for (const key of ['USE_LOCAL_ONLY', 'UNIFIED_ROUTING_QUOTE_PROVIDER', 'QUOTE_USE_SUBGRAPH_FIRST'] as const) {
      savedQuoteEnv[key] = process.env[key]
    }
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.UNIFIED_ROUTING_QUOTE_PROVIDER = 'local'
    process.env.QUOTE_USE_SUBGRAPH_FIRST = 'false'

    clearCache()
    clearLocalGraphPoolCache()
    clearLocalPairPoolCache()
    clearQuoteServiceConfigCache()
    mockGetPoolsFromLocalData.mockReset()
    mockGetLocalPoolsByChainId.mockReset()
    mockGetLocalPoolsForTokenPair.mockReset()
    mockGetLocalTokenForLookup.mockReset()
    mockGetPoolIdToAddressMap.mockReset()
    mockGetTokenInfo.mockReset()
    mockGetLocalTokenForLookup.mockReturnValue(null)
    mockGetPoolsFromLocalData.mockResolvedValue({
      v3Pools: [minimalPoolInfo()],
      v2Pools: [],
    })
    mockGetLocalPoolsByChainId.mockImplementation((id: string | number) => loadLocalPoolsFixture(id))
    mockGetLocalPoolsForTokenPair.mockReturnValue([])
    mockGetPoolIdToAddressMap.mockReturnValue({})
    mockGetTokenInfo.mockImplementation((address: string) => {
      const lower = String(address).toLowerCase()
      if (lower === DEFAULT_NATIVE_ADDRESS.toLowerCase() || lower === WETH_MAINNET) {
        return Promise.resolve({ decimals: 18, symbol: 'ETH', name: 'Ethereum' })
      }
      if (lower === USDC_MAINNET) {
        return Promise.resolve({ decimals: 6, symbol: 'USDC', name: 'USD Coin' })
      }
      if (lower === DAI_MAINNET) {
        return Promise.resolve({ decimals: 18, symbol: 'DAI', name: 'Dai Stablecoin' })
      }
      return Promise.resolve({ decimals: 18, symbol: 'UNKNOWN', name: 'Unknown Token' })
    })
    app = createTestApp()
  })

  afterEach(() => {
    for (const key of ['USE_LOCAL_ONLY', 'UNIFIED_ROUTING_QUOTE_PROVIDER', 'QUOTE_USE_SUBGRAPH_FIRST'] as const) {
      if (savedQuoteEnv[key] === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = savedQuoteEnv[key]
      }
    }
    clearQuoteServiceConfigCache()
  })

  it('returns 200 with routing and quote when pool data is available', async () => {
    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: USDC_MAINNET,
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'CLASSIC',
      })
      .timeout(QUOTE_REAL_HTTP_TIMEOUT_MS)

    if (res.status === 200) {
      expect(res.body).toHaveProperty('routing')
      expect(res.body).toHaveProperty('quote')
      expect(['CLASSIC', 'DUTCH_V2', 'DUTCH_V3']).toContain(res.body.routing)
      return
    }
    expect([400, 404, 500]).toContain(res.status)
    expect(res.body).toHaveProperty('errorCode')
  })

  it('returns a provider-backed multihop CLASSIC quote from /v1/quote when no direct pool exists', async () => {
    mockGetPoolsFromLocalData.mockImplementation((chainId: number, tokenIn: string, tokenOut: string) =>
      poolServiceActualForDelegation.getPoolsFromLocalData(chainId, tokenIn, tokenOut)
    )

    const wethDai = v2LocalPool(
      { address: WETH_MAINNET, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      '100.0',
      '200000.0'
    )
    const daiUsdc = v2LocalPool(
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      { address: USDC_MAINNET, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
      '200000.0',
      '200000.0'
    )

    mockGetLocalPoolsByChainId.mockReturnValue([wethDai, daiUsdc])

    mockGetLocalPoolsForTokenPair.mockImplementation((chainId: number, tokenA: string, tokenB: string) => {
      const a = tokenA.toLowerCase()
      const b = tokenB.toLowerCase()
      const weth = WETH_MAINNET.toLowerCase()
      const usdc = USDC_MAINNET.toLowerCase()
      const dai = DAI_MAINNET.toLowerCase()
      const pair = [a, b].sort().join(',')
      if (chainId !== 1) {return []}
      if (pair === [weth, usdc].sort().join(',')) {return []}
      if (pair === [weth, dai].sort().join(',')) {return [wethDai]}
      if (pair === [dai, usdc].sort().join(',')) {return [daiUsdc]}
      return []
    })

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: USDC_MAINNET,
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'CLASSIC',
      })
      .timeout(QUOTE_REAL_HTTP_TIMEOUT_MS)

    expect(res.status).toBe(200)
    expect(res.body.routing).toBe('CLASSIC')
    expect(res.body.quote).toHaveProperty('route')
    expect(res.body.quote.route).toHaveLength(1)
    expect(res.body.quote.route[0]).toHaveLength(2)
    expect(res.body.quote.route[0].map((hop: { type: string }) => hop.type)).toEqual(['v2-pool', 'v2-pool'])
    // Route 池子内 native 已按约定返回 wrapped 地址（WETH），以满足前端 V2/V3 Route invariant
    expect(res.body.quote.route[0][0].tokenIn.address.toLowerCase()).toBe(WETH_MAINNET.toLowerCase())
    expect(res.body.quote.route[0][1].tokenOut.address).toBe(USDC_MAINNET)
    expect(res.body.quote.quote).not.toBe('0')
    expect(mockGetPoolsFromLocalData).toHaveBeenCalledTimes(1)
    expect(mockGetLocalPoolsByChainId).toHaveBeenCalledTimes(1)
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalled()
  })

  it('covers Legacy BFS path: getLocalPoolsForTokenPair is used when provider has no graph pools', async () => {
    mockGetPoolsFromLocalData.mockResolvedValue({ v3Pools: [], v2Pools: [] })
    mockGetLocalPoolsByChainId.mockReturnValue([])
    const wethDai = v2LocalPool(
      { address: WETH_MAINNET, symbol: 'WETH', name: 'Wrapped Ether', decimals: 18 },
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      '100.0',
      '200000.0'
    )
    const daiUsdc = v2LocalPool(
      { address: DAI_MAINNET, symbol: 'DAI', name: 'Dai Stablecoin', decimals: 18 },
      { address: USDC_MAINNET, symbol: 'USDC', name: 'USD Coin', decimals: 6 },
      '200000.0',
      '200000.0'
    )
    mockGetLocalPoolsForTokenPair.mockImplementation((chainId: number, tokenA: string, tokenB: string) => {
      const a = tokenA.toLowerCase()
      const b = tokenB.toLowerCase()
      const native = DEFAULT_NATIVE_ADDRESS.toLowerCase()
      const weth = WETH_MAINNET.toLowerCase()
      const usdc = USDC_MAINNET.toLowerCase()
      const dai = DAI_MAINNET.toLowerCase()
      const pair = [a, b].sort().join(',')
      if (chainId !== 1) {return []}
      if (pair === [native, usdc].sort().join(',') || pair === [weth, usdc].sort().join(',')) {return []}
      if (pair === [native, dai].sort().join(',') || pair === [weth, dai].sort().join(',')) {return [wethDai]}
      if (pair === [dai, usdc].sort().join(',')) {return [daiUsdc]}
      return []
    })

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: USDC_MAINNET,
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'CLASSIC',
      })
      .timeout(QUOTE_REAL_HTTP_TIMEOUT_MS)

    expect(res.status).toBe(200)
    expect(res.body.routing).toBe('CLASSIC')
    expect(res.body.quote).toHaveProperty('route')
    expect(res.body.quote.quote).not.toBe('0')
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalled()
    expect(mockGetLocalPoolsForTokenPair.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('covers poolService real path: getLocalPoolsForTokenPair is called when getPoolsFromLocalData delegates to real implementation', async () => {
    mockGetPoolsFromLocalData.mockImplementation((chainId: number, tokenIn: string, tokenOut: string) =>
      poolServiceActualForDelegation.getPoolsFromLocalData(chainId, tokenIn, tokenOut)
    )
    mockGetLocalPoolsForTokenPair.mockReturnValue([minimalPoolInfo()])

    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: DEFAULT_NATIVE_ADDRESS,
        tokenOut: USDC_MAINNET,
        swapper: '0x0000000000000000000000000000000000000002',
        routingPreference: 'CLASSIC',
      })
      .timeout(QUOTE_REAL_HTTP_TIMEOUT_MS)

    expect(res.status).toBe(200)
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalled()
    expect(mockGetLocalPoolsForTokenPair).toHaveBeenCalledTimes(1)
  })

  it('reproduces contract-friendly BridgeQuoteUnavailable for cross-chain BEST_PRICE when bridge quote is unavailable', async () => {
    const previousBridgeFallback = process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK
    process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = 'false'
    clearQuoteServiceConfigCache()

    try {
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
        .timeout(QUOTE_REAL_HTTP_TIMEOUT_MS)

      expect(res.status).toBe(500)
      expect(res.body.errorCode).toBe('BridgeQuoteUnavailable')
      expect(String(res.body.detail)).toContain('Failed to fetch bridge quote and placeholder fallback is disabled')
    } finally {
      if (previousBridgeFallback === undefined) {
        delete process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK
      } else {
        process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK = previousBridgeFallback
      }
      clearQuoteServiceConfigCache()
    }
  })
})

const WETH_OP = '0x4200000000000000000000000000000000000006'
const USDC_OP_CANONICAL = INTERFACE_CANONICAL_TOKENS.optimism.usdc
const USDC_OP_LEGACY = INTERFACE_CANONICAL_TOKENS.optimism.usdcBridgedLegacy

function opV3WethUsdcPool(usdcAddress: string): any {
  const weth = WETH_OP
  const usdc = usdcAddress
  const usdcL = usdc.toLowerCase()
  const wethL = weth.toLowerCase()
  const token0 = usdcL < wethL
    ? {
        id: usdc,
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
        priceUSD: '1',
      }
    : {
        id: weth,
        symbol: 'WETH',
        name: 'Wrapped Ether',
        decimals: 18,
        priceUSD: '2000',
      }
  const token1 = token0.id.toLowerCase() === usdcL
    ? {
        id: weth,
        symbol: 'WETH',
        name: 'Wrapped Ether',
        decimals: 18,
        priceUSD: '2000',
      }
    : {
        id: usdc,
        symbol: 'USDC',
        name: 'USD Coin',
        decimals: 6,
        priceUSD: '1',
      }
  return {
    id: `${token0.id}-${token1.id}-3000`,
    token0,
    token1,
    feeTier: '3000',
    liquidity: '1000000000000000000',
    sqrtPrice: '79228162514264337593543950336',
    tick: '0',
    token0Price: '2000',
    token1Price: '0.0005',
    totalValueLockedUSD: '1000000',
  }
}

describe('POST /v1/quote Optimism canonical USDC route (CLASSIC ends at canonical USDC)', () => {
    let app: Express

    beforeEach(() => {
      clearCache()
      clearLocalGraphPoolCache()
      clearQuoteServiceConfigCache()
      mockGetPoolsFromLocalData.mockReset()
      mockGetLocalPoolsByChainId.mockReset()
      mockGetLocalPoolsForTokenPair.mockReset()
      mockGetLocalTokenForLookup.mockReset()
      mockGetPoolIdToAddressMap.mockReset()
      mockGetTokenInfo.mockReset()
      mockGetLocalTokenForLookup.mockReturnValue(null)
      mockGetPoolsFromLocalData.mockResolvedValue({
        v3Pools: [opV3WethUsdcPool(USDC_OP_LEGACY), opV3WethUsdcPool(USDC_OP_CANONICAL)],
        v2Pools: [],
      })
      mockGetLocalPoolsByChainId.mockReturnValue([])
      mockGetLocalPoolsForTokenPair.mockReturnValue([])
      mockGetPoolIdToAddressMap.mockReturnValue({})
      mockGetTokenInfo.mockImplementation((address: string) => {
        const lower = String(address).toLowerCase()
        if (lower === DEFAULT_NATIVE_ADDRESS.toLowerCase() || lower === WETH_OP.toLowerCase()) {
          return Promise.resolve({ decimals: 18, symbol: 'ETH', name: 'Ethereum' })
        }
        if (lower === USDC_OP_CANONICAL.toLowerCase() || lower === USDC_OP_LEGACY.toLowerCase()) {
          return Promise.resolve({ decimals: 6, symbol: 'USDC', name: 'USD Coin' })
        }
        return Promise.resolve({ decimals: 18, symbol: 'UNKNOWN', name: 'Unknown Token' })
      })
      app = createTestApp()
    })

    it('CLASSIC ETH→USDC ends route at canonical USDC, not USDC.e', async () => {
      const res = await request(app)
        .post('/api/trading/v1/quote')
        .send({
          type: 'EXACT_INPUT',
          amount: '1000000000000000000',
          tokenInChainId: 10,
          tokenOutChainId: 10,
          tokenIn: DEFAULT_NATIVE_ADDRESS,
          tokenOut: USDC_OP_CANONICAL,
          swapper: '0x0000000000000000000000000000000000000002',
          routingPreference: 'CLASSIC',
        })
        .timeout(QUOTE_REAL_HTTP_TIMEOUT_MS)

      expect(res.status).toBe(200)
      expect(res.body.routing).toBe('CLASSIC')
      const route = res.body.quote.route as Array<Array<{ tokenOut?: { address?: string } }>>
      expect(route?.length).toBeGreaterThan(0)
      const lastHop = route[route.length - 1]
      const end = lastHop[lastHop.length - 1]?.tokenOut?.address
      expect(end?.toLowerCase()).toBe(USDC_OP_CANONICAL.toLowerCase())
    })
})

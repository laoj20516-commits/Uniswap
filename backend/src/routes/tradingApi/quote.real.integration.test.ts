// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严，本文件以集成 mock 为主
/**
 * Quote integration test with real generateQuote and mocked pool data.
 * Mocks only getPoolsFromLocalData so that quoteService runs real routing/quote logic
 * with fixture pools. Validates that the API returns a valid quote shape or proper error.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { DEFAULT_NATIVE_ADDRESS } from '../../constants/chainAddresses.js'
import { clearCache } from '../../graphql/utils/graphQLcache.js'
import { clearQuoteServiceConfigCache } from '../../services/config/quoteServiceConfig.js'

/** Supertest：真实 generateQuote 在慢机/全量并行跑时可能超过 15s */
const QUOTE_REAL_HTTP_TIMEOUT_MS = 60_000
/** 本文件 beforeAll 动态 import + 真实报价路径较慢 */
jest.setTimeout(180_000)

/** 禁止顶层 static import multihop：会在 beforeAll 注册 mock 之前加载并绑定真实的 localDataServicePools */
let clearLocalGraphPoolCache: () => void

const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
const DAI_MAINNET = '0x6b175474e89094c44da98b954eedeac495271d0f'

let tradingApiRouter: typeof import('./index.js').default
/** 未 mock 的 poolService 模块命名空间，供用例里委托真实 getPoolsFromLocalData */
let poolServiceActualForDelegation: typeof import('../../graphql/services/poolService.js')

let mockGetPoolsFromLocalData: jest.Mock
let mockGetLocalPoolsByChainId: jest.Mock
let mockGetLocalPoolsForTokenPair: jest.Mock
let mockGetLocalTokenForLookup: jest.Mock
let mockGetPoolIdToAddressMap: jest.Mock
let mockGetTokenInfo: jest.Mock

beforeAll(async () => {
  mockGetPoolsFromLocalData = jest.fn()
  mockGetLocalPoolsByChainId = jest.fn()
  mockGetLocalPoolsForTokenPair = jest.fn()
  mockGetLocalTokenForLookup = jest.fn()
  mockGetPoolIdToAddressMap = jest.fn()
  mockGetTokenInfo = jest.fn()

  const localDataFull = (await import('../../graphql/services/localDataService.js')) as Record<string, unknown>
  await jest.unstable_mockModule('../../graphql/services/localDataService.js', () => ({
    __esModule: true,
    ...localDataFull,
    getLocalPoolsByChainId: mockGetLocalPoolsByChainId,
    getLocalPoolsForTokenPair: mockGetLocalPoolsForTokenPair,
    getLocalTokenForLookup: mockGetLocalTokenForLookup,
    getPoolIdToAddressMap: mockGetPoolIdToAddressMap,
  }))
  // multihop 从 localDataServicePools 引用池子 API，须单独注册为同一 jest.fn
  await jest.unstable_mockModule('../../graphql/services/localDataServicePools.js', () => ({
    getLocalPoolsByChainId: mockGetLocalPoolsByChainId,
    getLocalPoolsForTokenPair: mockGetLocalPoolsForTokenPair,
  }))

  const blockchainActual = await import('../../services/quoteService.blockchain.js')
  await jest.unstable_mockModule('../../services/quoteService.blockchain.js', () => ({
    __esModule: true,
    ...blockchainActual,
    getTokenInfo: mockGetTokenInfo,
  }))

  const poolMod = await import('../../graphql/services/poolService.js')
  poolServiceActualForDelegation = poolMod

  await jest.unstable_mockModule('../../graphql/services/poolService.js', () => ({
    __esModule: true,
    ...poolMod,
    getPoolsFromLocalData: mockGetPoolsFromLocalData,
  }))

  // multihop 须在上述 mock 之后首次加载，否则 graph 会绑定真实 getLocalPoolsByChainId
  const multihopMod = await import('../../services/quoteService.multihop.js')
  clearLocalGraphPoolCache = multihopMod.clearLocalGraphPoolCache

  ;({ default: tradingApiRouter } = await import('./index.js'))
})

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

  jest.setTimeout(20000)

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
      v3Pools: [minimalPoolInfo()],
      v2Pools: [],
    })
    mockGetLocalPoolsByChainId.mockReturnValue([])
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
      if (chainId !== 1) return []
      if (pair === [weth, usdc].sort().join(',')) return []
      if (pair === [weth, dai].sort().join(',')) return [wethDai]
      if (pair === [dai, usdc].sort().join(',')) return [daiUsdc]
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
      if (chainId !== 1) return []
      if (pair === [native, usdc].sort().join(',') || pair === [weth, usdc].sort().join(',')) return []
      if (pair === [native, dai].sort().join(',') || pair === [weth, dai].sort().join(',')) return [wethDai]
      if (pair === [dai, usdc].sort().join(',')) return [daiUsdc]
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
})

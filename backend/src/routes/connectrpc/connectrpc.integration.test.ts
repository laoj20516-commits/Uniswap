/**
 * ConnectRPC /v2 路由集成测试：锁死 `routes/connectrpc/index.ts` 与各 `connectrpcService` 入口的 HTTP 契约。
 * 使用 `jest.unstable_mockModule` + 动态 `import`，确保在 ESM 下先替换模块再加载 `index.ts`（避免误加载真实 `connectrpcService` → `searchTokensService` → `@uniswap/client-search` ESM）。
 *
 * 运行：
 *   yarn workspace backend test:connectrpc-integration
 *   或 yarn workspace backend test --testPathPattern=connectrpc.integration
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, beforeAll, beforeEach, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'

/** 与 listPositionsService.MissingOwnerAddressError 同形，避免静态 import 拉取 client-pools */
class MissingOwnerAddressError extends Error {
  override name = 'MissingOwnerAddressError'
  readonly code = 'INVALID_ARGUMENT'
  readonly statusCode = 400
  constructor(message = 'Owner address is required. Please connect your wallet.') {
    super(message)
  }
}

let registerConnectRpcEndpoints: (app: express.Application) => Promise<void>

let mockGetExploreStatsService: any
let mockGetProtocolStatsService: any
let mockGetTokenRankingsService: any
let mockGetPairService: any
let mockGetPoolService: any
let mockGetRewardsService: any
let mockGetPositionService: any
let mockListPositionsService: any
let mockListPoolsService: any
let mockSearchTokensService: any
let mockConversionProxyService: any

function exploreStatsPayloadForValidation() {
  return {
    stats: {
      poolStats: [],
      poolStatsV2: [],
      poolStatsV3: [],
      poolStatsV4: [],
      tokenStats: [
        {
          chain: 'ETHEREUM',
          address: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          symbol: 'TT',
          name: 'Test Token',
          decimals: 18,
          price: { value: 1, currency: 'USD' },
        },
      ],
      dailyProtocolTvl: { v2: [], v3: [{ timestamp: 1, value: 2 }], v4: [] },
      historicalProtocolVolume: {
        Month: { v2: [], v3: [], v4: [{ timestamp: 3, value: 4 }] },
      },
      topTokens: {
        hourly: [],
        daily: [
          {
            chain: 'ETHEREUM',
            address: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            symbol: 'TD',
            name: 'Top Daily',
            decimals: 18,
          },
        ],
        weekly: [],
        monthly: [],
        yearly: [],
      },
      transactionStats: [
        {
          hash: '0xabc',
          chain: 'ETHEREUM',
          timestamp: 1700000000,
          account: '0xuser',
          token0Quantity: '1',
          token1Quantity: '2',
          type: 'SWAP',
          protocolVersion: 'V3',
        },
      ],
    },
  }
}

async function createConnectRpcTestApp(): Promise<Express> {
  const app = express()
  app.use(express.json())
  await registerConnectRpcEndpoints(app)
  return app
}

describe('ConnectRPC v2 routes (integration, mocked connectrpcService)', () => {
  let app: Express

  beforeAll(async () => {
    await jest.unstable_mockModule('../../services/connectrpcService.js', () => ({
      getExploreStatsService: jest.fn(),
      getPairService: jest.fn(),
      getPoolService: jest.fn(),
      getPositionService: jest.fn(),
      getProtocolStatsService: jest.fn(),
      getRewardsService: jest.fn(),
      getTokenRankingsService: jest.fn(),
      listPoolsService: jest.fn(),
      listPositionsService: jest.fn(),
      searchTokensService: jest.fn(),
      conversionProxyService: jest.fn(),
    }))

    await jest.unstable_mockModule('./proxy.js', () => ({
      createConnectRpcProxyMiddleware: jest.fn(() => (_req: any, res: any, _next: any) => {
        res.status(404).json({ code: 'NOT_FOUND', message: 'connectrpc proxy not used in this test' })
      }),
    }))

    const svc = await import('../../services/connectrpcService.js')
    mockGetExploreStatsService = svc.getExploreStatsService
    mockGetProtocolStatsService = svc.getProtocolStatsService
    mockGetTokenRankingsService = svc.getTokenRankingsService
    mockGetPairService = svc.getPairService
    mockGetPoolService = svc.getPoolService
    mockGetRewardsService = svc.getRewardsService
    mockGetPositionService = svc.getPositionService
    mockListPositionsService = svc.listPositionsService
    mockListPoolsService = svc.listPoolsService
    mockSearchTokensService = svc.searchTokensService
    mockConversionProxyService = svc.conversionProxyService

    const index = await import('./index.js')
    registerConnectRpcEndpoints = index.registerConnectRpcEndpoints

    app = await createConnectRpcTestApp()
  })

  beforeEach(() => {
    mockGetExploreStatsService.mockReset()
    mockGetProtocolStatsService.mockReset()
    mockGetTokenRankingsService.mockReset()
    mockGetPairService.mockReset()
    mockGetPoolService.mockReset()
    mockGetRewardsService.mockReset()
    mockGetPositionService.mockReset()
    mockListPositionsService.mockReset()
    mockListPoolsService.mockReset()
    mockSearchTokensService.mockReset()
    mockConversionProxyService.mockReset()
  })

  it('ExploreStats: POST merges body, calls getExploreStatsService, returns JSON with stats + embedded explorer fields', async () => {
    mockGetExploreStatsService.mockResolvedValue(exploreStatsPayloadForValidation())

    const res = await request(app)
      .post('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats')
      .set('Content-Type', 'application/json')
      .send({ poolLimit: 12, chainId: '1' })
      .expect(200)
      .expect('Content-Type', /json/)

    expect(mockGetExploreStatsService).toHaveBeenCalledTimes(1)
    const [reqData, configOverride] = mockGetExploreStatsService.mock.calls[0]
    expect(reqData).toMatchObject({ chainId: '1', poolLimit: 12 })
    expect(configOverride).toMatchObject({ defaultPoolLimit: 12 })

    const stats = res.body.stats
    expect(stats).toBeDefined()
    expect(Array.isArray(stats.tokenStats)).toBe(true)
    expect(stats.tokenStats[0].chainName).toBeDefined()
    expect(Array.isArray(stats.topTokens?.daily)).toBe(true)
    expect(stats.topTokens.daily[0].chainName).toBeDefined()
    expect(Array.isArray(stats.transactionStats)).toBe(true)
    expect(stats.dailyProtocolTvl?.v3?.length).toBeGreaterThanOrEqual(1)
    expect(stats.historicalProtocolVolume?.Month?.v4?.length).toBeGreaterThanOrEqual(1)
  })

  it('ProtocolStats: calls getProtocolStatsService with config override from body', async () => {
    mockGetProtocolStatsService.mockResolvedValue({
      dailyProtocolTvl: { v2: [], v3: [], v4: [] },
      historicalProtocolVolume: { Month: { v2: [], v3: [], v4: [] } },
    })

    const res = await request(app)
      .post('/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats')
      .send({ chainId: '137', enableCache: false })
      .expect(200)

    expect(mockGetProtocolStatsService).toHaveBeenCalledTimes(1)
    expect(mockGetProtocolStatsService.mock.calls[0][0]).toMatchObject({ chainId: '137' })
    expect(mockGetProtocolStatsService.mock.calls[0][1]).toMatchObject({ enableCache: false })
    expect(res.body.chainId).toBe('137')
    expect(res.body.chainName).toBeDefined()
  })

  it('TokenRankings: normalizes token_rankings to tokenRankings and enriches chainName', async () => {
    mockGetTokenRankingsService.mockResolvedValue({
      toJson: () => ({
        token_rankings: {
          VOLUME: {
            tokens: [
              {
                chain: 'POLYGON',
                address: '0xcccccccccccccccccccccccccccccccccccccccc',
                symbol: 'RK',
                name: 'Rank',
                decimals: 18,
              },
            ],
          },
        },
      }),
    })

    const res = await request(app)
      .post('/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings')
      .send({ chainId: 'ALL_NETWORKS', limit: 5 })
      .expect(200)

    expect(mockGetTokenRankingsService).toHaveBeenCalledWith(
      expect.objectContaining({ chainId: 'ALL_NETWORKS', limit: 5 }),
      expect.any(Object)
    )
    expect(res.body.tokenRankings).toBeDefined()
    const first = res.body.tokenRankings.VOLUME.tokens[0]
    expect(first.chainName).toBeDefined()
  })

  it('GetPair / GetPool / GetRewards: enrich chainName on root and nested pool/pair', async () => {
    mockGetPairService.mockResolvedValue({
      toJson: () => ({
        chainId: 1,
        pair: { chainId: 1, token0: { chain: 'ETHEREUM' }, token1: { chain: 'ETHEREUM' } },
      }),
    })
    mockGetPoolService.mockResolvedValue({
      toJson: () => ({ chainId: 42161, pool: { chainId: 42161 } }),
    })
    mockGetRewardsService.mockResolvedValue({
      toJson: () => ({ chainId: 10 }),
    })

    const pairRes = await request(app)
      .post('/v2/pools.v1.PoolsService/GetPair')
      .send({ chainId: 1, pairAddress: '0x0000000000000000000000000000000000000001' })
      .expect(200)
    expect(pairRes.body.chainName).toBeDefined()
    expect(pairRes.body.pair.chainName).toBeDefined()

    const poolRes = await request(app)
      .post('/v2/pools.v1.PoolsService/GetPool')
      .send({ chainId: 42161, poolId: '0x0000000000000000000000000000000000000002', protocolVersion: 0 })
      .expect(200)
    expect(poolRes.body.chainName).toBeDefined()
    expect(poolRes.body.pool.chainName).toBeDefined()

    const rewRes = await request(app)
      .post('/v2/pools.v1.PoolsService/GetRewards')
      .send({ walletAddress: '0x0000000000000000000000000000000000000003', chainIds: [10] })
      .expect(200)
    expect(rewRes.body.chainName).toBeDefined()
  })

  it('GetPosition: enriches position.chainName', async () => {
    mockGetPositionService.mockResolvedValue({
      toJson: () => ({
        position: { chainId: 8453, id: '1' },
      }),
    })

    const res = await request(app)
      .post('/v2/pools.v1.PoolsService/GetPosition')
      .send({ chainId: 8453, tokenId: '1', protocolVersion: 'V3' })
      .expect(200)

    expect(res.body.position.chainName).toBeDefined()
  })

  it('ListPositions: success returns positions with chainName; MissingOwnerAddressError → 400', async () => {
    mockListPositionsService.mockResolvedValueOnce({
      toJson: () => ({ positions: [{ chainId: 1, id: 'p1' }] }),
    })

    const ok = await request(app)
      .post('/v2/pools.v1.PoolsService/ListPositions')
      .send({ address: '0xowner', chainIds: [1] })
      .expect(200)

    expect(ok.body.positions[0].chainName).toBeDefined()

    mockListPositionsService.mockRejectedValueOnce(new MissingOwnerAddressError('need owner'))
    const bad = await request(app).post('/v2/pools.v1.PoolsService/ListPositions').send({ chainIds: [1] }).expect(400)
    expect(bad.body.code).toBe('INVALID_ARGUMENT')
  })

  it('ListPools: returns pools with chainName', async () => {
    mockListPoolsService.mockResolvedValue({
      toJson: () => ({ pools: [{ chainId: 137, id: 'pool1' }] }),
    })
    const res = await request(app).post('/v2/pools.v1.PoolsService/ListPools').send({ chainId: 137 }).expect(200)
    expect(res.body.pools[0].chainName).toBeDefined()
  })

  it('SearchTokens: enriches token chainName from chainId', async () => {
    mockSearchTokensService.mockResolvedValue({
      toJson: () => ({ tokens: [{ chainId: 1, symbol: 'ETH' }] }),
    })
    const res = await request(app).post('/v2/search.v1.SearchService/SearchTokens').send({ query: 'eth' }).expect(200)
    expect(res.body.tokens[0].chainName).toBeDefined()
  })

  const validProxyRequestBody = {
    requestType: 'Wallet Connected - Web - CAPI',
    identifier: '0xnamehash',
    to: 'https://ads-api.x.com/12/measurement/conversions/ojxcz',
    method: 'POST',
    headers: [{ key: 'content-type', value: 'application/json' }],
    body: JSON.stringify({ conversions: [] }),
  }

  it('ConversionProxy: POST forwards ProxyRequest to conversionProxyService and returns JSON', async () => {
    mockConversionProxyService.mockResolvedValue({ status: 200, statusText: 'OK', body: '' })
    const res = await request(app)
      .post('/v2/conversionproxy.v1.ConversionProxyService/Proxy')
      .set('Content-Type', 'application/json')
      .send(validProxyRequestBody)
      .expect(200)
      .expect('Content-Type', /json/)

    expect(mockConversionProxyService).toHaveBeenCalledTimes(1)
    expect(mockConversionProxyService.mock.calls[0][0]).toMatchObject(validProxyRequestBody)
    expect(res.body).toMatchObject({ status: 200, statusText: 'OK' })
  })

  it('ConversionProxy: GET with connect=v1&encoding=json&message forwards same shape', async () => {
    mockConversionProxyService.mockResolvedValue({
      toJson: () => ({ status: 204, statusText: 'No Content' }),
    })
    const res = await request(app)
      .get('/v2/conversionproxy.v1.ConversionProxyService/Proxy')
      .query({
        connect: 'v1',
        encoding: 'json',
        message: JSON.stringify(validProxyRequestBody),
      })
      .expect(200)

    expect(mockConversionProxyService).toHaveBeenCalledTimes(1)
    expect(mockConversionProxyService.mock.calls[0][0]).toMatchObject(validProxyRequestBody)
    expect(res.body.status).toBe(204)
  })

  it('ConversionProxy: invalid ProxyRequest field type returns 400 and does not call service', async () => {
    const res = await request(app)
      .post('/v2/conversionproxy.v1.ConversionProxyService/Proxy')
      .send({ ...validProxyRequestBody, headers: 'not-an-array' })
      .expect(400)
    expect(res.body.code).toBe('INVALID_ARGUMENT')
    expect(mockConversionProxyService).not.toHaveBeenCalled()
  })

  it('ConversionProxy: conversionProxyService throws → 500 INTERNAL', async () => {
    mockConversionProxyService.mockRejectedValue(new Error('upstream failure'))
    const res = await request(app)
      .post('/v2/conversionproxy.v1.ConversionProxyService/Proxy')
      .send(validProxyRequestBody)
      .expect(500)
    expect(res.body.code).toBe('INTERNAL')
    expect(String(res.body.message)).toContain('upstream failure')
  })

  it('returns 400 INVALID_ARGUMENT when Connect message contains non-JSON (URI-safe)', async () => {
    const res = await request(app)
      .post('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats')
      .query({ message: encodeURIComponent('not-json') })
      .send({})
      .expect(400)
    expect(res.body.code).toBe('INVALID_ARGUMENT')
    expect(mockGetExploreStatsService).not.toHaveBeenCalled()
  })

  it('ExploreStats: GET with connect=v1&encoding=json&message matches fixture generator query shape', async () => {
    mockGetExploreStatsService.mockResolvedValue(exploreStatsPayloadForValidation())
    const message = { chainId: '1', poolLimit: 4, tokenLimit: 4 }

    const res = await request(app)
      .get('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats')
      .query({
        connect: 'v1',
        encoding: 'json',
        message: JSON.stringify(message),
      })
      .expect(200)
      .expect('Content-Type', /json/)

    expect(mockGetExploreStatsService).toHaveBeenCalledTimes(1)
    expect(mockGetExploreStatsService.mock.calls[0][0]).toMatchObject(message)
    expect(res.body.stats).toBeDefined()
  })

  it('GetPair: GET with connect=v1&encoding=json&message matches fixture generator query shape', async () => {
    mockGetPairService.mockResolvedValue({
      toJson: () => ({
        chainId: 1,
        pair: { chainId: 1, token0: { chain: 'ETHEREUM' }, token1: { chain: 'ETHEREUM' } },
      }),
    })
    const message = { chainId: 1, pairAddress: '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc' }

    const res = await request(app)
      .get('/v2/pools.v1.PoolsService/GetPair')
      .query({
        connect: 'v1',
        encoding: 'json',
        message: JSON.stringify(message),
      })
      .expect(200)

    expect(mockGetPairService).toHaveBeenCalledTimes(1)
    expect(mockGetPairService.mock.calls[0][0]).toMatchObject(message)
    expect(res.body.chainName).toBeDefined()
  })

  it('ListPositions: GET with pageToken (infinite query page 2 shape)', async () => {
    mockListPositionsService.mockResolvedValueOnce({
      toJson: () => ({ positions: [{ chainId: 1, id: 'p2' }], nextPageToken: 'page_0_40' }),
    })
    const message = {
      address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      chainIds: [1],
      pageSize: 20,
      pageToken: 'page_0_20',
    }
    const res = await request(app)
      .get('/v2/pools.v1.PoolsService/ListPositions')
      .query({
        connect: 'v1',
        encoding: 'json',
        message: JSON.stringify(message),
      })
      .expect(200)
    expect(mockListPositionsService).toHaveBeenCalledTimes(1)
    expect(mockListPositionsService.mock.calls[0][0]).toMatchObject(message)
    expect(res.body.positions[0].chainName).toBeDefined()
  })

  it('GetPool: GET with connect=v1&encoding=json&message matches fixture generator query shape', async () => {
    mockGetPoolService.mockResolvedValue({
      toJson: () => ({
        chainId: 1,
        pool: { chainId: 1, id: '0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8' },
      }),
    })
    const message = {
      chainId: 1,
      poolId: '0x8ad599c3A0ff1De082011EFDDc58f1908eb6e6D8',
      protocolVersion: 2,
    }

    const res = await request(app)
      .get('/v2/pools.v1.PoolsService/GetPool')
      .query({
        connect: 'v1',
        encoding: 'json',
        message: JSON.stringify(message),
      })
      .expect(200)

    expect(mockGetPoolService).toHaveBeenCalledTimes(1)
    expect(mockGetPoolService.mock.calls[0][0]).toMatchObject(message)
    expect(res.body.chainName).toBeDefined()
  })

  describe('EmbeddedWallet: upstream forward (fetch)', () => {
    let fetchSpy: jest.SpiedFunction<typeof fetch>

    beforeEach(() => {
      fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
        return new Response('{"walletAddress":"0x0000000000000000000000000000000000000001"}', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      })
    })

    afterEach(() => {
      fetchSpy.mockRestore()
    })

    it('POST CreateWallet forwards to upstream EmbeddedWallet path and returns JSON body', async () => {
      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/CreateWallet')
        .set('Content-Type', 'application/json')
        .set('Connect-Protocol-Version', '1')
        .send({ credential: 'test-cred' })
        .expect(200)
        .expect('Content-Type', /json/)

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const callUrl = String(fetchSpy.mock.calls[0][0])
      expect(callUrl).toContain('uniswap.embeddedwallet.v1.EmbeddedWalletService/CreateWallet')
      expect(callUrl).toMatch(/\/v2\/uniswap\.embeddedwallet\.v1\.EmbeddedWalletService\/CreateWallet$/)
      expect(res.body.walletAddress).toBe('0x0000000000000000000000000000000000000001')
    })

    it('unknown method returns 400 and does not call fetch', async () => {
      await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/NotAMethod')
        .send({})
        .expect(400)
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('fetch failure returns 502 UNAVAILABLE', async () => {
      fetchSpy.mockRejectedValueOnce(new Error('network down'))
      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/DisconnectWallet')
        .send({})
        .expect(502)
      expect(res.body.code).toBe('UNAVAILABLE')
    })
  })
})

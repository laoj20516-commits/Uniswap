// @ts-nocheck — jest.mocked service fns expect protobuf types; plain JSON/toJson stubs match runtime only
/**
 * ConnectRPC /v2 路由集成测试：锁死 `routes/connectrpc/index.ts` 与各 `connectrpcService` 入口的 HTTP 契约
 *（`connectrpcService` 为 **jest mock**，用于路由解析、configOverride、enrich、错误码等**接线**）。
 * **`./proxy.js` 不 mock**：与生产相同注册真实 `createConnectRpcProxyMiddleware`；`NODE_ENV=test` 时
 * `proxy.ts` 默认将未命中 `/v2` 指到黑洞端口（见 `resolveConnectRpcProductionGatewayUrl`），避免 Jest 误连生产网关。
 *
 * **真实数据 + 与前端契约一致**（不 mock `connectrpcService` / explore / protocol / pools 业务层）见：
 * `connectrpc.real.integration.test.ts` → `yarn workspace backend test:connectrpc-real-integration`
 *
 * 运行：
 *   yarn workspace backend test:connectrpc-integration（`exploreStatsService.test.ts` 服务层 + 本文件 mock 接线 + `connectrpc.real.integration.test.ts` 真栈，`--runInBand`、180s 超时）
 *   或仅本文件：`yarn workspace backend test --testPathPattern=connectrpc.integration.test`
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, afterAll, beforeAll, beforeEach, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'

jest.mock('../../services/connectrpcService.js', () => ({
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
  logConnectRpcFixtureStartupSummary: jest.fn(),
}))

import * as connectrpcSvc from '../../services/connectrpcService.js'
import { registerConnectRpcEndpoints } from './index.js'

const mockGetExploreStatsService = jest.mocked(connectrpcSvc.getExploreStatsService)
const mockGetProtocolStatsService = jest.mocked(connectrpcSvc.getProtocolStatsService)
const mockGetTokenRankingsService = jest.mocked(connectrpcSvc.getTokenRankingsService)
const mockGetPairService = jest.mocked(connectrpcSvc.getPairService)
const mockGetPoolService = jest.mocked(connectrpcSvc.getPoolService)
const mockGetRewardsService = jest.mocked(connectrpcSvc.getRewardsService)
const mockGetPositionService = jest.mocked(connectrpcSvc.getPositionService)
const mockListPositionsService = jest.mocked(connectrpcSvc.listPositionsService)
const mockListPoolsService = jest.mocked(connectrpcSvc.listPoolsService)
const mockSearchTokensService = jest.mocked(connectrpcSvc.searchTokensService)
const mockConversionProxyService = jest.mocked(connectrpcSvc.conversionProxyService)

/** 与 listPositionsService.MissingOwnerAddressError 同形，避免静态 import 拉取 client-pools */
class MissingOwnerAddressError extends Error {
  override name = 'MissingOwnerAddressError'
  readonly code = 'INVALID_ARGUMENT'
  readonly statusCode = 400
  constructor(message = 'Owner address is required. Please connect your wallet.') {
    super(message)
  }
}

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
  const savedFixtureEnv = {
    CONNECT_RPC_USE_GENERATED_FIXTURES: process.env.CONNECT_RPC_USE_GENERATED_FIXTURES,
    CONNECT_RPC_FIXTURE_DIR: process.env.CONNECT_RPC_FIXTURE_DIR,
  }

  beforeAll(async () => {
    // This suite asserts mocked connectrpcService wiring — disable wire fixtures so handlers reach services.
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = '0'
    delete process.env.CONNECT_RPC_FIXTURE_DIR
    app = await createConnectRpcTestApp()
  })

  afterAll(() => {
    if (savedFixtureEnv.CONNECT_RPC_USE_GENERATED_FIXTURES === undefined) {
      delete process.env.CONNECT_RPC_USE_GENERATED_FIXTURES
    } else {
      process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = savedFixtureEnv.CONNECT_RPC_USE_GENERATED_FIXTURES
    }
    if (savedFixtureEnv.CONNECT_RPC_FIXTURE_DIR === undefined) {
      delete process.env.CONNECT_RPC_FIXTURE_DIR
    } else {
      process.env.CONNECT_RPC_FIXTURE_DIR = savedFixtureEnv.CONNECT_RPC_FIXTURE_DIR
    }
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

  it('ExploreStats: POST merges body, calls getExploreStatsService, returns official-shaped stats', async () => {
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
    expect(stats.topTokens).toBeUndefined()
    expect(Array.isArray(stats.transactionStats)).toBe(true)
    expect(stats.dailyProtocolTvl?.v3?.length).toBeGreaterThanOrEqual(1)
    expect(stats.historicalProtocolVolume?.Month?.v4?.length).toBeGreaterThanOrEqual(1)
  })

  it('ProtocolStats: calls getProtocolStatsService with config override from body and keeps official shape', async () => {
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
    expect(res.body.chainId).toBeUndefined()
    expect(res.body.chainName).toBeUndefined()
  })

  it('TokenRankings: normalizes token_rankings to tokenRankings without chainName enrichment', async () => {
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
    expect(first.chainName).toBeUndefined()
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

  it('HookList: returns a hooks array for the create-position registry query', async () => {
    const res = await request(app)
      .get('/v2/uniswap.liquidity.v2.LiquidityService/HookList')
      .query({
        connect: 'v1',
        encoding: 'json',
        message: JSON.stringify({ limit: 1000 }),
      })
      .expect(200)
    expect(Array.isArray(res.body.hooks)).toBe(true)
  })

  it('unregistered ConnectRPC: returns 404 UNIMPLEMENTED when fail-closed (default)', async () => {
    const prev = process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL
    delete process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL
    try {
      const res = await request(app)
        .post('/v2/uniswap.example.v1.ExampleService/UnknownMethod')
        .send({})
        .expect(404)
      expect(res.body.code).toBe('UNIMPLEMENTED')
    } finally {
      if (prev === undefined) {
        delete process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL
      } else {
        process.env.CONNECT_RPC_PROXY_UNREGISTERED_TO_OFFICIAL = prev
      }
    }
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

  describe('EmbeddedWallet: local stub (EMBEDDED_WALLET_LOCAL_STUB=true)', () => {
    let fetchSpy: jest.SpiedFunction<typeof fetch>
    let prevEmbeddedWalletLocalStub: string | undefined

    beforeAll(() => {
      prevEmbeddedWalletLocalStub = process.env.EMBEDDED_WALLET_LOCAL_STUB
      process.env.EMBEDDED_WALLET_LOCAL_STUB = 'true'
    })

    afterAll(() => {
      if (prevEmbeddedWalletLocalStub === undefined) {
        delete process.env.EMBEDDED_WALLET_LOCAL_STUB
      } else {
        process.env.EMBEDDED_WALLET_LOCAL_STUB = prevEmbeddedWalletLocalStub
      }
    })

    beforeEach(() => {
      fetchSpy = jest.spyOn(globalThis, 'fetch')
    })

    afterEach(() => {
      fetchSpy.mockRestore()
    })

    it('POST Challenge returns challengeOptions with localhost rpId and does not call upstream fetch', async () => {
      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/Challenge')
        .set('Content-Type', 'application/json')
        .set('Connect-Protocol-Version', '1')
        .set('Origin', 'http://localhost:3000')
        .send({
          type: 1,
          action: 'CREATE_WALLET',
          options: { username: 'integration-smoke' },
        })
        .expect(200)
        .expect('Content-Type', /json/)

      expect(fetchSpy).not.toHaveBeenCalled()
      const body = res.body as { challengeOptions: string }
      const options = JSON.parse(body.challengeOptions) as { challenge?: string; rp?: { id?: string } }
      expect(typeof options.challenge).toBe('string')
      expect(options.challenge?.length).toBeGreaterThan(0)
      expect(options.rp?.id).toBe('localhost')
    })

    it('POST DisconnectWallet returns empty JSON and does not call upstream fetch', async () => {
      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/DisconnectWallet')
        .set('Content-Type', 'application/json')
        .set('Connect-Protocol-Version', '1')
        .set('Origin', 'http://localhost:3000')
        .send({})
        .expect(200)

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(res.body).toEqual({})
    })

    it('POST Challenge without Origin returns 400 INVALID_ARGUMENT', async () => {
      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/Challenge')
        .set('Content-Type', 'application/json')
        .send({ type: 1, action: 'CREATE_WALLET' })
        .expect(400)

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(res.body.code).toBe('INVALID_ARGUMENT')
      expect(String(res.body.message)).toContain('Origin')
    })

    it('POST ExportSeedPhrase without credential returns 400 and does not call upstream fetch', async () => {
      const { publicKey } = await import('node:crypto').then((crypto) =>
        crypto.generateKeyPairSync('rsa', { modulusLength: 2048, publicExponent: 0x10001 }),
      )
      const b64Spki = publicKey.export({ type: 'spki', format: 'der' }).toString('base64')

      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/ExportSeedPhrase')
        .set('Content-Type', 'application/json')
        .set('Connect-Protocol-Version', '1')
        .set('Origin', 'http://localhost:3000')
        .send({ b64EncryptionPublicKey: b64Spki })
        .expect(400)

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(res.body.code).toBe('INVALID_ARGUMENT')
      expect(String(res.body.message)).toContain('credential')
    })
  })

  describe('EmbeddedWallet: upstream forward (fetch)', () => {
    let fetchSpy: jest.SpiedFunction<typeof fetch>
    let prevEmbeddedWalletLocalStub: string | undefined

    beforeAll(() => {
      // `.env.defaults` 常设 `EMBEDDED_WALLET_LOCAL_STUB=true`，会走本地桩而不调用 `fetch`；本组用例专测上游转发。
      prevEmbeddedWalletLocalStub = process.env.EMBEDDED_WALLET_LOCAL_STUB
      process.env.EMBEDDED_WALLET_LOCAL_STUB = 'false'
    })

    afterAll(() => {
      if (prevEmbeddedWalletLocalStub === undefined) {
        delete process.env.EMBEDDED_WALLET_LOCAL_STUB
      } else {
        process.env.EMBEDDED_WALLET_LOCAL_STUB = prevEmbeddedWalletLocalStub
      }
    })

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

    it('returns 400 INVALID_ARGUMENT for CreateWallet when credential missing', async () => {
      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/CreateWallet')
        .set('Content-Type', 'application/json')
        .send({})
        .expect(400)
      expect(res.body.code).toBe('INVALID_ARGUMENT')
      expect(String(res.body.message)).toContain('CreateWallet')
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('returns 400 INVALID_ARGUMENT when EmbeddedWallet message query is invalid JSON', async () => {
      const res = await request(app)
        .get('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/DisconnectWallet')
        .query({
          connect: 'v1',
          encoding: 'json',
          message: '%7Bbad-json',
        })
        .expect(400)
      expect(res.body.code).toBe('INVALID_ARGUMENT')
      expect(String(res.body.message)).toContain('Invalid JSON in message parameter')
      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('returns 400 INVALID_ARGUMENT for DeleteAuthenticator when required fields missing', async () => {
      const res = await request(app)
        .post('/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/DeleteAuthenticator')
        .set('Content-Type', 'application/json')
        .send({ credential: 'abc' })
        .expect(400)
      expect(res.body.code).toBe('INVALID_ARGUMENT')
      expect(String(res.body.message)).toContain('DeleteAuthenticator')
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })
})

/**
 * ConnectRPC 真集成：`registerConnectRpcEndpoints` + **真实** `connectrpcService` + **真实**
 * `exploreStatsService` / `protocolStatsService` / `tokenRankingsService` / pools / search（仓库内本地数据与
 * 与 `packages/uniswap` Connect 消费约定对齐；见 `scripts/verify-connectrpc-frontend-parity.ts`）。
 *
 * **不 mock** `connectrpcService`、`exploreStatsService`、`protocolStatsService`、`tokenRankingsService`、
 * `getPairService` 等业务层；**亦不 mock `./proxy.js`**（与生产相同的 `createConnectRpcProxyMiddleware`）。
 * Jest 下 `NODE_ENV=test` 时 `proxy.ts` 默认将未命中 `/v2` 的上游指向黑洞 `CONNECT_RPC_TEST_PROXY_UPSTREAM`（缺省
 * `http://127.0.0.1:9`），避免误连生产；显式允许生产：`CONNECT_RPC_PROXY_ALLOW_PRODUCTION_IN_TEST=1`。
 *
 * 超时与 SLA 与前端一致：`utilities/src/time/time.ts` + `apps/web/src/playwright/fixtures/e2eTimeouts.ts`。
 * 全量 `yarn test` 在 `run-backend-tests.mjs` 中 **runInBand 独立 chunk**，避免并行 worker OOM。
 *
 * 可选跳过整文件：`SKIP_CONNECTRPC_REAL_INTEGRATION=1`
 *
 * 运行：`yarn workspace backend test:connectrpc-integration` 或 `test:connectrpc-real-integration`
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals'
import dotenv from 'dotenv'
import express, { type Express } from 'express'
import request from 'supertest'

import { getRepoRootDir } from '../../utils/runtimePaths.js'
import { clearExploreStatsCache } from '../../services/exploreStatsService.js'
import { warmupLocalTokensCacheOnStartup } from '../../graphql/services/localDataService.js'
import {
  CONNECT_RPC_EXPLORE_STATS_ALL_NETWORKS_SLA_MS,
  CONNECT_RPC_EXPLORE_STATS_LOCAL_SLA_MS,
  CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS,
  CONNECT_RPC_REAL_INTEGRATION_JEST_TIMEOUT_MS,
  CONNECT_RPC_REAL_INTEGRATION_PROXY_ERROR_CEILING_MS,
  CONNECT_RPC_REAL_INTEGRATION_SEARCH_CEILING_MS,
} from '../../test/helpers/connectRpcIntegrationTimeouts.js'
import { registerConnectRpcEndpoints } from './index.js'

jest.setTimeout(CONNECT_RPC_REAL_INTEGRATION_JEST_TIMEOUT_MS)

const skipFile =
  process.env.SKIP_CONNECTRPC_REAL_INTEGRATION === '1' ||
  process.env.SKIP_CONNECTRPC_REAL_INTEGRATION === 'true'

const describeReal = skipFile ? describe.skip : describe

function assertExploreStatsShape(stats: Record<string, unknown>, _label: string): void {
  expect(stats != null && typeof stats === 'object').toBe(true)
  for (const key of ['poolStats', 'poolStatsV2', 'poolStatsV3', 'poolStatsV4', 'tokenStats', 'transactionStats']) {
    expect(Array.isArray(stats[key])).toBe(true)
  }
  expect(stats.dailyProtocolTvl != null && typeof stats.dailyProtocolTvl === 'object').toBe(true)
  expect(stats.historicalProtocolVolume != null && typeof stats.historicalProtocolVolume === 'object').toBe(true)
  expect(stats.topTokens).toBeUndefined()
}

function assertChainNameEnriched(obj: Record<string, unknown>, _label: string, nestedKey?: string): void {
  const target = nestedKey ? (obj[nestedKey] as Record<string, unknown> | undefined) : obj
  if (!target) {
    return
  }
  if (typeof target.chainId === 'number') {
    expect(typeof target.chainName === 'string' && String(target.chainName).length > 0).toBe(true)
  }
}

async function createRealConnectRpcApp(): Promise<Express> {
  const app = express()
  app.use(express.json())
  await registerConnectRpcEndpoints(app)
  return app
}

async function expectConnectRpcWithinSla(
  req: request.Test,
  slaMs: number,
  httpCeilingMs: number,
): Promise<request.Response> {
  const startedAt = Date.now()
  const res = await req.timeout(httpCeilingMs)
  expect(Date.now() - startedAt).toBeLessThan(slaMs)
  return res
}

describeReal('ConnectRPC real integration (frontend contract + local SLA)', () => {
  let app: Express

  beforeAll(async () => {
    const root = getRepoRootDir()
    dotenv.config({ path: path.join(root, '.env.defaults'), override: false })
    process.env.EXPLORE_STATS_ALL_NETWORKS_SKIP_HEAVY = 'true'
    warmupLocalTokensCacheOnStartup()
    app = await createRealConnectRpcApp()
  }, CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS)

  beforeEach(async () => {
    await clearExploreStatsCache('ALL')
  })

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 2100))
  })

  it('POST ExploreStats chainId=1 — 200 且保持官方 stats 形状（无 topTokens/chainName 扩展）', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats')
        .set('Content-Type', 'application/json')
        .send({ chainId: '1', poolLimit: 4, tokenLimit: 4 }),
      CONNECT_RPC_EXPLORE_STATS_LOCAL_SLA_MS,
      CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS,
    )

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toMatch(/json/)
    const body = res.body as Record<string, unknown>
    assertExploreStatsShape(body.stats as Record<string, unknown>, 'ExploreStats')
    const tokenStats = (body.stats as Record<string, unknown>).tokenStats as unknown[]
    if (tokenStats.length > 0) {
      const t0 = tokenStats[0] as Record<string, unknown>
      expect(t0.chainName).toBeUndefined()
    }
  })

  it('POST ProtocolStats chainId=1 — 200、dailyProtocolTvl、historicalProtocolVolume（无 root chain 扩展）', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats')
        .set('Content-Type', 'application/json')
        .send({ chainId: '1' }),
      CONNECT_RPC_EXPLORE_STATS_LOCAL_SLA_MS,
      CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS,
    )

    expect(res.status).toBe(200)
    const body = res.body as Record<string, unknown>
    expect(body.dailyProtocolTvl).toBeDefined()
    expect(body.historicalProtocolVolume).toBeDefined()
    expect(body.chainId).toBeUndefined()
    expect(body.chainName).toBeUndefined()
  })

  it('POST TokenRankings chainId=1 — 200、tokenRankings 对象（路由层 snake→camel 后与前端一致）', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings')
        .set('Content-Type', 'application/json')
        .send({ chainId: '1', limit: 5 }),
      CONNECT_RPC_EXPLORE_STATS_LOCAL_SLA_MS,
      CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS,
    )

    expect(res.status).toBe(200)
    const body = res.body as Record<string, unknown>
    expect(body.tokenRankings != null && typeof body.tokenRankings === 'object').toBe(true)
  })

  it('POST SearchTokens — 200、tokens[]、有结果时 tokens[0] 含 chainName（数字 chainId）', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/search.v1.SearchService/SearchTokens')
        .set('Content-Type', 'application/json')
        .send({ query: 'eth' }),
      CONNECT_RPC_REAL_INTEGRATION_SEARCH_CEILING_MS,
      CONNECT_RPC_REAL_INTEGRATION_SEARCH_CEILING_MS,
    )

    expect(res.status).toBe(200)
    const body = res.body as Record<string, unknown>
    expect(Array.isArray(body.tokens)).toBe(true)
    const tokens = body.tokens as Record<string, unknown>[]
    if (tokens.length > 0) {
      assertChainNameEnriched(tokens[0], 'SearchTokens tokens[0]')
    }
  })

  it('POST PoolsService/GetPair — 200、pair、根与 pair 上 chainName 注入', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/pools.v1.PoolsService/GetPair')
        .set('Content-Type', 'application/json')
        .send({
          chainId: 1,
          pairAddress: '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc',
        }),
      CONNECT_RPC_REAL_INTEGRATION_SEARCH_CEILING_MS,
      CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS,
    )

    expect(res.status).toBe(200)
    const body = res.body as Record<string, unknown>
    expect(body.pair != null).toBe(true)
    assertChainNameEnriched(body, 'GetPair root')
    assertChainNameEnriched(body, 'GetPair pair', 'pair')
  })

  it('未注册 /v2 走真实 proxy 中间件且 Jest 默认上游为黑洞（不连生产）', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/nonexistent.v1.FakeService/FakeMethod')
        .set('Content-Type', 'application/json')
        .send({}),
      CONNECT_RPC_REAL_INTEGRATION_PROXY_ERROR_CEILING_MS,
      CONNECT_RPC_REAL_INTEGRATION_PROXY_ERROR_CEILING_MS,
    )
    expect([500, 502, 504]).toContain(res.status)
  })

  it('POST PoolsService/GetPool — 200、pool、chainName 注入', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/pools.v1.PoolsService/GetPool')
        .set('Content-Type', 'application/json')
        .send({
          chainId: 1,
          poolId: '0x8ad599c3A0ff1De082011EFDDc58f1908eb6e6D8',
          protocolVersion: 2,
        }),
      CONNECT_RPC_REAL_INTEGRATION_SEARCH_CEILING_MS,
      CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS,
    )

    expect(res.status).toBe(200)
    const body = res.body as Record<string, unknown>
    expect(body.pool != null).toBe(true)
    assertChainNameEnriched(body, 'GetPool root')
    assertChainNameEnriched(body, 'GetPool pool', 'pool')
  })

  it('POST ExploreStats chainId=ALL_NETWORKS — 200 且 stats 形状与单链一致（SKIP_HEAVY 下仍须完成）', async () => {
    const res = await expectConnectRpcWithinSla(
      request(app)
        .post('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats')
        .set('Content-Type', 'application/json')
        .send({ chainId: 'ALL_NETWORKS', poolLimit: 4, tokenLimit: 4 }),
      CONNECT_RPC_EXPLORE_STATS_ALL_NETWORKS_SLA_MS,
      CONNECT_RPC_REAL_INTEGRATION_HTTP_CEILING_MS,
    )

    expect(res.status).toBe(200)
    const body = res.body as Record<string, unknown>
    assertExploreStatsShape(body.stats as Record<string, unknown>, 'ExploreStats ALL_NETWORKS')
  })
})

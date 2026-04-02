/**
 * ConnectRPC 真实链路集成（Jest）：`registerConnectRpcEndpoints` + **未 mock** `connectrpcService`。
 * POST ExploreStats / ProtocolStats，断言 HTTP 200 与关键 JSON 字段（不校验数值）。
 *
 * 依赖：`node-modules-esm-transform-allowlist.cjs` 放行 node_modules 转译 + `babel-protobuf-cjs-transform.cjs`
 *（Babel loose CJS，兼容 `import { … } from '…_pb.js'`）。
 *
 * 可选跳过（CI / 离线）：SKIP_CONNECTRPC_REAL_INTEGRATION=1
 *
 * 运行：
 *   yarn workspace backend test:connectrpc-real-integration
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, it, expect, beforeAll, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'

const REAL_TIMEOUT_MS = 180_000

let registerConnectRpcEndpoints: (app: express.Application) => Promise<void>

async function createRealConnectRpcApp(): Promise<Express> {
  const app = express()
  app.use(express.json())
  await registerConnectRpcEndpoints(app)
  return app
}

const skipReal =
  process.env.SKIP_CONNECTRPC_REAL_INTEGRATION === '1' ||
  process.env.SKIP_CONNECTRPC_REAL_INTEGRATION === 'true'

const describeReal = skipReal ? describe.skip : describe

describeReal('ConnectRPC v2 (real connectrpcService: ExploreStats + ProtocolStats)', () => {
  let app: Express

  beforeAll(async () => {
    await jest.unstable_mockModule('./proxy.js', () => ({
      createConnectRpcProxyMiddleware: jest.fn(() => (_req: any, res: any, _next: any) => {
        res.status(404).json({ code: 'NOT_FOUND', message: 'connectrpc proxy not used in this test' })
      }),
    }))

    const index = await import('./index.js')
    registerConnectRpcEndpoints = index.registerConnectRpcEndpoints
    app = await createRealConnectRpcApp()
  }, REAL_TIMEOUT_MS)

  it(
    'ExploreStats: 200 and stats shape',
    async () => {
      const res = await request(app)
        .post('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats')
        .set('Content-Type', 'application/json')
        .send({ chainId: '1', poolLimit: 4, tokenLimit: 4 })
        .timeout(REAL_TIMEOUT_MS)

      expect(res.status).toBe(200)
      expect(res.headers['content-type']).toMatch(/json/)

      const stats = res.body?.stats
      expect(stats).toBeDefined()
      expect(Array.isArray(stats.poolStats)).toBe(true)
      expect(Array.isArray(stats.poolStatsV2)).toBe(true)
      expect(Array.isArray(stats.poolStatsV3)).toBe(true)
      expect(Array.isArray(stats.poolStatsV4)).toBe(true)
      expect(Array.isArray(stats.tokenStats)).toBe(true)
      expect(stats.dailyProtocolTvl).toBeDefined()
      expect(stats.historicalProtocolVolume).toBeDefined()
      expect(stats.topTokens && typeof stats.topTokens === 'object').toBe(true)
      const top = stats.topTokens as Record<string, unknown>
      for (const k of ['hourly', 'daily', 'weekly', 'monthly', 'yearly']) {
        expect(Array.isArray(top[k])).toBe(true)
      }
      expect(Array.isArray(stats.transactionStats)).toBe(true)
      if (stats.tokenStats.length > 0) {
        expect(typeof stats.tokenStats[0].chainName).toBe('string')
        expect(String(stats.tokenStats[0].chainName).length).toBeGreaterThan(0)
      }
    },
    REAL_TIMEOUT_MS
  )

  it(
    'ProtocolStats: 200 and protocol chart + chain meta',
    async () => {
      const res = await request(app)
        .post('/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats')
        .set('Content-Type', 'application/json')
        .send({ chainId: '1' })
        .timeout(REAL_TIMEOUT_MS)

      expect(res.status).toBe(200)
      const body = res.body
      expect(body.dailyProtocolTvl).toBeDefined()
      expect(body.historicalProtocolVolume).toBeDefined()
      expect(body.chainId).toBeDefined()
      expect(['string', 'number'].includes(typeof body.chainId)).toBe(true)
      expect(typeof body.chainName).toBe('string')
      expect(String(body.chainName).length).toBeGreaterThan(0)
    },
    REAL_TIMEOUT_MS
  )
})

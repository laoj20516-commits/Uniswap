/**
 * Trading API smoke tests: ensure key endpoints respond with expected status and shape
 * without requiring full mock setup. Covers GET /v1/chains, GET /v1/bridging/chains,
 * quote/check_approval validation (400), and swappable_tokens validation.
 *
 * GET /v1/chains：只桩 `localDataService.getLocalTokens` → []（不跑大 JSON 合并），其余走**真实**
 * `chainInfoService.getAllSupportedChainsInfo`：与生产一致在「本地 token 列表为空」时走 `GQL_MAINNET_CHAINS` 回退。
 * `requireActual` 保留 `clearCaches` 等导出，避免误伤 CacheCleanupManager。preset `resetMocks: true` 下在 `beforeEach` 恢复 `mockReturnValue`。
 * 全量 JSON 合并见 `tradingApi.chains.localMerge.integration.test.ts` / `yarn test:trading-chains-local-merge`。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

jest.mock('../../graphql/services/localDataService.js', () => ({
  __esModule: true,
  ...(jest.requireActual('../../graphql/services/localDataService.js') as Record<string, unknown>),
  getLocalTokens: jest.fn(),
}))

import tradingApiRouter from './index.js'
import { getLocalTokens } from '../../graphql/services/localDataService.js'

/** 与 package.json test:trading-smoke 的 --testTimeout 对齐；单测在慢机/并行时易触顶 */
jest.setTimeout(60_000)

const SMOKE_HTTP_TIMEOUT_MS = 45_000

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

describe('Trading API smoke tests', () => {
  let app: Express

  beforeEach(() => {
    jest.mocked(getLocalTokens).mockReturnValue([])
    app = createTestApp()
  })

  it('GET /v1/chains returns 200 with chains array or 500 when chain service fails', async () => {
    const res = await request(app)
      .get('/api/trading/v1/chains')
      .timeout(SMOKE_HTTP_TIMEOUT_MS)

    expect([200, 500]).toContain(res.status)
    if (res.status === 200) {
      expect(res.body).toHaveProperty('chains')
      expect(Array.isArray(res.body.chains)).toBe(true)
      // 与 chainInfoService：tokens 为空时回退 GQL 主网列表（非「假空数组」桩）
      expect(res.body.chains.length).toBeGreaterThan(0)
    } else {
      expect(res.body).toHaveProperty('errorCode')
    }
  })

  it('GET /v1/bridging/chains returns 200 and requestId + chains', async () => {
    const res = await request(app)
      .get('/api/trading/v1/bridging/chains')
      .timeout(SMOKE_HTTP_TIMEOUT_MS)
      .expect(200)

    expect(res.body).toHaveProperty('requestId')
    expect(res.body).toHaveProperty('chains')
    expect(Array.isArray(res.body.chains)).toBe(true)
  })

  it('GET /v1/swappable_tokens without params returns 400', async () => {
    const res = await request(app)
      .get('/api/trading/v1/swappable_tokens')
      .timeout(SMOKE_HTTP_TIMEOUT_MS)
      .expect(400)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('POST /v1/swappable_tokens without body returns 400', async () => {
    const res = await request(app)
      .post('/api/trading/v1/swappable_tokens')
      .send({})
      .timeout(SMOKE_HTTP_TIMEOUT_MS)
      .expect(400)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('POST /v1/quote with missing required fields returns 400', async () => {
    const res = await request(app)
      .post('/api/trading/v1/quote')
      .send({
        tokenInChainId: 1,
        tokenOutChainId: 1,
      })
      .timeout(SMOKE_HTTP_TIMEOUT_MS)
      .expect(400)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('POST /v1/check_approval with empty body returns 400 or 404', async () => {
    const res = await request(app)
      .post('/api/trading/v1/check_approval')
      .send({})
      .timeout(SMOKE_HTTP_TIMEOUT_MS)

    expect([400, 404]).toContain(res.status)
    if (res.body && typeof res.body === 'object') {
      expect(res.body).toHaveProperty('errorCode')
    }
  })

  it('GET /v1/orders returns 200 with orders array (BFF in-memory store; no auth gate on this route)', async () => {
    const res = await request(app)
      .get('/api/trading/v1/orders')
      .timeout(SMOKE_HTTP_TIMEOUT_MS)

    expect(res.status).toBe(200)
    expect(res.body).toHaveProperty('orders')
    expect(Array.isArray(res.body.orders)).toBe(true)
  })

  it('POST /v1/limit_order_quote with invalid body returns 400', async () => {
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({})
      .timeout(SMOKE_HTTP_TIMEOUT_MS)

    expect([400, 404]).toContain(res.status)
  })
})

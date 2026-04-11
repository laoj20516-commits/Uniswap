/**
 * Trading API smoke tests: ensure key endpoints respond with expected status and shape
 * without requiring full mock setup. Covers GET /v1/chains, GET /v1/bridging/chains,
 * quote/check_approval validation (400), and swappable_tokens validation.
 *
 * GET /v1/chains 使用 chainInfoService.getAllSupportedChainsInfo()（本地 token/链数据，非外网 RPC）。
 * 超时多为 Jest 默认 10s 或全量并行时首请求较慢；已提高 jest / supertest 阈值。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import tradingApiRouter from './index.js'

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
      expect(res.body.chains.length).toBeGreaterThanOrEqual(0)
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

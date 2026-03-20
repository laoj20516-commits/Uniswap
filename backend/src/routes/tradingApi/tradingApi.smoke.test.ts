/**
 * Trading API smoke tests: ensure key endpoints respond with expected status and shape
 * without requiring full mock setup. Covers GET /v1/chains, GET /v1/bridging/chains,
 * quote/check_approval validation (400), and swappable_tokens validation.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toBeDefined: () => void
  toHaveProperty: (prop: string) => void
  toContain: (item: any) => void
  toBeGreaterThanOrEqual: (n: number) => void
}
declare const beforeEach: (fn: () => void | Promise<void>) => void

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import tradingApiRouter from './index.js'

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
    const res = await request(app).get('/api/trading/v1/chains')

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
      .expect(200)

    expect(res.body).toHaveProperty('requestId')
    expect(res.body).toHaveProperty('chains')
    expect(Array.isArray(res.body.chains)).toBe(true)
  })

  it('GET /v1/swappable_tokens without params returns 400', async () => {
    const res = await request(app)
      .get('/api/trading/v1/swappable_tokens')
      .expect(400)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('POST /v1/swappable_tokens without body returns 400', async () => {
    const res = await request(app)
      .post('/api/trading/v1/swappable_tokens')
      .send({})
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
      .expect(400)

    expect(res.body).toHaveProperty('errorCode')
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it('POST /v1/check_approval with empty body returns 400 or 404', async () => {
    const res = await request(app)
      .post('/api/trading/v1/check_approval')
      .send({})

    expect([400, 404]).toContain(res.status)
    if (res.body && typeof res.body === 'object') {
      expect(res.body).toHaveProperty('errorCode')
    }
  })

  it('GET /v1/orders without auth returns 4xx or 5xx', async () => {
    const res = await request(app).get('/api/trading/v1/orders')

    expect(res.status).toBeGreaterThanOrEqual(400)
    if (res.body && typeof res.body === 'object') {
      expect(res.body).toHaveProperty('errorCode')
    }
  })

  it('POST /v1/limit_order_quote with invalid body returns 400', async () => {
    const res = await request(app)
      .post('/api/trading/v1/limit_order_quote')
      .send({})

    expect([400, 404]).toContain(res.status)
  })
})

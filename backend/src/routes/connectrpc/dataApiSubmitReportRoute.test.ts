/**
 * DataApi SubmitReport：与前端 DataApiClient 同形的 POST JSON。
 * 运行：yarn workspace backend test --testPathPattern=dataApiSubmitReportRoute
 */
import { describe, it, expect, beforeAll } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'
import { registerDataApiSubmitReportRoute } from './dataApiSubmitReportRoute.js'

describe('registerDataApiSubmitReportRoute', () => {
  let app: Express

  beforeAll(() => {
    app = express()
    app.use(express.json())
    registerDataApiSubmitReportRoute(app)
  })

  it('should return success for valid body (matches DataApiClient.submitTokenReport)', async () => {
    const res = await request(app)
      .post('/v2/data.v1.DataApiService/SubmitReport')
      .set('Content-Type', 'application/json')
      .send({
        chainId: 1,
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        event: 'TOKEN_REPORT_EVENT_TYPE_FALSE_NEGATIVE',
        details: 'User reported as a spam NFT',
      })
      .expect(200)
      .expect('Content-Type', /json/)

    expect(res.body).toEqual({ success: true })
  })

  it('should 400 when address is invalid', async () => {
    const res = await request(app)
      .post('/v2/data.v1.DataApiService/SubmitReport')
      .send({
        chainId: 1,
        address: 'not-an-address',
        event: 'TOKEN_REPORT_EVENT_TYPE_FALSE_NEGATIVE',
        details: 'x',
      })
      .expect(400)
    expect(res.body.code).toBe('INVALID_ARGUMENT')
  })

  it('should 400 when chainId is not a finite number', async () => {
    const res = await request(app)
      .post('/v2/data.v1.DataApiService/SubmitReport')
      .send({
        chainId: '1',
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      })
      .expect(400)
    expect(res.body.code).toBe('INVALID_ARGUMENT')
  })
})

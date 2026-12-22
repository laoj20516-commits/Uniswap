/**
 * Gas Service POST /v1/gas-fee — mount parity with TRM (/ and /api).
 */
import { beforeEach, describe, expect, it } from '@jest/globals'
import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import gasFeeRouter from './gasFee.js'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/', gasFeeRouter)
  app.use('/api', gasFeeRouter)
  return app
}

describe('gasFee POST /v1/gas-fee', () => {
  let app: Express

  jest.setTimeout(30_000)

  beforeEach(() => {
    app = createTestApp()
  })

  it.each([
    ['/v1/gas-fee', 'root mount'],
    ['/api/v1/gas-fee', '/api mount'],
  ])('returns 400 when chainId is missing (%s)', async (path) => {
    const res = await request(app).post(path).send({ to: '0x1' })
    expect(res.status).toBe(400)
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it.each([
    ['/v1/gas-fee', 'root mount'],
    ['/api/v1/gas-fee', '/api mount'],
  ])('returns 200 or 503 for minimal valid body (%s)', async (path) => {
    const res = await request(app)
      .post(path)
      .send({
        chainId: 1,
        to: '0x0000000000000000000000000000000000000001',
        from: '0xAAAA44272dc658575Ba38f43C438447dDED45358',
        value: '0',
        data: '0x',
        gasStrategies: [
          {
            limitInflationFactor: 1.15,
            displayLimitInflationFactor: 1,
            priceInflationFactor: 1.5,
            percentileThresholdFor1559Fee: 75,
          },
        ],
      })

    expect([200, 503]).toContain(res.status)
    if (res.status === 200) {
      expect(Array.isArray(res.body.gasEstimates)).toBe(true)
      expect(res.body.gasEstimates.length).toBeGreaterThan(0)
      const first = res.body.gasEstimates[0]
      expect(first).toHaveProperty('gasFee')
      expect(first).toHaveProperty('gasLimit')
      expect(first).toHaveProperty('strategy')
      expect(['legacy', 'eip1559']).toContain(first.type)
    }
  })
})

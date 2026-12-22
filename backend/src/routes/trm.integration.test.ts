/**
 * TRM POST /v1/screen — 与生产挂载一致：`/` 与 `/api` 各挂一份 router（见 index.ts）
 */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

jest.setTimeout(120000)
import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import trmRouter from './trm.js'
import { safeValidateScreenResponse } from '../utils/validateTradingApiResponse.js'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/', trmRouter)
  app.use('/api', trmRouter)
  return app
}

function expectResponseSchemaWhen200(res: request.Response) {
  if (res.status !== 200) {return}
  const result = safeValidateScreenResponse(res.body)
  expect(result.success).toBe(true)
}

describe('trm POST /v1/screen', () => {
  let app: Express

  beforeEach(() => {
    app = createTestApp()
  })

  it.each([
    ['/v1/screen', 'root mount'],
    ['/api/v1/screen', '/api mount'],
  ])('returns 400 when body is empty (%s)', async (path) => {
    const res = await request(app).post(path).send({})
    expect(res.status).toBe(400)
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it.each([
    ['/v1/screen', 'root mount'],
    ['/api/v1/screen', '/api mount'],
  ])('returns 400 when address missing (%s)', async (path) => {
    const res = await request(app).post(path).send({ other: 'x' })
    expect(res.status).toBe(400)
    expect(res.body.errorCode).toBe('RequestValidationError')
  })

  it.each([
    ['/v1/screen', 'root mount'],
    ['/api/v1/screen', '/api mount'],
  ])('returns 200 or 500 for valid address (%s)', async (path) => {
    const res = await request(app)
      .post(path)
      .send({ address: '0x0000000000000000000000000000000000000001' })
    expect([200, 500]).toContain(res.status)
    if (res.status === 200) {
      expectResponseSchemaWhen200(res)
    }
  })
})

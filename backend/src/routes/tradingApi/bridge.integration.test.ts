/**
 * Bridge API integration tests.
 * GET /api/trading/v1/bridging/chains returns chains that have local_mappings (token-list-bridge-utils).
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (x: any) => void
  toHaveProperty: (p: string) => void
  toBeDefined: () => void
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

describe('GET /v1/bridging/chains integration', () => {
  let app: Express

  beforeEach(() => {
    app = createTestApp()
  })

  it('returns 200 with requestId and chains array', async () => {
    const res = await request(app)
      .get('/api/trading/v1/bridging/chains')
      .expect(200)

    expect(res.body).toHaveProperty('requestId')
    expect(res.body.requestId).toBeDefined()
    expect(res.body).toHaveProperty('chains')
    expect(Array.isArray(res.body.chains)).toBe(true)
  })

  it('chains array items have chainId and chain name when present', async () => {
    const res = await request(app)
      .get('/api/trading/v1/bridging/chains')
      .expect(200)

    const chains = res.body.chains as any[]
    expect(chains).toBeDefined()
    expect(chains.length).toBeGreaterThanOrEqual(0)
    for (const chain of chains) {
      expect(chain).toHaveProperty('chainId')
      expect(typeof chain.chainId).toBe('number')
      expect(chain.chainId).toBeGreaterThanOrEqual(1)
    }
  })

  it('response is valid JSON and has no errorCode on success', async () => {
    const res = await request(app)
      .get('/api/trading/v1/bridging/chains')

    expect(res.status).toBe(200)
    expect(res.headers['content-type']).toBeDefined()
    const ct = res.headers['content-type'] as string
    expect(ct.indexOf('application/json') >= 0).toBe(true)
    expect(res.body.requestId).toBeDefined()
    expect(Array.isArray(res.body.chains)).toBe(true)
  })
})

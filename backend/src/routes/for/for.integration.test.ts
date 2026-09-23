/**
 * FOR `/api/for` integration tests: real Express router + supertest.
 * `postToForGateway` is mocked so tests do not call Cloudflare Gateway.
 *
 * Run: `yarn workspace backend test --runTestsByPath src/routes/for/for.integration.test.ts`
 */
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'

import { getForTransferServiceProvidersLocalStubWidgetUrl } from './constants/forLocalStubUrls.js'
import forRouter from './index.js'
import * as forGatewayClient from './services/forGatewayClient.js'

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/for', forRouter)
  return app
}

describe('FOR API integration', () => {
  let app: Express
  const envSnapshot: Record<string, string | undefined> = {}

  beforeEach(() => {
    app = createTestApp()
    envSnapshot.FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB =
      process.env.FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB
    envSnapshot.FOR_TRANSACTION_LOCAL_STUB = process.env.FOR_TRANSACTION_LOCAL_STUB
    envSnapshot.FOR_GATEWAY_AUTO_FALLBACK = process.env.FOR_GATEWAY_AUTO_FALLBACK
    envSnapshot.FOR_QUOTE_LOCAL_STUB = process.env.FOR_QUOTE_LOCAL_STUB
    jest.spyOn(forGatewayClient, 'postToForGateway').mockResolvedValue({
      status: 409,
      data: { errorCode: 'ACCESS_DENIED' },
    })
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(envSnapshot)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
    jest.restoreAllMocks()
  })

  it('POST /GetCountry — local metadata returns country payload', async () => {
    const res = await request(app).post('/api/for/GetCountry').send({}).expect(200)
    expect(res.body).toHaveProperty('countryCode')
    expect(res.body).toHaveProperty('displayName')
  })

  it('POST /SupportedCountries — returns supportedCountries array', async () => {
    const res = await request(app).post('/api/for/SupportedCountries').send({}).expect(200)
    expect(Array.isArray(res.body.supportedCountries)).toBe(true)
    expect(res.body.supportedCountries.length).toBeGreaterThan(0)
  })

  it('POST /TransferServiceProviders with local stub — returns meld stub and localhost widgetUrl', async () => {
    process.env.FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB = 'true'
    const res = await request(app).post('/api/for/TransferServiceProviders').send({}).expect(200)
    expect(res.body.serviceProviders).toHaveLength(1)
    expect(res.body.serviceProviders[0].name).toBe('Meld (local stub)')
    const widgetUrl = res.body.serviceProviders[0].widgetUrl as string
    expect(widgetUrl).toBe(getForTransferServiceProvidersLocalStubWidgetUrl())
    expect(widgetUrl).not.toContain('example.com')
    expect(widgetUrl).toMatch(/^http:\/\/127\.0\.0\.1:3000\//)
  })

  it('POST /TransferServiceProviders with gateway 409 — auto fallback returns local stub', async () => {
    process.env.FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB = 'false'
    process.env.FOR_GATEWAY_AUTO_FALLBACK = 'true'
    const res = await request(app).post('/api/for/TransferServiceProviders').send({}).expect(200)
    expect(res.body.serviceProviders[0].name).toBe('Meld (local stub)')
    expect(forGatewayClient.postToForGateway).toHaveBeenCalledWith(
      'TransferServiceProviders',
      {},
      expect.anything()
    )
  })

  it('POST /Transaction without sessionId — 400 validation error', async () => {
    process.env.FOR_TRANSACTION_LOCAL_STUB = 'false'
    const res = await request(app).post('/api/for/Transaction').send({}).expect(400)
    expect(res.body).toBeDefined()
  })

  it('POST /Transaction with local stub — 200 empty transaction body', async () => {
    process.env.FOR_TRANSACTION_LOCAL_STUB = 'true'
    const res = await request(app)
      .post('/api/for/Transaction')
      .send({ sessionId: 'test-session-1' })
      .expect(200)
    expect(res.body).toEqual({})
  })

  it('POST /Transaction with gateway 404 — 200 empty body (polling contract)', async () => {
    process.env.FOR_TRANSACTION_LOCAL_STUB = 'false'
    process.env.FOR_GATEWAY_AUTO_FALLBACK = 'false'
    jest.mocked(forGatewayClient.postToForGateway).mockResolvedValueOnce({
      status: 404,
      data: { errorCode: 'NOT_FOUND' },
    })
    const res = await request(app)
      .post('/api/for/Transaction')
      .send({ sessionId: 'pending-session', forceFetch: true })
      .expect(200)
    expect(res.body).toEqual({})
  })

  it('POST /Quote with gateway 409 and auto fallback — 200 with local stub quotes', async () => {
    process.env.FOR_QUOTE_LOCAL_STUB = 'false'
    process.env.FOR_GATEWAY_AUTO_FALLBACK = 'true'
    const res = await request(app)
      .post('/api/for/Quote')
      .send({
        sourceAmount: 100,
        sourceCurrencyCode: 'USD',
        destinationCurrencyCode: 'ETH',
        countryCode: 'US',
      })
      .expect(200)
    expect(res.body.error).toBeNull()
    expect(res.body.message).toBeNull()
    expect(Array.isArray(res.body.quotes)).toBe(true)
    expect(res.body.quotes.length).toBeGreaterThan(0)
    expect(forGatewayClient.postToForGateway).toHaveBeenCalled()
  })
})

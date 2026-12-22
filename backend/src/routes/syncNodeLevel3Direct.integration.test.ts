import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import type { SyncNodeLevel3DirectConfig } from '../services/syncNode/syncNodeLevel3DirectConfig.js'
import { createSyncNodeLevel3Router } from './syncNodeLevel3.js'

const SEPOLIA = 11155111
const INTERNAL_KEY = 'internal-key-0123456789abcdef'
const CSRF = 'csrf-test-token'
const PLAN_ID = '4b0a3c47-7a8f-4c55-9c4d-6f2f1f6b1a10'
const PLAN_HASH = `0x${'ab'.repeat(32)}`
const SIGNATURE = `0x${'1b'.repeat(65)}`
const controller = privateKeyToAccount(generatePrivateKey()).address
const BASE = '/api/syncnode/level3/direct'

const PROXY: SyncNodeDelegateProxyConfig = {
  apiUrl: 'http://syncnode.test',
  internalApiKey: INTERNAL_KEY,
  chainId: SEPOLIA,
  token: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
  requiredAmount: 1_000_000n,
  bootstrapTimeoutMs: 1_000,
  limits: { windowMs: 60_000, perIp: 100, perOwner: 3, global: 100 },
}
const ENABLED: SyncNodeLevel3DirectConfig = {
  enabled: true,
  limits: { windowMs: 60_000, perIp: 100, perController: 5, global: 100 },
}

function createTestApp(proxy: SyncNodeDelegateProxyConfig | null, direct: SyncNodeLevel3DirectConfig): Express {
  const app = express()
  app.set('trust proxy', true)
  app.use(express.json())
  app.use('/api/syncnode/level3', createSyncNodeLevel3Router(proxy, direct))
  return app
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function withCsrf(req: request.Test): request.Test {
  return req.set('Cookie', `csrf-token=${CSRF}`).set('x-csrf-token', CSRF)
}

function forwarded(spy: jest.SpiedFunction<typeof fetch>, index = 0) {
  const call = spy.mock.calls[index]
  expect(call).toBeDefined()
  const [input, init] = call ?? []
  const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined
  return { url: String(input), method: init?.method, headers: new Headers(init?.headers), body }
}

const bound = { controller, chainId: SEPOLIA, planId: PLAN_ID, planHash: PLAN_HASH }

describe('/api/syncnode/level3/direct', () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchSpy.mockRestore()
  })

  it('should answer 404 on every route and call nothing when the switch is off or SyncNode is not configured', async () => {
    for (const app of [createTestApp(PROXY, { enabled: false }), createTestApp(null, ENABLED)]) {
      await request(app).get(`${BASE}/config`).expect(200, { enabled: false })
      for (const path of ['plan', 'prepare', 'submit', 'status']) {
        const res = await withCsrf(request(app).post(`${BASE}/${path}`)).send({ ...bound, signature: SIGNATURE })
        expect(res.status).toBe(404)
        expect(res.body).toEqual({ error: 'LEVEL3_DIRECT_DISABLED' })
      }
    }
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should keep the EIP-7702 Level 3 routes unsupported while the direct branch is enabled', async () => {
    const app = createTestApp(PROXY, ENABLED)
    const config = await request(app).get('/api/syncnode/level3/config').expect(200)
    expect(config.body.level3WalletSupport).toBe('unsupported')
    await withCsrf(request(app).post('/api/syncnode/level3/plan')).send({ owner: controller, chainId: SEPOLIA }).expect(422)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should forward /plan with the internal key added server-side and never return the key', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(200, { state: 'ISSUED', plan: { planId: PLAN_ID } }))
    const res = await withCsrf(request(createTestApp(PROXY, ENABLED)).post(`${BASE}/plan`))
      .send({ controller: controller.toLowerCase(), chainId: SEPOLIA })
      .expect(200)
    expect(res.body).toEqual({ state: 'ISSUED', plan: { planId: PLAN_ID } })
    const call = forwarded(fetchSpy)
    expect(call.url).toBe('http://syncnode.test/api/level3/direct/plan')
    expect(call.method).toBe('POST')
    expect(call.headers.get('x-internal-api-key')).toBe(INTERNAL_KEY)
    expect(call.body).toEqual({ controller, chainId: SEPOLIA })
    expect(JSON.stringify(res.body)).not.toContain(INTERNAL_KEY)
    expect(JSON.stringify(res.headers)).not.toContain(INTERNAL_KEY)
  })

  it('should refuse a missing CSRF token, extra fields such as a client policy, and the wrong chain without calling SyncNode', async () => {
    const app = createTestApp(PROXY, ENABLED)
    await request(app).post(`${BASE}/plan`).send({ controller, chainId: SEPOLIA }).expect(403)
    await withCsrf(request(app).post(`${BASE}/plan`))
      .send({ controller, chainId: SEPOLIA, policy: { lifetimeBudget: '1' } })
      .expect(400)
    await withCsrf(request(app).post(`${BASE}/prepare`)).send({ ...bound, spender: controller }).expect(400)
    await withCsrf(request(app).post(`${BASE}/submit`)).send({ ...bound, signature: '0x1234' }).expect(400)
    const wrong = await withCsrf(request(app).post(`${BASE}/plan`)).send({ controller, chainId: 1 }).expect(400)
    expect(wrong.body.code).toBe('WRONG_CHAIN')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should pass SyncNode refusals through and turn its failures into 502', async () => {
    const app = createTestApp(PROXY, ENABLED)
    fetchSpy.mockResolvedValueOnce(jsonResponse(409, { error: 'LEVEL3_DIRECT4337_REFUSED', requestId: 'r-1' }))
    const refused = await withCsrf(request(app).post(`${BASE}/prepare`)).send(bound).expect(409)
    expect(refused.body).toEqual({ error: 'LEVEL3_DIRECT4337_REFUSED', requestId: 'r-1' })
    fetchSpy.mockResolvedValueOnce(jsonResponse(503, { error: 'LEVEL3_DIRECT4337_REFUSED', requestId: 'r-2' }))
    await withCsrf(request(app).post(`${BASE}/status`)).send(bound).expect(502)
  })

  it('should report a submit timeout as UNKNOWN (202), never as a failure to retry', async () => {
    fetchSpy.mockRejectedValue(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))
    const res = await withCsrf(request(createTestApp(PROXY, ENABLED)).post(`${BASE}/submit`))
      .send({ ...bound, signature: SIGNATURE })
      .expect(202)
    expect(res.body.status).toBe('UNKNOWN')
    const call = forwarded(fetchSpy)
    expect(call.url).toBe('http://syncnode.test/api/level3/direct/submit')
    expect(call.body).toEqual({ ...bound, controller, signature: SIGNATURE })
  })

  it('should forward a concurrent submit of the same plan only once', async () => {
    let release: (value: Response) => void = () => undefined
    fetchSpy.mockReturnValue(new Promise<Response>((resolve) => (release = resolve)))
    const app = createTestApp(PROXY, ENABLED)
    const first = withCsrf(request(app).post(`${BASE}/submit`)).send({ ...bound, signature: SIGNATURE })
    const firstDone = first.then((res) => res)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const second = await withCsrf(request(app).post(`${BASE}/submit`)).send({ ...bound, signature: SIGNATURE }).expect(202)
    expect(second.body).toEqual({ state: 'SUBMITTING' })
    release(jsonResponse(200, { state: 'SUBMITTING' }))
    expect((await firstDone).status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('should rate-limit sponsored steps per controller and IP', async () => {
    fetchSpy.mockImplementation(async () => jsonResponse(200, { state: 'SPONSORED' }))
    const app = createTestApp(PROXY, { enabled: true, limits: { windowMs: 60_000, perIp: 100, perController: 2, global: 100 } })
    await withCsrf(request(app).post(`${BASE}/prepare`)).send(bound).expect(200)
    await withCsrf(request(app).post(`${BASE}/prepare`)).send(bound).expect(200)
    await withCsrf(request(app).post(`${BASE}/prepare`)).send(bound).expect(429)
    expect(fetchSpy).toHaveBeenCalledTimes(2)
  })
})

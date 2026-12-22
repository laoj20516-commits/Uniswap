import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import { createSyncNodeDelegateRouter } from './syncNodeDelegate.js'

const SEPOLIA = 11155111
const TOKEN = '0x801a52e09193e533770075fe4e1F15065EA39016'
const DELEGATE = '0x1F1D0000000000000000000000000000000B5F44'
const INTERNAL_KEY = 'internal-key-0123456789abcdef'
const CSRF = 'csrf-test-token'

const owner = privateKeyToAccount(generatePrivateKey())
const stranger = privateKeyToAccount(generatePrivateKey())

const policy = {
  permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
  spender: '0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3',
  token: TOKEN,
  relayer: '0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6',
  amount: '1000000',
  permit2Ttl: 2_592_000,
  bootstrapDeadline: 1_800_000_000,
}

function makeConfig(overrides: Partial<SyncNodeDelegateProxyConfig> = {}): SyncNodeDelegateProxyConfig {
  return {
    apiUrl: 'http://syncnode.test',
    internalApiKey: INTERNAL_KEY,
    chainId: SEPOLIA,
    token: TOKEN,
    requiredAmount: 1_000_000n,
    bootstrapTimeoutMs: 1_000,
    limits: { windowMs: 60_000, perIp: 100, perOwner: 3, global: 100 },
    ...overrides,
  }
}

function createTestApp(config: SyncNodeDelegateProxyConfig | null): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/syncnode/delegate', createSyncNodeDelegateRouter(config))
  return app
}

async function signAuthorization(
  signer = owner,
  overrides: { chainId?: number; nonce?: number } = {},
): Promise<Record<string, unknown>> {
  const signed = await signer.experimental_signAuthorization({
    contractAddress: DELEGATE,
    chainId: overrides.chainId ?? SEPOLIA,
    nonce: overrides.nonce ?? 0,
  })
  return { chainId: signed.chainId, address: DELEGATE, nonce: signed.nonce, r: signed.r, s: signed.s, yParity: signed.yParity }
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function withCsrf(req: request.Test): request.Test {
  return req.set('Cookie', `csrf-token=${CSRF}`).set('x-csrf-token', CSRF)
}

type ForwardedCall = { url: string; headers: Record<string, string>; body: Record<string, unknown> | undefined }

function forwardedCalls(spy: jest.SpiedFunction<typeof fetch>): ForwardedCall[] {
  return spy.mock.calls.map(([input, init]) => ({
    url: String(input),
    headers: (init?.headers ?? {}) as Record<string, string>,
    body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined,
  }))
}

describe('/api/syncnode/delegate', () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchSpy.mockRestore()
  })

  it('should report the flow disabled and refuse every other route when SyncNode is not configured', async () => {
    const app = createTestApp(null)

    await request(app).get('/api/syncnode/delegate/config').expect(200, { enabled: false })
    await withCsrf(request(app).post('/api/syncnode/delegate/plan')).send({ owner: owner.address }).expect(404)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should expose the token and amount but never the SyncNode URL or internal key', async () => {
    const res = await request(createTestApp(makeConfig())).get('/api/syncnode/delegate/config').expect(200)

    expect(res.body).toEqual({ enabled: true, chainId: SEPOLIA, token: TOKEN, requiredAmount: '1000000' })
    expect(JSON.stringify(res.body)).not.toContain(INTERNAL_KEY)
    expect(JSON.stringify(res.body)).not.toContain('syncnode.test')
  })

  it('should refuse a POST without a matching CSRF header and cookie', async () => {
    const app = createTestApp(makeConfig())

    await request(app).post('/api/syncnode/delegate/plan').send({ owner: owner.address }).expect(403)
    await request(app)
      .post('/api/syncnode/delegate/plan')
      .set('Cookie', `csrf-token=${CSRF}`)
      .set('x-csrf-token', 'other')
      .send({ owner: owner.address })
      .expect(403)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should ask SyncNode for a plan on the configured token and amount without the internal key', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(200, { owner: owner.address, delegate: DELEGATE }))

    const res = await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/delegate/plan'))
      .send({ owner: owner.address.toLowerCase(), token: '0x0000000000000000000000000000000000000001' })
      .expect(200)

    expect(res.body.delegate).toBe(DELEGATE)
    const [call] = forwardedCalls(fetchSpy)
    expect(call?.url).toBe('http://syncnode.test/api/onboarding/delegate-plan')
    expect(call?.body).toEqual({ owner: owner.address, token: TOKEN, requiredAmount: '1000000' })
    expect(call?.headers['x-internal-api-key']).toBeUndefined()
  })

  it('should forward a bootstrap signed by the owner with the internal key and pass the result through', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(200, { status: 'CONFIRMED', delegate: DELEGATE, hash: '0xabc' }))
    const authorization = await signAuthorization()
    const replaceDelegation = '0x4337084D9E255Ff0702461CF8895CE9E3b5Ff108'

    const res = await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization, replaceDelegation })
      .expect(200)

    expect(res.body.status).toBe('CONFIRMED')
    const [call] = forwardedCalls(fetchSpy)
    expect(call?.url).toBe('http://syncnode.test/api/onboarding/delegate-bootstrap')
    expect(call?.headers['x-internal-api-key']).toBe(INTERNAL_KEY)
    expect(call?.body).toEqual({ owner: owner.address, policy, authorization, replaceDelegation })
  })

  it('should not spend relayer gas on an authorization the owner did not sign or for another chain', async () => {
    const app = createTestApp(makeConfig())

    await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization: await signAuthorization(stranger) })
      .expect(401)
    await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization: await signAuthorization(owner, { chainId: 1 }) })
      .expect(400)
    await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({
        owner: owner.address,
        policy: { ...policy, token: '0x0000000000000000000000000000000000000001' },
        authorization: await signAuthorization(),
      })
      .expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should answer 202 UNKNOWN when SyncNode does not answer in time, and 502 when it was never reached', async () => {
    const app = createTestApp(makeConfig())
    const authorization = await signAuthorization()

    fetchSpy.mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
    const unknown = await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization })
      .expect(202)
    expect(unknown.body.status).toBe('UNKNOWN')

    fetchSpy.mockRejectedValueOnce(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }))
    const refused = await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization })
      .expect(502)
    expect(refused.body.error).toMatch(/nothing was submitted/)
  })

  it('should cap bootstraps per owner', async () => {
    fetchSpy.mockImplementation(async () => jsonResponse(400, { error: 'Bootstrap rejected: AlreadyBootstrapped()' }))
    const app = createTestApp(makeConfig())
    const authorization = await signAuthorization()

    for (let i = 0; i < 3; i++) {
      await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
        .send({ owner: owner.address, policy, authorization })
        .expect(400)
    }
    await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization })
      .expect(429)
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it('should cap relayer-paid calls globally across fresh owners', async () => {
    fetchSpy.mockImplementation(async () => jsonResponse(200, { status: 'CONFIRMED' }))
    const app = createTestApp(makeConfig({ limits: { windowMs: 60_000, perIp: 100, perOwner: 3, global: 2 } }))

    const statuses: number[] = []
    for (let i = 0; i < 3; i++) {
      const fresh = privateKeyToAccount(generatePrivateKey())
      const res = await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap')).send({
        owner: fresh.address,
        policy,
        authorization: await signAuthorization(fresh),
      })
      statuses.push(res.status)
    }
    expect(statuses).toEqual([200, 200, 429])
  })

  it('should refuse a second bootstrap for the same owner while one is running', async () => {
    let release: (response: Response) => void = () => undefined
    fetchSpy.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve
        }),
    )
    const app = createTestApp(makeConfig())
    const authorization = await signAuthorization()

    const first = withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization })
      .then((res) => res)
    await new Promise((resolve) => setTimeout(resolve, 50))
    const second = await withCsrf(request(app).post('/api/syncnode/delegate/bootstrap'))
      .send({ owner: owner.address, policy, authorization })
      .expect(409)
    expect(second.body.code).toBe('BOOTSTRAP_IN_PROGRESS')
    release(jsonResponse(200, { status: 'CONFIRMED' }))
    expect((await first).status).toBe(200)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('should relay a revocation for the configured token without the internal key', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(200, { status: 'CONFIRMED', hash: '0xdef' }))

    await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/delegate/revoke'))
      .send({ owner: owner.address, deadline: '1800000000', signature: `0x${'11'.repeat(65)}` })
      .expect(200)

    const [call] = forwardedCalls(fetchSpy)
    expect(call?.url).toBe('http://syncnode.test/api/onboarding/delegate-revoke')
    expect(call?.body).toEqual({
      owner: owner.address,
      token: TOKEN,
      deadline: '1800000000',
      signature: `0x${'11'.repeat(65)}`,
    })
    expect(call?.headers['x-internal-api-key']).toBeUndefined()
  })

  it('should read status and pull capacity without broadcasting', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, { status: 'PENDING', reason: 'the spender is not activated on Permit2' }))
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, { source: 'PERMIT2', tokenDisabled: false }))
    const app = createTestApp(makeConfig())

    const status = await withCsrf(request(app).post('/api/syncnode/delegate/status'))
      .send({ owner: owner.address, policy })
      .expect(200)
    const capacity = await request(app).get(`/api/syncnode/delegate/authorization?owner=${owner.address}`).expect(200)

    expect(status.body.status).toBe('PENDING')
    expect(capacity.body.source).toBe('PERMIT2')
    expect(forwardedCalls(fetchSpy).map((call) => call.url)).toEqual([
      'http://syncnode.test/api/onboarding/delegate-status',
      `http://syncnode.test/api/permit2/allowance?owner=${owner.address}&token=${TOKEN}`,
    ])
  })

  it('should reject malformed owners deterministically', async () => {
    const app = createTestApp(makeConfig())

    await withCsrf(request(app).post('/api/syncnode/delegate/plan')).send({ owner: '0x1234' }).expect(400)
    await request(app).get('/api/syncnode/delegate/authorization').expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

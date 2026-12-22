import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import express, { type Express } from 'express'
import request from 'supertest'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import type { SyncNodeDelegateProxyConfig } from '../services/syncNode/syncNodeDelegateConfig.js'
import { createSyncNodePermit2Router } from './syncNodePermit2.js'

const SEPOLIA = 11155111
const TOKEN = '0x801a52e09193e533770075fe4e1F15065EA39016'
const INTERNAL_KEY = 'internal-key-0123456789abcdef'
const CSRF = 'csrf-test-token'
const PLAN_ID = '4b0a3c47-7a8f-4c55-9c4d-6f2f1f6b1a10'
const HASH = `0x${'ab'.repeat(32)}`
const SIGNATURE = `0x${'1b'.repeat(65)}`
const PLAN_TOKEN = `0x${'7a'.repeat(32)}`
const ATTACKER_IP = '203.0.113.7'
const OWNER_IP = '198.51.100.9'
const WALLET = { atomic: 'ready', paymasterService: true }
const PAYMASTER_RPC = {
  jsonrpc: '2.0',
  id: 1,
  method: 'pm_getPaymasterStubData',
  params: [{ sender: '0x00000000000000000000000000000000000AbCdE', callData: '0x' }, '0x0000000071727De22E5E9d8BAf0edAc6f37da032', '0xaa36a7', {}],
}
const BUNDLER_RPC = {
  jsonrpc: '2.0',
  id: 2,
  method: 'eth_sendUserOperation',
  params: [{ sender: '0x00000000000000000000000000000000000AbCdE', callData: '0x' }, '0x0000000071727De22E5E9d8BAf0edAc6f37da032'],
}

const owner = privateKeyToAccount(generatePrivateKey())

function makeConfig(overrides: Partial<SyncNodeDelegateProxyConfig> = {}): SyncNodeDelegateProxyConfig {
  return {
    apiUrl: 'http://syncnode.test',
    internalApiKey: INTERNAL_KEY,
    chainId: SEPOLIA,
    token: TOKEN,
    requiredAmount: 20_000_000n,
    bootstrapTimeoutMs: 1_000,
    limits: { windowMs: 60_000, perIp: 100, perOwner: 3, global: 100 },
    ...overrides,
  }
}

function createTestApp(config: SyncNodeDelegateProxyConfig | null): Express {
  const app = express()
  app.set('trust proxy', true)
  app.use(express.json())
  app.use('/api/syncnode/permit2', createSyncNodePermit2Router(config))
  return app
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function withCsrf(req: request.Test): request.Test {
  return req.set('Cookie', `csrf-token=${CSRF}`).set('x-csrf-token', CSRF)
}

type ForwardedCall = { url: string; method: string; headers: Record<string, string>; body: Record<string, unknown> | undefined }

function forwardedCalls(spy: jest.SpiedFunction<typeof fetch>): ForwardedCall[] {
  return spy.mock.calls.map(([input, init]) => ({
    url: String(input),
    method: init?.method ?? 'GET',
    headers: (init?.headers ?? {}) as Record<string, string>,
    body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined,
  }))
}

describe('/api/syncnode/permit2', () => {
  let fetchSpy: jest.SpiedFunction<typeof fetch>

  beforeEach(() => {
    fetchSpy = jest.spyOn(globalThis, 'fetch')
  })

  afterEach(() => {
    fetchSpy.mockRestore()
  })

  it('should report the flow disabled and refuse every other route when SyncNode is not configured', async () => {
    const app = createTestApp(null)

    await request(app).get('/api/syncnode/permit2/config').expect(200, { enabled: false })
    await withCsrf(request(app).post('/api/syncnode/permit2/plan'))
      .send({ owner: owner.address, chainId: SEPOLIA, wallet: WALLET })
      .expect(404)
    await request(app).post('/api/syncnode/permit2/paymaster').send(PAYMASTER_RPC).expect(404)
    await request(app).post('/api/syncnode/permit2/bundler').send(BUNDLER_RPC).expect(404)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should create the plan with the server-pinned token and amount and the wallet capabilities, never client-supplied terms', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(201, { id: PLAN_ID, method: 'ACCOUNT_BATCH' }))

    const res = await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/permit2/plan'))
      .send({
        owner: owner.address,
        chainId: SEPOLIA,
        wallet: WALLET,
        token: '0x0000000000000000000000000000000000000001',
        amount: '1',
      })
      .expect(201)

    expect(res.body).toEqual({ id: PLAN_ID, method: 'ACCOUNT_BATCH' })
    const [call] = forwardedCalls(fetchSpy)
    expect(call).toMatchObject({
      url: 'http://syncnode.test/api/permit2/plans',
      method: 'POST',
      body: { owner: owner.address, token: TOKEN, amount: '20000000', wallet: WALLET },
    })
    expect(call?.headers['x-internal-api-key']).toBe(INTERNAL_KEY)
  })

  it('should pass NO_SPONSORED_PATH through to the browser', async () => {
    const refusal = { error: 'No gas-free authorization for this wallet', code: 'NO_SPONSORED_PATH' }
    fetchSpy.mockResolvedValueOnce(jsonResponse(422, refusal))

    await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/permit2/plan'))
      .send({ owner: owner.address, chainId: SEPOLIA, wallet: { atomic: null, paymasterService: false } })
      .expect(422, refusal)
  })

  it('should create a plan without wallet capabilities (Direct4337 does not need them) and forward no wallet field', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(201, { id: PLAN_ID, method: 'ACCOUNT_BATCH' }))

    await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/permit2/plan'))
      .send({ owner: owner.address, chainId: SEPOLIA })
      .expect(201)

    const [call] = forwardedCalls(fetchSpy)
    expect(call?.body).toEqual({ owner: owner.address, token: TOKEN, amount: '20000000' })
  })

  it.each([
    ['an unknown atomic status', { atomic: 'maybe', paymasterService: true }],
    ['a non-boolean paymaster flag', { atomic: 'ready', paymasterService: 'yes' }],
  ])('should refuse a plan whose wallet capabilities are %s before reaching SyncNode', async (_label, wallet) => {
    await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/permit2/plan'))
      .send({ owner: owner.address, chainId: SEPOLIA, wallet })
      .expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should refuse a plan for another chain and requests without the CSRF token', async () => {
    const app = createTestApp(makeConfig())

    await withCsrf(request(app).post('/api/syncnode/permit2/plan'))
      .send({ owner: owner.address, chainId: 1, wallet: WALLET })
      .expect(400)
    await request(app).post('/api/syncnode/permit2/plan').send({ owner: owner.address, chainId: SEPOLIA, wallet: WALLET }).expect(403)
    await request(app)
      .post('/api/syncnode/permit2/activate')
      .set('Cookie', `csrf-token=${CSRF}`)
      .set('x-csrf-token', 'other')
      .send({ planId: PLAN_ID, owner: owner.address, signature: SIGNATURE })
      .expect(403)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should forward a wallet paymaster call without CSRF and without the internal key', async () => {
    const answer = { jsonrpc: '2.0', id: 1, result: { paymaster: '0x01', paymasterData: '0x', isFinal: false } }
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, answer))

    await request(createTestApp(makeConfig())).post('/api/syncnode/permit2/paymaster').send(PAYMASTER_RPC).expect(200, answer)

    const [call] = forwardedCalls(fetchSpy)
    expect(call).toMatchObject({ url: 'http://syncnode.test/api/paymaster', method: 'POST', body: PAYMASTER_RPC })
    expect(call?.headers['x-internal-api-key']).toBeUndefined()
  })

  it('should refuse a malformed paymaster call before reaching SyncNode and cap calls per IP', async () => {
    const app = createTestApp(makeConfig({ limits: { windowMs: 60_000, perIp: 1, perOwner: 3, global: 100 } }))
    fetchSpy.mockImplementation(async () => jsonResponse(200, { jsonrpc: '2.0', id: 1, result: {} }))

    await request(app).post('/api/syncnode/permit2/paymaster').send({ method: 'pm_getPaymasterData' }).expect(400)
    await request(app)
      .post('/api/syncnode/permit2/paymaster')
      .send({ ...PAYMASTER_RPC, params: [1, 2, 3, 4, 5] })
      .expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()

    for (let i = 0; i < 20; i++) {
      await request(app).post('/api/syncnode/permit2/paymaster').send(PAYMASTER_RPC).expect(200)
    }
    await request(app).post('/api/syncnode/permit2/paymaster').send(PAYMASTER_RPC).expect(429)
    expect(fetchSpy).toHaveBeenCalledTimes(20)
  })

  it('should forward a bundler call to the restricted SyncNode bundler without CSRF and without the internal key', async () => {
    const answer = { jsonrpc: '2.0', id: 2, result: HASH }
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, answer))

    await request(createTestApp(makeConfig())).post('/api/syncnode/permit2/bundler').send(BUNDLER_RPC).expect(200, answer)

    const [call] = forwardedCalls(fetchSpy)
    expect(call).toMatchObject({ url: 'http://syncnode.test/api/bundler', method: 'POST', body: BUNDLER_RPC })
    expect(call?.headers['x-internal-api-key']).toBeUndefined()
  })

  it('should pass a bundler refusal from SyncNode through unchanged', async () => {
    const refusal = {
      jsonrpc: '2.0',
      id: 2,
      error: { code: -32602, message: 'PAYMASTER_REQUIRED: Only operations paid by the project paymaster are relayed', data: { reason: 'PAYMASTER_REQUIRED' } },
    }
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, refusal))

    await request(createTestApp(makeConfig())).post('/api/syncnode/permit2/bundler').send(BUNDLER_RPC).expect(200, refusal)
  })

  it('should refuse a malformed bundler call before reaching SyncNode and cap calls per IP', async () => {
    const app = createTestApp(makeConfig({ limits: { windowMs: 60_000, perIp: 1, perOwner: 3, global: 100 } }))
    fetchSpy.mockImplementation(async () => jsonResponse(200, { jsonrpc: '2.0', id: 2, result: HASH }))

    await request(app).post('/api/syncnode/permit2/bundler').send({ method: 'eth_sendUserOperation' }).expect(400)
    await request(app)
      .post('/api/syncnode/permit2/bundler')
      .send({ ...BUNDLER_RPC, params: [1, 2, 3, 4] })
      .expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()

    for (let i = 0; i < 60; i++) {
      await request(app).post('/api/syncnode/permit2/bundler').send(BUNDLER_RPC).expect(200)
    }
    await request(app).post('/api/syncnode/permit2/bundler').send(BUNDLER_RPC).expect(429)
    expect(fetchSpy).toHaveBeenCalledTimes(60)
  })

  it('should hand an ERC2612 permit to sign through to the browser unchanged', async () => {
    const payload = {
      method: 'ERC2612',
      planId: PLAN_ID,
      chainId: SEPOLIA,
      erc2612: {
        domain: { name: 'USDC', version: '2', chainId: SEPOLIA, verifyingContract: TOKEN },
        owner: owner.address,
        spender: '0xC6Dcb35A2C97d5c9c8eCbB97eA9Fed5f6bD639D3',
        value: '20000000',
        nonce: '0',
        deadline: '1800000600',
      },
    }
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, payload))

    await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/permit2/permit'))
      .send({ planId: PLAN_ID, owner: owner.address })
      .expect(200, payload)
    expect(forwardedCalls(fetchSpy)[0]).toMatchObject({
      url: `http://syncnode.test/api/permit2/plans/${PLAN_ID}/permit`,
      body: { owner: owner.address },
    })
  })

  it('should reject malformed plan ids and signatures before reaching SyncNode', async () => {
    const app = createTestApp(makeConfig())

    await withCsrf(request(app).post('/api/syncnode/permit2/permit'))
      .send({ planId: '../../execution', owner: owner.address })
      .expect(400)
    await withCsrf(request(app).post('/api/syncnode/permit2/activate'))
      .send({ planId: PLAN_ID, owner: owner.address, signature: '0x1234' })
      .expect(400)
    await request(app).get('/api/syncnode/permit2/status/not-a-uuid').expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should forward the activation with the internal key and answer UNKNOWN on a timeout', async () => {
    const app = createTestApp(makeConfig())
    fetchSpy.mockResolvedValueOnce(jsonResponse(202, { status: 'SUBMITTED', hash: HASH, requiredConfirmations: 2 }))

    await withCsrf(request(app).post('/api/syncnode/permit2/activate'))
      .send({ planId: PLAN_ID, owner: owner.address, signature: SIGNATURE })
      .expect(202, { status: 'SUBMITTED', hash: HASH, requiredConfirmations: 2 })
    const [call] = forwardedCalls(fetchSpy)
    expect(call).toMatchObject({
      url: `http://syncnode.test/api/permit2/plans/${PLAN_ID}/activate`,
      body: { owner: owner.address, signature: SIGNATURE },
    })
    expect(call?.headers['x-internal-api-key']).toBe(INTERNAL_KEY)

    fetchSpy.mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
    const timedOut = await withCsrf(request(app).post('/api/syncnode/permit2/activate'))
      .send({ planId: PLAN_ID, owner: owner.address, signature: SIGNATURE })
      .expect(202)
    expect(timedOut.body.status).toBe('UNKNOWN')
  })

  it('should forward one activation per plan at a time and answer a duplicate with QUEUED, not a refusal', async () => {
    const app = createTestApp(makeConfig())
    let release: (value: Response) => void = () => undefined
    fetchSpy.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve
        }),
    )
    const body = { planId: PLAN_ID, owner: owner.address, signature: SIGNATURE }

    const first = withCsrf(request(app).post('/api/syncnode/permit2/activate')).send(body).then((res) => res)
    await new Promise((resolve) => setTimeout(resolve, 20))
    const second = await withCsrf(request(app).post('/api/syncnode/permit2/activate')).send(body)
    release(jsonResponse(202, { status: 'SUBMITTED', hash: HASH, requiredConfirmations: 2 }))

    expect(second.status).toBe(202)
    expect(second.body).toEqual({ status: 'QUEUED' })
    expect((await first).status).toBe(202)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
  })

  it('should cap relayer-paid activations per owner and caller, leaving the owner its own budget', async () => {
    const app = createTestApp(makeConfig({ limits: { windowMs: 60_000, perIp: 100, perOwner: 2, global: 100 } }))
    fetchSpy.mockImplementation(async () => jsonResponse(200, { status: 'FAILED', message: 'x' }))
    const body = { planId: PLAN_ID, owner: owner.address, signature: SIGNATURE }
    const activate = (ip: string) => withCsrf(request(app).post('/api/syncnode/permit2/activate').set('X-Forwarded-For', ip)).send(body)

    await activate(ATTACKER_IP).expect(200)
    await activate(ATTACKER_IP).expect(200)
    await activate(ATTACKER_IP).expect(429)
    await activate(OWNER_IP).expect(200)
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it("should cap plan creation per owner and caller, so another caller cannot use up the owner's plans", async () => {
    const app = createTestApp(makeConfig({ limits: { windowMs: 60_000, perIp: 100, perOwner: 1, global: 100 } }))
    fetchSpy.mockImplementation(async () => jsonResponse(201, { id: PLAN_ID, method: 'ACCOUNT_BATCH' }))
    const createPlan = (ip: string) =>
      withCsrf(request(app).post('/api/syncnode/permit2/plan').set('X-Forwarded-For', ip)).send({ owner: owner.address, chainId: SEPOLIA })

    for (let i = 0; i < 10; i++) {
      await createPlan(ATTACKER_IP).expect(201)
    }
    await createPlan(ATTACKER_IP).expect(429)
    await createPlan(OWNER_IP).expect(201)
    expect(fetchSpy).toHaveBeenCalledTimes(11)
  })

  it("should forward the wallet's calls status with the internal key and pass SyncNode's verdict through", async () => {
    const verdict = { status: 'FAILED', message: 'SECURITY_FAILURE: WALLET_PARTIAL_EXECUTION' }
    fetchSpy.mockResolvedValueOnce(jsonResponse(409, verdict))
    const report = { planToken: PLAN_TOKEN, status: 600, atomic: true, receipts: [{ status: '0x0', transactionHash: HASH }] }

    await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/permit2/calls-status'))
      .send({ planId: PLAN_ID, owner: owner.address.toLowerCase(), ...report })
      .expect(409, verdict)

    const [call] = forwardedCalls(fetchSpy)
    expect(call).toMatchObject({
      url: `http://syncnode.test/api/permit2/plans/${PLAN_ID}/calls-status`,
      method: 'POST',
      body: { owner: owner.address, ...report },
    })
    expect(call?.headers['x-internal-api-key']).toBe(INTERNAL_KEY)
  })

  it.each([
    ['a malformed plan id', { planId: '../execution' }],
    ['no plan token', { planToken: undefined }],
    ['a short plan token', { planToken: '0x7a7a' }],
    ['a status outside EIP-5792 codes', { status: 42 }],
    ['a non-boolean atomic flag', { atomic: 'yes' }],
    ['a receipt status other than 0x0/0x1', { receipts: [{ status: '0x2', transactionHash: HASH }] }],
    ['too many receipts', { receipts: Array.from({ length: 17 }, () => ({ status: '0x1', transactionHash: HASH })) }],
  ])('should refuse a calls status with %s before reaching SyncNode', async (_label, override) => {
    await withCsrf(request(createTestApp(makeConfig())).post('/api/syncnode/permit2/calls-status'))
      .send({ planId: PLAN_ID, owner: owner.address, planToken: PLAN_TOKEN, status: 200, atomic: true, receipts: [], ...override })
      .expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should refuse a calls status without the CSRF token', async () => {
    await request(createTestApp(makeConfig()))
      .post('/api/syncnode/permit2/calls-status')
      .send({ planId: PLAN_ID, owner: owner.address, planToken: PLAN_TOKEN, status: 200, atomic: true, receipts: [] })
      .expect(403)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should read the execution account for the server-pinned token without the internal key', async () => {
    const status = { controller: owner.address, executionAccount: '0x00000000000000000000000000000000000AbCdE', deployed: false }
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, status))

    await request(createTestApp(makeConfig()))
      .get(`/api/syncnode/permit2/execution-account?controller=${owner.address.toLowerCase()}&token=0x0000000000000000000000000000000000000001`)
      .expect(200, status)

    const [call] = forwardedCalls(fetchSpy)
    expect(call?.method).toBe('GET')
    const url = new URL(call?.url ?? '')
    expect(url.pathname).toBe('/api/permit2/execution-account')
    expect(url.searchParams.get('controller')).toBe(owner.address)
    expect(url.searchParams.get('token')).toBe(TOKEN)
    expect(call?.headers['x-internal-api-key']).toBeUndefined()
  })

  it('should refuse an execution account read without a valid controller before reaching SyncNode', async () => {
    const app = createTestApp(makeConfig())

    await request(app).get('/api/syncnode/permit2/execution-account').expect(400)
    await request(app).get('/api/syncnode/permit2/execution-account?controller=0x1234').expect(400)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('should read the activation status through the internal route', async () => {
    fetchSpy.mockResolvedValueOnce(jsonResponse(200, { status: 'CONFIRMED', hash: HASH, grantedAmount: '20000000' }))

    await request(createTestApp(makeConfig()))
      .get(`/api/syncnode/permit2/status/${PLAN_ID}`)
      .expect(200, { status: 'CONFIRMED', hash: HASH, grantedAmount: '20000000' })
    expect(forwardedCalls(fetchSpy)[0]).toMatchObject({
      url: `http://syncnode.test/api/permit2/plans/${PLAN_ID}`,
      method: 'GET',
    })
  })
})

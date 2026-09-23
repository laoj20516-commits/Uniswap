/**
 * RPC 代理集成测试：POST /api/rpc?chainId=... 顺序尝试上游、2xx 即返回、全失败 502。
 *
 * CommonJS Jest：`jest.mock` + 静态 import（无需 unstable_mockModule / vm-modules）。
 *
 * 运行：yarn test --testPathPattern="rpcProxy.integration"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import express from 'express'
import request from 'supertest'

jest.mock('../utils/rpcConfig.js', () => ({
  getOrderedRpcUrls: jest.fn(),
  getOrderedRemoteRpcUrls: jest.fn(),
}))

jest.mock('../services/config/quoteDataSourceConfig.js', () => ({
  isLocalAnvilForkExclusiveQuoteMode: jest.fn(() => false),
}))

import { getOrderedRemoteRpcUrls, getOrderedRpcUrls } from '../utils/rpcConfig.js'
import { isLocalAnvilForkExclusiveQuoteMode } from '../services/config/quoteDataSourceConfig.js'
import { resetAnvilE2eLocalRpcGateForTests } from '../utils/anvilE2eLocalRpcGate.js'
import rpcProxyRouter, { __resetRpcProxyHealthStateForTests } from './rpcProxy.js'

const mockGetOrderedRpcUrls = getOrderedRpcUrls as jest.MockedFunction<typeof getOrderedRpcUrls>
const mockGetOrderedRemoteRpcUrls = getOrderedRemoteRpcUrls as jest.MockedFunction<
  typeof getOrderedRemoteRpcUrls
>
const mockIsLocalAnvilForkExclusiveQuoteMode =
  isLocalAnvilForkExclusiveQuoteMode as jest.MockedFunction<typeof isLocalAnvilForkExclusiveQuoteMode>

function createTestApp() {
  const app = express()
  app.use(express.json())
  app.post('/api/rpc', rpcProxyRouter())
  return app
}

const jsonRpcBody = { jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 }

describe('POST /api/rpc', () => {
  let fetchMock: ReturnType<typeof jest.fn>

  beforeEach(() => {
    __resetRpcProxyHealthStateForTests()
    resetAnvilE2eLocalRpcGateForTests()
    delete process.env.RPC_PROXY_FAIL_THRESHOLD
    delete process.env.RPC_PROXY_CONNECT_FAIL_THRESHOLD
    delete process.env.RPC_PROXY_COOLDOWN_MS
    delete process.env.RPC_PROXY_FETCH_TIMEOUT_MS
    delete process.env.RPC_PROXY_ANVIL_FETCH_TIMEOUT_MS
    delete process.env.RPC_PROXY_REMOTE_FETCH_TIMEOUT_MS
    delete process.env.RPC_PROXY_NON_MAINNET_DEGRADE_FAIL_THRESHOLD
    mockGetOrderedRpcUrls.mockReset()
    mockGetOrderedRpcUrls.mockReturnValue([])
    mockGetOrderedRemoteRpcUrls.mockReset()
    mockGetOrderedRemoteRpcUrls.mockReturnValue([])
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReset()
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(false)
    fetchMock = jest.fn()
    ;(globalThis as any).fetch = fetchMock
  })

  afterEach(() => {
    delete (globalThis as any).fetch
  })

  it('should default missing chainId to mainnet (FE/BE omit-chainId contract)', async () => {
    const upstreamBody = '{"jsonrpc":"2.0","id":1,"result":"0x1"}'
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com'])
    fetchMock.mockResolvedValueOnce({
      status: 200,
      text: () => Promise.resolve(upstreamBody),
      headers: new Headers({ 'content-type': 'application/json' }),
    })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').send(jsonRpcBody)
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('should return 400 when chainId is not in ALL_CHAIN_IDS', async () => {
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 99999 }).send(jsonRpcBody)
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('should return 502 when getOrderedRpcUrls returns empty', async () => {
    mockGetOrderedRpcUrls.mockReturnValue([])
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(res.status).toBe(502)
    expect(res.body).toHaveProperty('error', 'Bad Gateway')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('should return 200 and upstream body when first URL returns 2xx', async () => {
    const upstreamBody = '{"jsonrpc":"2.0","id":1,"result":"0x1"}'
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com'])
    fetchMock.mockResolvedValueOnce({
      status: 200,
      text: () => Promise.resolve(upstreamBody),
      headers: new Headers({ 'content-type': 'application/json' }),
    })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(res.status).toBe(200)
    expect(res.body).toEqual(JSON.parse(upstreamBody))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://rpc1.example.com')
    expect(opts.method).toBe('POST')
    expect(opts.body).toBe(JSON.stringify(jsonRpcBody))
  })

  it('should try next URL when first returns non-2xx', async () => {
    const upstreamBody = '{"jsonrpc":"2.0","id":1,"result":"0x1"}'
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com', 'https://rpc2.example.com'])
    fetchMock
      .mockResolvedValueOnce({
        status: 503,
        text: () => Promise.resolve('Service Unavailable'),
        headers: new Headers(),
      })
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve(upstreamBody),
        headers: new Headers({ 'content-type': 'application/json' }),
      })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(res.status).toBe(200)
    expect(res.body).toEqual(JSON.parse(upstreamBody))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('should return 502 when all URLs fail', async () => {
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com'])
    fetchMock.mockRejectedValueOnce(new Error('Network error'))
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(res.status).toBe(502)
    expect(res.body).toHaveProperty('error', 'Bad Gateway')
    expect(res.body).toHaveProperty('detail')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('should return 400 when body is not JSON-RPC', async () => {
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com'])
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 })
    expect(res.status).toBe(400)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('should open circuit for repeatedly failing provider and skip it in next request', async () => {
    process.env.RPC_PROXY_FAIL_THRESHOLD = '1'
    process.env.RPC_PROXY_COOLDOWN_MS = '60000'
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com', 'https://rpc2.example.com'])
    fetchMock
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve('{"jsonrpc":"2.0","id":1,"result":"0x1"}'),
        headers: new Headers({ 'content-type': 'application/json' }),
      })
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve('{"jsonrpc":"2.0","id":1,"result":"0x1"}'),
        headers: new Headers({ 'content-type': 'application/json' }),
      })

    const app = createTestApp()
    const res1 = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(res1.status).toBe(200)
    const res2 = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(res2.status).toBe(200)

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://rpc1.example.com')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://rpc2.example.com')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('https://rpc2.example.com')
  })

  it('should fast-fail non-mainnet chain when all provider circuits are open', async () => {
    process.env.RPC_PROXY_FAIL_THRESHOLD = '1'
    process.env.RPC_PROXY_COOLDOWN_MS = '60000'
    process.env.RPC_PROXY_NON_MAINNET_DEGRADE_FAIL_THRESHOLD = '1'
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com'])
    fetchMock.mockRejectedValueOnce(new Error('network down'))

    const app = createTestApp()
    const first = await request(app).post('/api/rpc').query({ chainId: 137 }).send(jsonRpcBody)
    expect(first.status).toBe(502)

    const second = await request(app).post('/api/rpc').query({ chainId: 137 }).send(jsonRpcBody)
    expect(second.status).toBe(503)
    expect(second.body).toMatchObject({
      error: 'Service Unavailable',
      code: 'CHAIN_RPC_DEGRADED',
    })
    expect(typeof second.body.retryAfterMs).toBe('number')
    expect(second.body.retryAfterMs).toBeGreaterThan(0)
    expect(second.body.retryAfterMs).toBeLessThanOrEqual(60000)
    const retryAfterHeader = second.headers['retry-after']
    expect(retryAfterHeader).toBeDefined()
    expect(Number(retryAfterHeader)).toBeGreaterThanOrEqual(1)

    // second request should be fast-failed without another upstream attempt
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('should try next URL when first returns HTTP 200 with retryable JSON-RPC error (e.g. Ankr unauthorized)', async () => {
    const ankrUnauthorized =
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32000,"message":"Unauthorized: You must authenticate your request with an API key."}}'
    const upstreamBody = '{"jsonrpc":"2.0","id":1,"result":"0x0"}'
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc.ankr.com/optimism', 'https://mainnet.optimism.io'])
    fetchMock
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve(ankrUnauthorized),
        headers: new Headers({ 'content-type': 'application/json' }),
      })
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve(upstreamBody),
        headers: new Headers({ 'content-type': 'application/json' }),
      })
    const app = createTestApp()
    const res = await request(app)
      .post('/api/rpc')
      .query({ chainId: 10 })
      .send({ jsonrpc: '2.0', method: 'eth_getCode', params: ['0xabc', 'latest'], id: 1 })
    expect(res.status).toBe(200)
    expect(res.body).toEqual(JSON.parse(upstreamBody))
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('should accept string body and forward to upstream', async () => {
    const rawBody = '{"jsonrpc":"2.0","method":"eth_blockNumber","id":2}'
    mockGetOrderedRpcUrls.mockReturnValue(['https://rpc1.example.com'])
    fetchMock.mockResolvedValueOnce({
      status: 200,
      text: () => Promise.resolve('{"jsonrpc":"2.0","id":2,"result":"0x1234"}'),
      headers: new Headers({ 'content-type': 'application/json' }),
    })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).set('Content-Type', 'application/json').send(rawBody)
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('https://rpc1.example.com')
    expect(opts.method).toBe('POST')
    expect(opts.headers).toBeDefined()
    expect((opts.headers as Record<string, string>)['Content-Type']).toBe('application/json')
  })

  it('should prefer Anvil loopback first for ENS eth_call under Anvil-exclusive mode', async () => {
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(true)
    mockGetOrderedRpcUrls.mockReturnValue(['http://127.0.0.1:8545', 'https://cloudflare-eth.com'])
    mockGetOrderedRemoteRpcUrls.mockReturnValue(['https://cloudflare-eth.com', 'https://eth.llamarpc.com'])
    const ensCall = {
      jsonrpc: '2.0',
      method: 'eth_call',
      params: [
        {
          to: '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e',
          data: '0x',
        },
        'latest',
      ],
      id: 1,
    }
    fetchMock.mockResolvedValueOnce({
      status: 200,
      text: () => Promise.resolve('{"jsonrpc":"2.0","id":1,"result":"0x"}'),
      headers: new Headers({ 'content-type': 'application/json' }),
    })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(ensCall)
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:8545')
  })

  it('should prefer Anvil-first remotes for ENS Public Resolver eth_call by selector', async () => {
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(true)
    mockGetOrderedRpcUrls.mockReturnValue(['http://127.0.0.1:8545'])
    mockGetOrderedRemoteRpcUrls.mockReturnValue([
      'https://ethereum.publicnode.com',
      'https://eth.llamarpc.com',
    ])
    // hayden.eth-era Public Resolver — not in the legacy allowlist; matched via addr(bytes32) selector.
    const ensCall = {
      jsonrpc: '2.0',
      method: 'eth_call',
      params: [
        {
          to: '0x1111111111111111111111111111111111111111',
          data: '0x3b3b57de' + '0'.repeat(64),
        },
        'latest',
      ],
      id: 1,
    }
    fetchMock
      .mockRejectedValueOnce(new Error('anvil busy'))
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve('{"jsonrpc":"2.0","id":1,"result":"0x"}'),
        headers: new Headers({ 'content-type': 'application/json' }),
      })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(ensCall)
    expect(res.status).toBe(200)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:8545')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://ethereum.publicnode.com')
  })

  it('should try publicnode remote after Anvil fails for ENS under Anvil-exclusive mode', async () => {
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(true)
    mockGetOrderedRpcUrls.mockReturnValue(['http://127.0.0.1:8545'])
    mockGetOrderedRemoteRpcUrls.mockReturnValue([
      'https://solitary-hidden-voice.quiknode.pro/abc',
      'https://ethereum.publicnode.com',
      'https://eth.llamarpc.com',
    ])
    const ensCall = {
      jsonrpc: '2.0',
      method: 'eth_call',
      params: [
        {
          to: '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e',
          data: '0x0178b8bf0000000000000000000000000000000000000000000000000000000000000000',
        },
        'latest',
      ],
      id: 1,
    }
    fetchMock
      .mockRejectedValueOnce(new Error('anvil busy'))
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve('{"jsonrpc":"2.0","id":1,"result":"0x"}'),
        headers: new Headers({ 'content-type': 'application/json' }),
      })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(ensCall)
    expect(res.status).toBe(200)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:8545')
    // Remotes capped at 2 and publicnode preferred ahead of QuickNode.
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://ethereum.publicnode.com')
  })

  it('should fall back to remotes when Anvil ENS eth_call fails under Anvil-exclusive mode', async () => {
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(true)
    mockGetOrderedRpcUrls.mockReturnValue(['http://127.0.0.1:8545'])
    mockGetOrderedRemoteRpcUrls.mockReturnValue(['https://cloudflare-eth.com'])
    const ensCall = {
      jsonrpc: '2.0',
      method: 'eth_call',
      params: [
        {
          to: '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e',
          data: '0x0178b8bf0000000000000000000000000000000000000000000000000000000000000000',
        },
        'latest',
      ],
      id: 1,
    }
    fetchMock
      .mockRejectedValueOnce(new Error('anvil down'))
      .mockRejectedValueOnce(new Error('remote down'))
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(ensCall)
    expect(res.status).toBe(502)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:8545')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://cloudflare-eth.com')
  })

  it('should keep Anvil-first order for non-ENS eth_call under Anvil-exclusive mode', async () => {
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(true)
    mockGetOrderedRpcUrls.mockReturnValue(['http://127.0.0.1:8545', 'https://cloudflare-eth.com'])
    mockGetOrderedRemoteRpcUrls.mockReturnValue(['https://cloudflare-eth.com'])
    const poolCall = {
      jsonrpc: '2.0',
      method: 'eth_call',
      params: [
        {
          to: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
          data: '0x',
        },
        'latest',
      ],
      id: 1,
    }
    fetchMock.mockResolvedValueOnce({
      status: 200,
      text: () => Promise.resolve('{"jsonrpc":"2.0","id":1,"result":"0x"}'),
      headers: new Headers({ 'content-type': 'application/json' }),
    })
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 1 }).send(poolCall)
    expect(res.status).toBe(200)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:8545')
  })

  it('should synthesize eth_getBalance for Base when exclusive Anvil has no loopback pin', async () => {
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(true)
    mockGetOrderedRpcUrls.mockReturnValue(['https://base-rpc.publicnode.com'])
    const balanceCall = {
      jsonrpc: '2.0',
      method: 'eth_getBalance',
      params: ['0x0000000000000000000000000000000000000001', 'latest'],
      id: 42,
    }
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').query({ chainId: 8453 }).send(balanceCall)
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ jsonrpc: '2.0', id: 42, result: '0x0' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('should not open circuit on exclusive Anvil abort so follow-up /api/rpc can retry loopback', async () => {
    mockIsLocalAnvilForkExclusiveQuoteMode.mockReturnValue(true)
    process.env.RPC_PROXY_CONNECT_FAIL_THRESHOLD = '1'
    process.env.RPC_PROXY_COOLDOWN_MS = '60000'
    mockGetOrderedRpcUrls.mockReturnValue(['http://127.0.0.1:8545'])
    fetchMock
      .mockRejectedValueOnce(new Error('This operation was aborted'))
      .mockResolvedValueOnce({
        status: 200,
        text: () => Promise.resolve('{"jsonrpc":"2.0","id":1,"result":"0x1"}'),
        headers: new Headers({ 'content-type': 'application/json' }),
      })

    const app = createTestApp()
    const first = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(first.status).toBe(502)

    const second = await request(app).post('/api/rpc').query({ chainId: 1 }).send(jsonRpcBody)
    expect(second.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:8545')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:8545')
  })
})

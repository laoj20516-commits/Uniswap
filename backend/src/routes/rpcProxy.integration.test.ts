/**
 * RPC 代理集成测试：POST /api/rpc?chainId=... 顺序尝试上游、2xx 即返回、全失败 502。
 *
 * ESM：jest.unstable_mockModule(rpcConfig) + 动态 import rpcProxy（与 rpc.test.ts 一致）。
 *
 * 运行：yarn test --testPathPattern="rpcProxy.integration"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import express from 'express'
import request from 'supertest'

const mockGetOrderedRpcUrls = jest.fn()

let rpcProxyRouter: typeof import('./rpcProxy.js').default

beforeAll(async () => {
  await jest.unstable_mockModule('../utils/rpcConfig.js', () => ({
    getOrderedRpcUrls: (chainId: number) => mockGetOrderedRpcUrls(chainId),
  }))
  const mod = await import('./rpcProxy.js')
  rpcProxyRouter = mod.default
})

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
    mockGetOrderedRpcUrls.mockReset()
    mockGetOrderedRpcUrls.mockReturnValue([])
    fetchMock = jest.fn()
    ;(globalThis as any).fetch = fetchMock
  })

  afterEach(() => {
    delete (globalThis as any).fetch
  })

  it('should return 400 when chainId is missing', async () => {
    const app = createTestApp()
    const res = await request(app).post('/api/rpc').send(jsonRpcBody)
    expect(res.status).toBe(400)
    expect(res.body).toHaveProperty('error')
    expect(fetchMock).not.toHaveBeenCalled()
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
})

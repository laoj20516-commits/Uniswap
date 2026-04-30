/**
 * cloudflareGatewayProxy 单元测试：路径重写、专用服务跳过、动态代理与 fixRequestBody 契约。
 *
 * 运行：yarn test --testPathPattern="cloudflareGatewayProxy\\.test"
 *
 * CommonJS Jest：`jest.mock` + 静态 import（无需 unstable_mockModule / vm-modules）。
 */

import { describe, expect, it, jest } from '@jest/globals'
import type { Request, Response } from 'express'
import type http from 'http'

jest.mock('../utils/logger.js', () => ({
  getLogger: () => ({
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    http: jest.fn(),
  }),
}))

jest.mock('http-proxy-middleware', () => {
  const actual = jest.requireActual<typeof import('http-proxy-middleware')>('http-proxy-middleware')
  return {
    ...actual,
    createProxyMiddleware: jest.fn((_opts: unknown) => {
      const stubHandler = Object.assign(
        function expressProxyStub(_req: unknown, _res: unknown, next: (err?: unknown) => void) {
          if (typeof next === 'function') {
            next()
          }
        },
        { upgrade: jest.fn() },
      )
      return stubHandler as unknown as ReturnType<typeof actual.createProxyMiddleware>
    }),
    fixRequestBody: actual.fixRequestBody,
  }
})

import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import {
  createCloudflareGatewayProxy,
  getCloudflareGatewayServiceBaseUrl,
  isDedicatedCloudflareGatewayApiService,
  rewriteCloudflareGatewayTargetPath,
} from './cloudflareGatewayProxy.js'

const createProxyMiddlewareMock = jest.mocked(createProxyMiddleware)

/** 模块加载时静态代理已注册；clearMocks 会清空 mock.calls，故此处快照 options */
const initialCreateProxyMiddlewareCallCount = createProxyMiddlewareMock.mock.calls.length
const staticCreateProxyMiddlewareOptions = createProxyMiddlewareMock.mock.calls.map(
  (c) => c[0] as { pathRewrite: (p: string) => string; target?: unknown },
)

function createGatewayTestRequest(path: string): Request {
  return {
    method: 'GET',
    path,
    url: path,
    originalUrl: path,
    headers: { host: 'localhost:3000' },
  } as Request
}

function createGatewayTestResponse(): Response {
  const json = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnValue({ json })
  return {
    headersSent: false,
    status,
    json,
  } as unknown as Response
}

describe('rewriteCloudflareGatewayTargetPath', () => {
  it('should map FOR /api/for/Quote to Connect path with prefix', () => {
    expect(rewriteCloudflareGatewayTargetPath('for', '/api/for/Quote')).toBe('/v2/FOR.v1.FORService/Quote')
  })

  it('should map scantastic paths with /v2/scantastic prefix', () => {
    expect(rewriteCloudflareGatewayTargetPath('scantastic', '/api/scantastic/scan')).toBe('/v2/scantastic/scan')
  })

  it('should map unitags with /v2/unitags prefix', () => {
    expect(rewriteCloudflareGatewayTargetPath('unitags', '/api/unitags/address')).toBe('/v2/unitags/address')
  })

  it('should map metrics to amplitude-proxy prefix', () => {
    expect(rewriteCloudflareGatewayTargetPath('metrics', '/api/metrics/x')).toBe('/v1/amplitude-proxy/x')
  })

  it('should map gating to statsig-proxy prefix', () => {
    expect(rewriteCloudflareGatewayTargetPath('gating', '/api/gating/y')).toBe('/v1/statsig-proxy/y')
  })

  it('should pass image paths through custom pathRewrite (no /api/image strip)', () => {
    const p = '/api/image/tokens/1/0xabc'
    expect(rewriteCloudflareGatewayTargetPath('image', p)).toBe(p)
  })

  it('should use pathPrefix-only when incoming path had no /api/{service} segment', () => {
    expect(rewriteCloudflareGatewayTargetPath('for', '/api/for')).toBe('/v2/FOR.v1.FORService')
  })

  it('should fall back to default rewrite for unknown service names', () => {
    expect(rewriteCloudflareGatewayTargetPath('futureService', '/api/futureService/foo')).toBe('/foo')
  })

  it('should return / when stripped path is empty and no pathPrefix', () => {
    expect(rewriteCloudflareGatewayTargetPath('futureService', '/api/futureService')).toBe('/')
  })

  it('should forward walletconnect-pulse path without extra prefix', () => {
    expect(rewriteCloudflareGatewayTargetPath('walletconnect-pulse', '/api/walletconnect-pulse/v1/x')).toBe('/v1/x')
  })
})

describe('getCloudflareGatewayServiceBaseUrl', () => {
  it('should return configured gateway bases for known services', () => {
    expect(getCloudflareGatewayServiceBaseUrl('for')).toBe('https://for.interface.gateway.uniswap.org')
    expect(getCloudflareGatewayServiceBaseUrl('scantastic')).toBe('https://scantastic.interface.gateway.uniswap.org')
    expect(getCloudflareGatewayServiceBaseUrl('walletconnect-pulse')).toBe('https://pulse.walletconnect.org')
  })

  it('should default unknown service to https://{name}.interface.gateway.uniswap.org', () => {
    expect(getCloudflareGatewayServiceBaseUrl('acme')).toBe('https://acme.interface.gateway.uniswap.org')
  })
})

describe('isDedicatedCloudflareGatewayApiService', () => {
  it('should return true for handlers registered outside auto-proxy', () => {
    expect(isDedicatedCloudflareGatewayApiService('for')).toBe(true)
    expect(isDedicatedCloudflareGatewayApiService('trading')).toBe(true)
    expect(isDedicatedCloudflareGatewayApiService('image-proxy')).toBe(true)
  })

  it('should return false for services that should use auto-gateway proxy', () => {
    expect(isDedicatedCloudflareGatewayApiService('noveltyservice')).toBe(false)
  })
})

describe('createCloudflareGatewayProxy', () => {
  it('should have created static service proxies at module load (image, for, …)', () => {
    expect(initialCreateProxyMiddlewareCallCount).toBeGreaterThanOrEqual(7)
  })

  it('should pass a pathRewrite function for each static createProxyMiddleware at module load', () => {
    expect(staticCreateProxyMiddlewareOptions.length).toBe(initialCreateProxyMiddlewareCallCount)
    expect(staticCreateProxyMiddlewareOptions.length).toBeGreaterThanOrEqual(7)
    for (const o of staticCreateProxyMiddlewareOptions) {
      expect(typeof o.pathRewrite).toBe('function')
    }
  })

  it('should align first static proxy pathRewrite with rewriteCloudflareGatewayTargetPath (image export order)', () => {
    const firstOpts = staticCreateProxyMiddlewareOptions[0]!
    const sample = '/api/image/tokens/1/0xabc'
    expect(firstOpts.pathRewrite(sample)).toBe(rewriteCloudflareGatewayTargetPath('image', sample))
  })

  it('should call next when path does not match /api/{service} without new createProxyMiddleware', () => {
    const next = jest.fn()
    const before = createProxyMiddlewareMock.mock.calls.length
    createCloudflareGatewayProxy()(createGatewayTestRequest('/v1/graphql'), createGatewayTestResponse(), next)
    expect(next).toHaveBeenCalledTimes(1)
    expect(createProxyMiddlewareMock.mock.calls.length).toBe(before)
  })

  it('should call next for dedicated services without new createProxyMiddleware', () => {
    const next = jest.fn()
    const before = createProxyMiddlewareMock.mock.calls.length
    const mw = createCloudflareGatewayProxy()
    mw(createGatewayTestRequest('/api/for/Quote'), createGatewayTestResponse(), next)
    mw(createGatewayTestRequest('/api/trading/v1/quote'), createGatewayTestResponse(), next)
    expect(next).toHaveBeenCalledTimes(2)
    expect(createProxyMiddlewareMock.mock.calls.length).toBe(before)
  })

  it('should register one more createProxyMiddleware when auto-proxying an unknown /api/{service}', () => {
    const before = createProxyMiddlewareMock.mock.calls.length
    const next = jest.fn()
    createCloudflareGatewayProxy()(
      createGatewayTestRequest('/api/noveltyservice/foo'),
      createGatewayTestResponse(),
      next,
    )
    expect(createProxyMiddlewareMock.mock.calls.length).toBe(before + 1)
    // 真实 http-proxy-middleware 在成功转发时不会调用 Express next（由 proxy.web 结束响应）；
    // 此处仅断言会为动态服务构造新的代理中间件。
  })

  it('should pass pathRewrite and target for dynamically created proxy consistent with helpers', () => {
    const before = createProxyMiddlewareMock.mock.calls.length
    createCloudflareGatewayProxy()(
      createGatewayTestRequest('/api/dynamiconly/bar'),
      createGatewayTestResponse(),
      jest.fn(),
    )
    expect(createProxyMiddlewareMock.mock.calls.length).toBe(before + 1)
    const last = createProxyMiddlewareMock.mock.calls[createProxyMiddlewareMock.mock.calls.length - 1] as [
      { pathRewrite: (p: string) => string; target: string },
    ]
    const opts = last[0]
    expect(opts.target).toBe('https://dynamiconly.interface.gateway.uniswap.org')
    expect(opts.pathRewrite('/api/dynamiconly/bar')).toBe(
      rewriteCloudflareGatewayTargetPath('dynamiconly', '/api/dynamiconly/bar'),
    )
  })
})

describe('fixRequestBody (express.json + proxy)', () => {
  it('should write JSON body when stream was consumed and Content-Type is application/json', () => {
    const written: string[] = []
    const proxyReq = {
      setHeader: jest.fn(),
      getHeader: jest.fn((name: string) => (String(name).toLowerCase() === 'content-type' ? 'application/json' : undefined)),
      write: jest.fn((chunk: string) => {
        written.push(chunk)
      }),
      removeHeader: jest.fn(),
    } as unknown as http.ClientRequest

    const req = {
      readableLength: 0,
      body: { countryCode: 'US', sourceAmount: 100 },
    } as Request

    fixRequestBody(proxyReq, req)
    expect(written.join('')).toBe('{"countryCode":"US","sourceAmount":100}')
    expect(proxyReq.setHeader).toHaveBeenCalledWith('Content-Length', expect.any(Number))
  })

  it('should skip when req.body is missing', () => {
    const write = jest.fn()
    const proxyReq = {
      setHeader: jest.fn(),
      getHeader: jest.fn(() => 'application/json'),
      write,
      removeHeader: jest.fn(),
    } as unknown as http.ClientRequest

    const req = { readableLength: 0, body: undefined } as Request
    fixRequestBody(proxyReq, req)
    expect(write).not.toHaveBeenCalled()
  })
})

/**
 * createApiClient / getGatewayDevProxyApiBasePath / urlLooksLikeTradingApiRequest
 *
 * 集成含义：真实走 axios 实例 + 模块内请求/响应拦截器（不连真实后端；adapter 短路响应）。
 * 锁定开发态 Trading baseURL 修正与网关路径映射，避免回归误伤 `/v1/gas-fee` 等非 Trading 路径。
 */

import type { InternalAxiosRequestConfig } from '@laotl5342/axios'
import {
  BASE_UNISWAP_HEADERS,
  createApiClient,
  getGatewayDevProxyApiBasePath,
  urlLooksLikeTradingApiRequest,
} from 'uniswap/src/data/apiClients/createApiClient'

jest.mock('uniswap/src/utils/csrf', () => ({
  getCsrfToken: jest.fn().mockResolvedValue(undefined),
  setCsrfToken: jest.fn(),
}))

function noopAdapter(config: InternalAxiosRequestConfig): Promise<{
  data: null
  status: number
  statusText: string
  headers: Record<string, string>
  config: InternalAxiosRequestConfig
}> {
  return Promise.resolve({
    data: null,
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  })
}

describe('getGatewayDevProxyApiBasePath', () => {
  it('should map {service}.interface.gateway.uniswap.org to /api/{service}', () => {
    expect(
      getGatewayDevProxyApiBasePath(
        'https://metrics.interface.gateway.uniswap.org/v1/amplitude-proxy',
      ),
    ).toBe('/api/metrics')
    expect(
      getGatewayDevProxyApiBasePath('https://gating.interface.gateway.uniswap.org/v1/foo'),
    ).toBe('/api/gating')
  })

  it('should fall back to pathname last segment when hostname is not subdomain pattern', () => {
    expect(getGatewayDevProxyApiBasePath('https://interface.gateway.uniswap.org/v1/graphql')).toBe(
      '/api/graphql',
    )
  })
})

describe('urlLooksLikeTradingApiRequest', () => {
  it.each([
    ['/v1/quote', true],
    ['v1/quote', true],
    ['/v1/swappable_tokens?foo=1', true],
    ['/v1/permissions', true],
    ['/v1/indicative_quote', false],
    ['/v1/screen', false],
    ['/v1/gas-fee', false],
    ['/v1/graphql', false],
    ['/v1/unknown', false],
    [undefined, false],
  ])('should return expected for %s', (path, expected) => {
    expect(urlLooksLikeTradingApiRequest(path)).toBe(expected)
  })
})

describe('createApiClient (axios interceptors integration)', () => {
  const prevEnv = process.env.NODE_ENV

  beforeEach(() => {
    const nodeEnv = process.env as { NODE_ENV?: string }
    nodeEnv.NODE_ENV = 'development'
    // 与源码中 isDevelopment 第二分支一致（Jest 默认 NODE_ENV=test 时仍走 window）
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { hostname: '127.0.0.1' } },
      writable: true,
    })
  })

  afterEach(() => {
    const nodeEnv = process.env as { NODE_ENV?: string }
    nodeEnv.NODE_ENV = prevEnv
    Reflect.deleteProperty(globalThis, 'window')
  })

  it('should throw when baseUrl is not a string', () => {
    expect(() => createApiClient(null as unknown as string)).toThrow(/baseUrl must be a string/)
  })

  it('should attach BASE_UNISWAP_HEADERS-derived keys on default headers', () => {
    const client = createApiClient('https://example.com')
    expect(client.defaults.headers['Content-Type']).toBe('application/json')
    expect(client.defaults.headers['x-request-source']).toBe(
      BASE_UNISWAP_HEADERS['x-request-source'],
    )
    expect(client.defaults.headers['x-app-version']).toBe(BASE_UNISWAP_HEADERS['x-app-version'])
  })

  /**
   * axios 请求拦截器执行顺序与「后注册先执行」等实现细节相关；最终发往 adapter 的 config 才是完整变换后的结果。
   */
  async function captureFinalRequestConfig(
    baseUrl: string,
    request: { method: 'get' | 'post'; url: string; extra?: Record<string, unknown> },
  ): Promise<Pick<InternalAxiosRequestConfig, 'baseURL' | 'url' | 'headers'>> {
    const client = createApiClient(baseUrl)
    let captured!: Pick<InternalAxiosRequestConfig, 'baseURL' | 'url' | 'headers'>
    const adapter: typeof noopAdapter = (config) => {
      captured = { baseURL: config.baseURL, url: config.url, headers: config.headers }
      return noopAdapter(config)
    }
    if (request.method === 'get') {
      await client.get(request.url, { adapter, ...request.extra })
    } else {
      await client.post(request.url, {}, { adapter, ...request.extra })
    }
    return captured
  }

  it('should force baseURL to /api/trading for /api + /v1/quote in development', async () => {
    const c = await captureFinalRequestConfig('/api', { method: 'post', url: '/v1/quote' })
    expect(c.baseURL).toBe('/api/trading')
    expect(c.url).toBe('/v1/quote')
  })

  it('should prepend leading slash when request url is merged-style relative path (v1/quote)', async () => {
    const c = await captureFinalRequestConfig('/api', { method: 'post', url: 'v1/quote' })
    expect(c.baseURL).toBe('/api/trading')
    expect(c.url).toBe('/v1/quote')
  })

  it('should not force trading for /api + /v1/gas-fee (main API gateway)', async () => {
    const c = await captureFinalRequestConfig('/api', { method: 'post', url: '/v1/gas-fee' })
    expect(c.baseURL).toBe('/api')
    expect(c.url).toBe('/v1/gas-fee')
  })

  it('should keep /api for /v1/screen (TRM; backend serves POST /api/v1/screen)', async () => {
    const c = await captureFinalRequestConfig('/api', { method: 'post', url: '/v1/screen' })
    expect(c.baseURL).toBe('/api')
    expect(c.url).toBe('/v1/screen')
  })

  it('should normalize trading gateway base to /api/trading in development', async () => {
    const c = await captureFinalRequestConfig(
      'https://trading-api-labs.interface.gateway.uniswap.org',
      {
        method: 'post',
        url: '/v1/quote',
      },
    )
    expect(c.baseURL).toBe('/api/trading')
  })

  it('should set X-Original-URL when baseUrl matches isUniswapApi (interface.gateway)', async () => {
    const gateway = 'https://graphql.interface.gateway.uniswap.org'
    const client = createApiClient(gateway)
    let headers: InternalAxiosRequestConfig['headers'] | undefined
    const adapter: typeof noopAdapter = (config) => {
      headers = config.headers
      return noopAdapter(config)
    }
    await client.post('/v1/gas-fee', {}, { adapter })
    expect(headers?.['X-Original-URL']).toBe(
      'https://graphql.interface.gateway.uniswap.org/v1/gas-fee',
    )
  })
})

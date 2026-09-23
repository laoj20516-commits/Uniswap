/**
 * GraphQL WebSocket：graphql-ws + `ws`；与前端 Apollo `GraphQLWsLink` / `buildGraphqlWsConnectionParams` 契约对齐。
 * 使用真实 `server.js`、`localDataService`、`logger`，通过 `jest.spyOn` 注入错误路径；不 `jest.mock` 整块模块。
 */
import { makeExecutableSchema } from '@graphql-tools/schema'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { createClient, type ClientOptions } from 'graphql-ws'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import net from 'node:net'
import WebSocket from 'ws'
import { buildGraphqlWsConnectionParams } from '../../../packages/uniswap/src/data/graphqlHttpHeaders.js'
import { normalizeGraphqlWsSubscribeError } from '../../../packages/uniswap/src/data/graphqlWsClientError.js'
import { Chain } from '../types/chain.js'
import { getLogger } from '../utils/logger.js'
import { DEFAULT_BACKEND_GRAPHQL_HTTP_PATH, getBackendGraphQLHttpPath } from './graphqlHttpPath.js'
import * as serverModule from './server.js'
import * as localDataService from './services/localDataService.js'
import {
  buildGraphQLWsContextOrFallback,
  createGraphQLWebSocketServer,
  resolveChainFromWsConnectionParams,
} from './websocketServer.js'

const subscriptionSchema = makeExecutableSchema({
  typeDefs: /* GraphQL */ `
    type Query {
      _health: Boolean!
    }
    type Subscription {
      ping: String!
    }
  `,
  resolvers: {
    Query: {
      _health: () => true,
    },
    Subscription: {
      ping: {
        subscribe: async function* pingSubscribe(): AsyncGenerator<{ ping: string }> {
          yield { ping: 'pong' }
        },
      },
    },
  },
})

/** 缩短握手与失败路径等待；避免默认 lazy + 重试拉长首个用例耗时 */
function wsClientOptions(
  url: string,
  extra?: Omit<ClientOptions, 'url' | 'webSocketImpl'>,
): ClientOptions {
  return {
    url,
    webSocketImpl: WebSocket,
    lazy: false,
    retryAttempts: 0,
    /** 避免服务端 dispose / Going away 时 graphql-ws 默认 `console.error(CloseEvent)` 污染 Jest 输出 */
    onNonLazyError: () => {},
    ...extra,
  }
}

async function listen(server: Server): Promise<number> {
  await new Promise<void>((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => resolve())
    server.on('error', reject)
  })
  const addr = server.address()
  if (typeof addr === 'object' && addr !== null && 'port' in addr) {
    return addr.port
  }
  throw new Error('Expected server to listen on a TCP port')
}

describe('resolveChainFromWsConnectionParams', () => {
  it('should return Ethereum when chain is missing or empty', () => {
    expect(resolveChainFromWsConnectionParams(undefined)).toBe(Chain.Ethereum)
    expect(resolveChainFromWsConnectionParams({})).toBe(Chain.Ethereum)
    expect(resolveChainFromWsConnectionParams({ chain: '' })).toBe(Chain.Ethereum)
  })

  it('should accept case-insensitive chain strings that match the Chain enum', () => {
    expect(resolveChainFromWsConnectionParams({ chain: 'polygon' })).toBe(Chain.Polygon)
    expect(resolveChainFromWsConnectionParams({ chain: 'POLYGON' })).toBe(Chain.Polygon)
    expect(resolveChainFromWsConnectionParams({ chain: '  base  ' })).toBe(Chain.Base)
  })

  it('should return Ethereum for unknown chain values', () => {
    expect(resolveChainFromWsConnectionParams({ chain: 'NOT_A_REAL_CHAIN' })).toBe(Chain.Ethereum)
  })
})

describe('buildGraphQLWsContextOrFallback', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
  })

  it('should warn and return a minimal fallback context when buildTokenIndex throws', () => {
    const warnSpy = jest.spyOn(getLogger(), 'warn')
    jest.spyOn(serverModule, 'buildTokenIndex').mockImplementationOnce(() => {
      throw new Error('ctx-boom')
    })

    const ctx = buildGraphQLWsContextOrFallback({ chain: Chain.Polygon })

    expect(warnSpy).toHaveBeenCalledWith(
      'GraphQL WS context error',
      expect.objectContaining({ error: 'ctx-boom' }),
    )
    expect(ctx.graphQLContextData?.contextBuildFailed).toBe(true)
    expect(ctx.graphQLContextData?.contextBuildError).toBe('ctx-boom')
    expect(ctx.cacheDataSource.chain).toBe(Chain.Polygon)
    expect(ctx.tokenIndex.size).toBe(0)
  })

  it('should set requestOrigin from WebSocket upgrade Origin when provided', () => {
    const upgradeRequest = {
      headers: { origin: 'http://localhost:3000' },
    } as unknown as IncomingMessage
    const ctx = buildGraphQLWsContextOrFallback(undefined, upgradeRequest)
    expect(ctx.requestOrigin).toBe('http://localhost:3000')
  })

  it('should trim Origin and leave requestOrigin undefined when absent', () => {
    const empty = { headers: {} } as unknown as IncomingMessage
    expect(buildGraphQLWsContextOrFallback(undefined, empty).requestOrigin).toBeUndefined()
    const spaced = {
      headers: { origin: '  http://127.0.0.1:3000  ' },
    } as unknown as IncomingMessage
    expect(buildGraphQLWsContextOrFallback(undefined, spaced).requestOrigin).toBe(
      'http://127.0.0.1:3000',
    )
  })
})

describe('createGraphQLWebSocketServer', () => {
  const prevGraphqlPath = process.env.BACKEND_GRAPHQL_PATH

  jest.setTimeout(30_000)

  beforeEach(() => {
    jest.restoreAllMocks()
    delete process.env.BACKEND_GRAPHQL_PATH
  })

  afterEach(() => {
    if (prevGraphqlPath === undefined) {
      delete process.env.BACKEND_GRAPHQL_PATH
    } else {
      process.env.BACKEND_GRAPHQL_PATH = prevGraphqlPath
    }
  })

  it('should expose dispose and serve graphql-ws subscriptions when the client uses getBackendGraphQLHttpPath()', async () => {
    process.env.BACKEND_GRAPHQL_PATH = '/custom/ws/graphql'
    const httpServer = createServer((_req, res) => {
      res.writeHead(404)
      res.end()
    })
    const port = await listen(httpServer)
    const path = getBackendGraphQLHttpPath()
    expect(path).toBe('/custom/ws/graphql')

    const dispose = createGraphQLWebSocketServer(httpServer, subscriptionSchema)
    expect(typeof dispose).toBe('function')

    const buildSpy = jest.spyOn(serverModule, 'buildCacheDataSource')

    const client = createClient(wsClientOptions(`ws://127.0.0.1:${port}${path}`))

    const payload = await new Promise<unknown>((resolve, reject) => {
      let settled = false
      const sub = client.subscribe(
        { query: 'subscription { ping }' },
        {
          next: (data) => {
            if (!settled) {
              settled = true
              sub()
              resolve(data)
            }
          },
          error: reject,
          complete: () => {
            if (!settled) {
              settled = true
              resolve(undefined)
            }
          },
        },
      )
    })

    expect(payload).toEqual({ data: { ping: 'pong' } })
    expect(buildSpy).toHaveBeenCalledWith(Chain.Ethereum)

    buildSpy.mockRestore()
    await dispose()
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('should call buildCacheDataSource with resolved chain when connectionParams.chain uses mixed case', async () => {
    const httpServer = createServer((_req, res) => {
      res.writeHead(404)
      res.end()
    })
    const port = await listen(httpServer)
    const path = getBackendGraphQLHttpPath()
    expect(path).toBe(DEFAULT_BACKEND_GRAPHQL_HTTP_PATH)

    const dispose = createGraphQLWebSocketServer(httpServer, subscriptionSchema)
    const buildSpy = jest.spyOn(serverModule, 'buildCacheDataSource')

    const client = createClient(
      wsClientOptions(`ws://127.0.0.1:${port}${path}`, {
        connectionParams: { chain: 'polygon' },
      }),
    )

    await new Promise<void>((resolve, reject) => {
      let settled = false
      const sub = client.subscribe(
        { query: 'subscription { ping }' },
        {
          next: () => {
            if (!settled) {
              settled = true
              sub()
              resolve()
            }
          },
          error: reject,
          complete: () => {
            if (!settled) {
              settled = true
              resolve()
            }
          },
        },
      )
    })

    expect(buildSpy).toHaveBeenCalledWith(Chain.Polygon)

    buildSpy.mockRestore()
    await dispose()
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('should accept connectionParams shaped like buildGraphqlWsConnectionParams plus optional chain', async () => {
    const httpServer = createServer((_req, res) => {
      res.writeHead(404)
      res.end()
    })
    const port = await listen(httpServer)
    const path = getBackendGraphQLHttpPath()
    const dispose = createGraphQLWebSocketServer(httpServer, subscriptionSchema)
    const buildSpy = jest.spyOn(serverModule, 'buildCacheDataSource')

    const baseParams = buildGraphqlWsConnectionParams(`http://127.0.0.1:${port}${path}`)
    const client = createClient(
      wsClientOptions(`ws://127.0.0.1:${port}${path}`, {
        connectionParams: { ...baseParams, chain: Chain.Arbitrum },
      }),
    )

    await new Promise<void>((resolve, reject) => {
      let settled = false
      const sub = client.subscribe(
        { query: 'subscription { ping }' },
        {
          next: () => {
            if (!settled) {
              settled = true
              sub()
              resolve()
            }
          },
          error: reject,
          complete: () => {
            if (!settled) {
              settled = true
              resolve()
            }
          },
        },
      )
    })

    expect(buildSpy).toHaveBeenCalledWith(Chain.Arbitrum)

    buildSpy.mockRestore()
    await dispose()
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('should call buildTokenIndex with the empty fallback structure when getUnifiedDataSource returns null', async () => {
    const httpServer = createServer((_req, res) => {
      res.writeHead(404)
      res.end()
    })
    const port = await listen(httpServer)
    const path = getBackendGraphQLHttpPath()
    const dispose = createGraphQLWebSocketServer(httpServer, subscriptionSchema)

    const unifiedSpy = jest.spyOn(localDataService, 'getUnifiedDataSource').mockReturnValue(null)
    const tokenIndexSpy = jest.spyOn(serverModule, 'buildTokenIndex')

    const client = createClient(wsClientOptions(`ws://127.0.0.1:${port}${path}`))

    await new Promise<void>((resolve, reject) => {
      let settled = false
      const sub = client.subscribe(
        { query: 'subscription { ping }' },
        {
          next: () => {
            if (!settled) {
              settled = true
              sub()
              resolve()
            }
          },
          error: reject,
          complete: () => {
            if (!settled) {
              settled = true
              resolve()
            }
          },
        },
      )
    })

    expect(tokenIndexSpy).toHaveBeenCalled()
    const firstArg = tokenIndexSpy.mock.calls[0]?.[0]
    expect(firstArg).toMatchObject({
      tokens: [],
      pools: [],
      portfolios: [],
      metadata: expect.objectContaining({
        version: { major: 1, minor: 0, patch: 0 },
      }),
    })

    unifiedSpy.mockRestore()
    tokenIndexSpy.mockRestore()
    await dispose()
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('should log warn and still deliver subscription payloads when buildTokenIndex throws once', async () => {
    const httpServer = createServer((_req, res) => {
      res.writeHead(404)
      res.end()
    })
    const port = await listen(httpServer)
    const path = getBackendGraphQLHttpPath()
    const dispose = createGraphQLWebSocketServer(httpServer, subscriptionSchema)

    const warnSpy = jest.spyOn(getLogger(), 'warn')
    const tokenSpy = jest.spyOn(serverModule, 'buildTokenIndex').mockImplementationOnce(() => {
      throw new Error('ctx-boom')
    })

    const client = createClient(wsClientOptions(`ws://127.0.0.1:${port}${path}`))

    const payload = await new Promise<unknown>((resolve, reject) => {
      let settled = false
      const sub = client.subscribe(
        { query: 'subscription { ping }' },
        {
          next: (data) => {
            if (!settled) {
              settled = true
              sub()
              resolve(data)
            }
          },
          error: reject,
          complete: () => {
            if (!settled) {
              settled = true
              sub()
              resolve(undefined)
            }
          },
        },
      )
    })

    expect(warnSpy).toHaveBeenCalledWith(
      'GraphQL WS context error',
      expect.objectContaining({ error: 'ctx-boom' }),
    )
    expect(payload).toEqual({ data: { ping: 'pong' } })

    warnSpy.mockRestore()
    tokenSpy.mockRestore()
    await dispose()
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('should reject WebSocket upgrade on wrong path with HTTP 404 so subscribe errors without next or complete', async () => {
    const httpServer = createServer((_req, res) => {
      res.writeHead(404)
      res.end()
    })
    const port = await listen(httpServer)
    const dispose = createGraphQLWebSocketServer(httpServer, subscriptionSchema)

    const wrongUrl = `ws://127.0.0.1:${port}/not-the-graphql-mount-path`

    let subscribeRawError: unknown
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error('expected subscribe to error quickly for wrong ws path'))
      }, 5000)

      const client = createClient(wsClientOptions(wrongUrl))

      const sub = client.subscribe(
        { query: 'subscription { ping }' },
        {
          next: () => {
            clearTimeout(timer)
            sub()
            reject(new Error('did not expect next on wrong path'))
          },
          error: (err) => {
            subscribeRawError = err
            clearTimeout(timer)
            sub()
            resolve()
          },
          complete: () => {
            clearTimeout(timer)
            sub()
            reject(new Error('did not expect complete on wrong path'))
          },
        },
      )
    })

    const normalized = normalizeGraphqlWsSubscribeError(subscribeRawError)
    expect(normalized.httpStatus).toBe(404)
    expect(normalized.message.length).toBeGreaterThan(0)
    expect(JSON.stringify(normalized)).toContain('404')

    const statusLine = await new Promise<string>((resolve, reject) => {
      const socket = net.createConnection({ port, host: '127.0.0.1' }, () => {
        socket.write(
          [
            'GET /not-the-graphql-mount-path HTTP/1.1',
            `Host: 127.0.0.1:${port}`,
            'Connection: Upgrade',
            'Upgrade: websocket',
            'Sec-WebSocket-Version: 13',
            'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
            '',
            '',
          ].join('\r\n'),
        )
      })
      socket.once('data', (buf) => {
        socket.destroy()
        resolve(buf.toString('utf8').split('\r\n')[0] ?? '')
      })
      socket.once('error', reject)
    })
    expect(statusLine).toMatch(/^HTTP\/1\.1 404\b/)

    await dispose()
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()))
    })
  })

  it('should resolve when dispose is invoked twice after startup', async () => {
    const httpServer = createServer()
    await listen(httpServer)
    const dispose = createGraphQLWebSocketServer(httpServer, subscriptionSchema)
    await expect(dispose()).resolves.toBeUndefined()
    await expect(dispose()).resolves.toBeUndefined()
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()))
    })
  })
})

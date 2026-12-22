/**
 * `links.ts` 集成测试：使用真实 Apollo / graphql-ws / config / urls / graphqlHttpPath，
 * 不对 `uniswap/src/data/links` 或 `graphqlHttpHeaders` 等做 `jest.mock` 工厂替换。
 *
 * 本地 GraphQL：`config.graphqlUrlOverride` 由 `GRAPHQL_URL_OVERRIDE` / `REACT_APP_GRAPHQL_URL_OVERRIDE`
 * 或 `resolveBackendAffixedPath(getGraphqlHttpMountPath())` 在 **模块加载时** 解析（见 `uniswap/src/config.ts`）。
 * 仓库默认见 `.env.defaults` 中 `GRAPHQL_URL_OVERRIDE` 注释；设为相对路径（如 `/v1/graphql`）时与 HTTP/WS 网关头策略一致。
 *
 * `computeGraphqlSubscriptionWsUrl` 依赖的 `REACT_APP_BACKEND_*` / `BACKEND_BASE_URL` 由
 * {@link graphqlSubscriptionWsEnv.ts} 用动态键读取，避免 Babel 内联钉死 env（与 `connectRestFixtureEnv.ts` 同源因）。
 */
import { ApolloLink, execute, gql, Observable } from '@apollo/client'
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { RestLink } from 'apollo-link-rest'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { isLocalOrRelativeGraphqlHttpUrl } from 'uniswap/src/data/graphqlHttpHeaders'
import {
  getBackendBaseUrlForGraphqlSubscriptionWs,
  getBackendPortForGraphqlSubscriptionWs,
} from 'uniswap/src/data/graphqlSubscriptionWsEnv'
import {
  computeGraphqlSubscriptionWsUrl,
  createGraphqlWsClient,
  createStripOriginHeaderApolloLink,
  getCustomGraphqlHttpLink,
  getErrorLink,
  getGraphqlHttpLink,
  getPerformanceLink,
  getRestLink,
  resolveGraphqlSubscriptionWsUrl,
  resolveGraphqlWsRetryAttempts,
  sample,
} from 'uniswap/src/data/links'
import {
  assignGlobalWindowForTest,
  clearGlobalWindowForTest,
  restoreGlobalWindowAfterTest,
} from 'uniswap/src/test/assignGlobalWindowForTest'
import { getGraphqlHttpMountPath } from 'uniswap/src/utils/graphqlHttpPath'

/** `ProcessEnv` 只读索引；测试中临时写入后须在 `afterEach` 恢复 */
function setProcessEnv(key: string, value: string | undefined): void {
  const env = process.env as Record<string, string | undefined>
  env[key] = value
}

function assignTestWindowLocation(location: {
  hostname: string
  host: string
  protocol: string
}): void {
  assignGlobalWindowForTest({ location })
}

describe('computeGraphqlSubscriptionWsUrl (real URL + env + window, no module mocks)', () => {
  const saved: Record<string, string | undefined> = {}
  const keys = ['REACT_APP_BACKEND_BASE_URL', 'BACKEND_BASE_URL', 'REACT_APP_BACKEND_PORT'] as const

  const originalWindow = globalThis.window

  beforeEach(() => {
    for (const k of keys) {
      saved[k] = process.env[k]
    }
    keys.forEach((k) => {
      Reflect.deleteProperty(process.env, k)
    })
  })

  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) {
        Reflect.deleteProperty(process.env, k)
      } else {
        setProcessEnv(k, saved[k])
      }
    }
    if (originalWindow === undefined) {
      clearGlobalWindowForTest()
    } else {
      restoreGlobalWindowAfterTest(originalWindow)
    }
  })

  it('should map https to wss and http to ws (case-insensitive scheme; wss/ws lowercase)', () => {
    expect(computeGraphqlSubscriptionWsUrl('https://interface.example/v1/graphql')).toBe(
      'wss://interface.example/v1/graphql',
    )
    expect(computeGraphqlSubscriptionWsUrl('HTTPS://a/b')).toBe('wss://a/b')
    expect(computeGraphqlSubscriptionWsUrl('http://127.0.0.1:4000/v1/graphql')).toBe(
      'ws://127.0.0.1:4000/v1/graphql',
    )
    expect(computeGraphqlSubscriptionWsUrl('HTTP://localhost:1/g')).toBe('ws://localhost:1/g')
  })

  it('should return undefined for relative graphql when window is absent', () => {
    clearGlobalWindowForTest()
    expect(computeGraphqlSubscriptionWsUrl('/v1/graphql')).toBeUndefined()
  })

  it('should use same-origin ws on loopback when graphql path is relative', () => {
    assignTestWindowLocation({
      hostname: 'localhost',
      host: 'localhost:3000',
      protocol: 'http:',
    })
    expect(computeGraphqlSubscriptionWsUrl('/v1/graphql')).toBe('ws://localhost:3000/v1/graphql')
  })

  it('should use wss when page is https on loopback', () => {
    assignTestWindowLocation({
      hostname: '127.0.0.1',
      host: '127.0.0.1:3000',
      protocol: 'https:',
    })
    expect(computeGraphqlSubscriptionWsUrl('/v1/graphql')).toBe('wss://127.0.0.1:3000/v1/graphql')
  })

  it('should use same-origin ws on a remote page when BACKEND_BASE_URL is loopback (visitor cannot reach it)', () => {
    Reflect.deleteProperty(process.env, 'REACT_APP_BACKEND_BASE_URL')
    setProcessEnv('BACKEND_BASE_URL', 'http://127.0.0.1:4000')
    assignTestWindowLocation({
      hostname: '192.168.1.10',
      host: '192.168.1.10:3000',
      protocol: 'http:',
    })
    expect(computeGraphqlSubscriptionWsUrl('/v1/graphql')).toBe('ws://192.168.1.10:3000/v1/graphql')
  })

  it('should use same-origin wss behind Tailscale Funnel when REACT_APP_BACKEND_BASE_URL is loopback', () => {
    setProcessEnv('REACT_APP_BACKEND_BASE_URL', 'http://127.0.0.1:4000')
    assignTestWindowLocation({
      hostname: 'syncnode.tail99c1b6.ts.net',
      host: 'syncnode.tail99c1b6.ts.net:10000',
      protocol: 'https:',
    })
    expect(computeGraphqlSubscriptionWsUrl('/v1/graphql')).toBe(
      'wss://syncnode.tail99c1b6.ts.net:10000/v1/graphql',
    )
  })

  it('should prefer a non-loopback BACKEND_BASE_URL for ws host when page is not loopback', () => {
    Reflect.deleteProperty(process.env, 'REACT_APP_BACKEND_BASE_URL')
    setProcessEnv('BACKEND_BASE_URL', 'https://api.example.com')
    assignTestWindowLocation({
      hostname: '192.168.1.10',
      host: '192.168.1.10:3000',
      protocol: 'http:',
    })
    const mount = getGraphqlHttpMountPath()
    expect(computeGraphqlSubscriptionWsUrl('/v1/graphql')).toBe(`wss://api.example.com${mount}`)
  })

  it('should fall back to hostname:REACT_APP_BACKEND_PORT when no backend base and not loopback', () => {
    Reflect.deleteProperty(process.env, 'REACT_APP_BACKEND_BASE_URL')
    Reflect.deleteProperty(process.env, 'BACKEND_BASE_URL')
    setProcessEnv('REACT_APP_BACKEND_PORT', '5000')
    assignTestWindowLocation({
      hostname: '10.0.0.5',
      host: '10.0.0.5:3000',
      protocol: 'http:',
    })
    expect(computeGraphqlSubscriptionWsUrl('/v1/graphql')).toBe('ws://10.0.0.5:5000/v1/graphql')
  })

  it('should return undefined for non-http(s) absolute strings', () => {
    expect(computeGraphqlSubscriptionWsUrl('ftp://x')).toBeUndefined()
  })
})

describe('resolveGraphqlSubscriptionWsUrl (Jest guard)', () => {
  it('should return undefined under Jest worker so tests do not open real WebSockets', () => {
    expect(process.env.JEST_WORKER_ID).toBeDefined()
    expect(resolveGraphqlSubscriptionWsUrl('https://example.com/v1/graphql')).toBeUndefined()
    expect(resolveGraphqlSubscriptionWsUrl('/v1/graphql')).toBeUndefined()
  })
})

describe('graphQLUrl local / relative alignment (real config + urls)', () => {
  it('should expose a string graphQLUrl and classify localness with the same helper as HTTP/WS headers', () => {
    expect(typeof uniswapUrls.graphQLUrl).toBe('string')
    expect(uniswapUrls.graphQLUrl.length).toBeGreaterThan(0)
    const local = isLocalOrRelativeGraphqlHttpUrl(uniswapUrls.graphQLUrl)
    expect(typeof local).toBe('boolean')
    // 相对路径或 loopback 绝对 URL 时，与 buildDefaultGraphqlHttpHeaders / buildGraphqlWsConnectionParams 一致地省略网关 X-API-KEY
    if (local) {
      expect(
        uniswapUrls.graphQLUrl.startsWith('/') ||
          uniswapUrls.graphQLUrl.includes('localhost') ||
          uniswapUrls.graphQLUrl.includes('127.0.0.1') ||
          uniswapUrls.graphQLUrl.includes('0.0.0.0'),
      ).toBe(true)
    }
  })
})

describe('createStripOriginHeaderApolloLink', () => {
  it('should strip Origin/origin from operation context headers before forward (real Apollo execute)', async () => {
    const query = gql`
      query StripOriginProbe {
        __typename
      }
    `
    let seen: Record<string, string> | undefined
    const downstream = new ApolloLink((operation) => {
      seen = operation.getContext().headers as Record<string, string>
      return Observable.of({ data: { __typename: 'Query' } })
    })
    const link = ApolloLink.from([createStripOriginHeaderApolloLink(), downstream])

    await new Promise<void>((resolve, reject) => {
      execute(link, {
        query,
        context: {
          headers: {
            'Content-Type': 'application/json',
            Origin: 'http://should-be-stripped.example',
            origin: 'http://lower-case-too',
            'X-Custom': 'keep',
          },
        },
      }).subscribe({
        complete: () => resolve(),
        error: (e) => reject(e),
      })
    })

    expect(seen).toBeDefined()
    expect(seen?.Origin).toBeUndefined()
    expect(seen?.origin).toBeUndefined()
    expect(seen?.['Content-Type']).toBe('application/json')
    expect(seen?.['X-Custom']).toBe('keep')
  })
})

describe('getGraphqlHttpLink / getCustomGraphqlHttpLink', () => {
  it('should return an ApolloLink from getGraphqlHttpLink (real uniswapUrls + buildDefaultGraphqlHttpHeaders)', () => {
    const link = getGraphqlHttpLink()
    expect(link).toBeInstanceOf(ApolloLink)
    expect(typeof link.request).toBe('function')
  })

  it('should return ApolloLink from getCustomGraphqlHttpLink with real HttpLink headers', () => {
    const link = getCustomGraphqlHttpLink({
      url: 'https://custom.example/v1/graphql',
      key: 'custom-key-for-test',
    })
    expect(link).toBeInstanceOf(ApolloLink)
  })
})

describe('createGraphqlWsClient', () => {
  it('should create a disposable graphql-ws client (lazy + retry contract for web/mobile)', async () => {
    const client = createGraphqlWsClient('ws://127.0.0.1:4000/v1/graphql', '/v1/graphql')
    expect(typeof client.dispose).toBe('function')
    expect(typeof client.subscribe).toBe('function')
    await client.dispose()
  })

  it('should resolve 10 retryAttempts for local relative GraphQL HTTP and 5 for remote', () => {
    expect(resolveGraphqlWsRetryAttempts('/v1/graphql')).toBe(10)
    expect(resolveGraphqlWsRetryAttempts('http://127.0.0.1:4000/v1/graphql')).toBe(10)
    expect(resolveGraphqlWsRetryAttempts('https://graphql.interface.gateway.uniswap.org/v1/graphql')).toBe(5)
  })
})

describe('getRestLink', () => {
  it('should return official RestLink (extends ApolloLink) with real uniswapUrls.apiBaseUrl', () => {
    const link = getRestLink()
    expect(link).toBeInstanceOf(RestLink)
    expect(link).toBeInstanceOf(ApolloLink)
    // Production chain composition — same as apollo-link-rest setup docs.
    expect(ApolloLink.from([link])).toBeInstanceOf(ApolloLink)
    expect(typeof uniswapUrls.apiBaseUrl).toBe('string')
    expect(uniswapUrls.apiBaseUrl.length).toBeGreaterThan(0)
  })
})

describe('sample', () => {
  it('should invoke callback when rate is 1 and never when rate is 0', () => {
    let n = 0
    sample(() => {
      n += 1
    }, 1)
    expect(n).toBe(1)
    let m = 0
    sample(() => {
      m += 1
    }, 0)
    expect(m).toBe(0)
  })
})

describe('getErrorLink', () => {
  it('should forward successful results when sampling rates are 0 (no logger calls required)', async () => {
    const query = gql`
      query ErrorLinkOk {
        __typename
      }
    `
    const inner = new ApolloLink(() => Observable.of({ data: { __typename: 'Query' } }))
    const link = ApolloLink.from([getErrorLink(0, 0), inner])
    const result = await new Promise<unknown>((resolve, reject) => {
      let value: unknown
      execute(link, { query }).subscribe({
        next: (v) => {
          value = v
        },
        error: reject,
        complete: () => resolve(value),
      })
    })
    expect(result).toEqual({ data: { __typename: 'Query' } })
  })
})

describe('graphqlSubscriptionWsEnv (runtime process.env via dynamic keys)', () => {
  const keys = ['REACT_APP_BACKEND_BASE_URL', 'BACKEND_BASE_URL', 'REACT_APP_BACKEND_PORT'] as const
  const saved: Record<string, string | undefined> = {}

  beforeEach(() => {
    for (const k of keys) {
      saved[k] = process.env[k]
    }
    keys.forEach((k) => Reflect.deleteProperty(process.env, k))
  })

  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) {
        Reflect.deleteProperty(process.env, k)
      } else {
        setProcessEnv(k, saved[k])
      }
    }
  })

  it('should read BACKEND_BASE_URL when REACT_APP is unset', () => {
    setProcessEnv('BACKEND_BASE_URL', 'http://127.0.0.1:4000')
    expect(getBackendBaseUrlForGraphqlSubscriptionWs()).toBe('http://127.0.0.1:4000')
  })

  it('should prefer REACT_APP_BACKEND_BASE_URL over BACKEND_BASE_URL', () => {
    setProcessEnv('BACKEND_BASE_URL', 'http://old:1')
    setProcessEnv('REACT_APP_BACKEND_BASE_URL', 'http://preferred:2')
    expect(getBackendBaseUrlForGraphqlSubscriptionWs()).toBe('http://preferred:2')
  })

  it('should default port to 4000 and honor REACT_APP_BACKEND_PORT', () => {
    expect(getBackendPortForGraphqlSubscriptionWs()).toBe('4000')
    setProcessEnv('REACT_APP_BACKEND_PORT', '5000')
    expect(getBackendPortForGraphqlSubscriptionWs()).toBe('5000')
  })
})

describe('getPerformanceLink', () => {
  it('should forward map data when sampling rate is 1', async () => {
    const query = gql`
      query PerfLink {
        __typename
      }
    `
    const send = jest.fn()
    const inner = new ApolloLink(() => Observable.of({ data: { __typename: 'Query' } }))
    const link = ApolloLink.from([getPerformanceLink(send, 1), inner])
    await new Promise<void>((resolve, reject) => {
      execute(link, { query, operationName: 'PerfLink' }).subscribe({
        complete: () => resolve(),
        error: reject,
      })
    })
    expect(send).toHaveBeenCalledTimes(1)
    const firstCall = send.mock.calls[0]
    expect(firstCall).toBeDefined()
    const arg = firstCall![0] as Record<string, string>
    expect(arg.operationName).toBe('PerfLink')
    expect(Number(arg.duration)).toBeGreaterThanOrEqual(0)
    expect(Number(arg.dataSize)).toBeGreaterThan(0)
  })
})

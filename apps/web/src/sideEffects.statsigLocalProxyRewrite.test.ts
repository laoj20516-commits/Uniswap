import {
  installStatsigCloudRequestRewrite,
  rewriteStatsigCloudRequestUrl,
} from 'sideEffects.statsigLocalProxyRewrite'
import { assignFetchImplementationEverywhere } from 'test-utils/jestNockCompatibleFetch'

/** `ProcessEnv` 在 TS 中为只读索引；测试中需删改环境变量时用可变映射。 */
function mutableEnv(): Record<string, string | undefined> {
  return process.env as Record<string, string | undefined>
}

describe('rewriteStatsigCloudRequestUrl', () => {
  it('should rewrite prodregistry rgstr to local statsig proxy', () => {
    expect(
      rewriteStatsigCloudRequestUrl('https://prodregistryv2.org/v1/rgstr?k=local-statsig-dev-client-key'),
    ).toBe('/v1/statsig-proxy/rgstr?k=local-statsig-dev-client-key')
  })

  it('should rewrite featureassets initialize to local statsig proxy', () => {
    expect(
      rewriteStatsigCloudRequestUrl('https://featureassets.org/v1/initialize?k=local-statsig-dev-client-key'),
    ).toBe('/v1/statsig-proxy/initialize?k=local-statsig-dev-client-key')
  })
})

describe('installStatsigCloudRequestRewrite', () => {
  let savedFetch: typeof globalThis.fetch
  const originalNodeEnv = process.env.NODE_ENV
  const originalGatingUseLocal = process.env.REACT_APP_GATING_USE_LOCAL

  beforeEach(() => {
    savedFetch = globalThis.fetch.bind(globalThis)
    const env = mutableEnv()
    env.NODE_ENV = 'development'
    env.REACT_APP_GATING_USE_LOCAL = '1'
  })

  afterEach(() => {
    assignFetchImplementationEverywhere(savedFetch)
    const env = mutableEnv()
    env.NODE_ENV = originalNodeEnv
    if (originalGatingUseLocal === undefined) {
      delete env.REACT_APP_GATING_USE_LOCAL
    } else {
      env.REACT_APP_GATING_USE_LOCAL = originalGatingUseLocal
    }
  })

  it('should rewrite featureassets fetch to local statsig proxy when local gating is enabled', async () => {
    const received: string[] = []
    assignFetchImplementationEverywhere(((input: RequestInfo | URL) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }) as typeof fetch)

    installStatsigCloudRequestRewrite()

    await window.fetch('https://featureassets.org/v1/initialize?k=local-statsig-dev-client-key')

    expect(received[0]).toBe('/v1/statsig-proxy/initialize?k=local-statsig-dev-client-key')
  })
})

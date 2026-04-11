/**
 * Jest + jsdom 下「本地 API」的 Nock 持久桩，供 `setupTests.core` 默认安装。
 *
 * ## 全局 vs 单个 suite
 *
 * - **全局（本文件 + setupTests）**：凡挂载 `test-utils/render` 等完整树时，常有 axios / Trading client 打到
 *   `http://localhost/...`（或 `:80`）下的 `/api/trading/v1/quote`、`/api/aggregator/.../quote`、CSRF 等。
 *   与 `disableNetConnect()` 配套，避免 `NetConnectNotAllowedError` 刷 jsdom `console.error`。
 *
 * - **仅某一个 `describe` / 文件会多打的特殊 URL**：在该测试文件内用 `beforeAll` 注册**额外**的
 *   `nock(origin).get/post(...).reply(...)` 即可（可 `.persist()` 若会多次请求）。
 *
 * ## 不要在 afterAll 里 `nock.cleanAll()`
 *
 * `nock.cleanAll()` 会移除**进程内全部**拦截器，包括 `setupTests` 已安装的全局 persist，同 Jest worker 里
 * **后续测试文件**会失去本地 API 桩，再次出现禁网报错。参见 `statsigTestNetwork.ts` 里对 `cleanAll` 的说明。
 * 若必须拆掉**本文件自建的**拦截器，应对每次 `nock(...)` 保存返回的 `Scope`，在 `afterAll` 中关闭 persist
 * 或使用 Nock 提供的按条移除 API；不要整进程 `cleanAll()`。
 *
 * `RUN_ROUTING_INTEGRATION=1` 时不要调用 {@link installPersistentLocalhostApiNocks}，以免挡真实 quote 集成流量。
 *
 * ## Cloudflare 绝对 URL（`NODE_ENV=test` 且未走 `createApiClient` 本地 `/api/...` 改写时）
 *
 * `createApiClient` 在 `window.location.hostname` 非 localhost 时会保留 `https://*.gateway.uniswap.org`；
 * 另 `uniswapUrls.graphQLUrl` 常为 `https://graphql.interface.gateway.uniswap.org/v1/graphql`。
 * 以下与 localhost 桩并列注册，避免禁网下真实 TCP → jsdom `AggregateError`。
 */
import nock from 'nock'

function isTokenGraphqlBody(body: unknown): boolean {
  try {
    const parsed = typeof body === 'string' ? JSON.parse(body) : body
    return parsed?.operationName === 'Token'
  } catch {
    return false
  }
}

/** 与 {@link installPersistentLocalhostApiNocks} 一起在 setupTests 中安装。 */
function installPersistentCloudflareGatewayNocks(): void {
  const unitagsOrigins = [
    'https://unitags.interface.gateway.uniswap.org',
    'https://unitags.wallet.gateway.uniswap.org',
  ] as const
  for (const origin of unitagsOrigins) {
    // Axios：`baseURL` …/v2/unitags + `get('/address')` 常合成到 host 根路径 `/address`。
    nock(origin).persist().get('/address').query(true).reply(200, {})
    nock(origin).persist().get('/username').query(true).reply(200, {})
    nock(origin).persist().get('/addresses').query(true).reply(200, {})
    nock(origin).persist().get(/^\/v2\/unitags\/address$/).query(true).reply(200, {})
    nock(origin).persist().get(/^\/v2\/unitags\/username$/).query(true).reply(200, {})
    nock(origin).persist().get(/^\/v2\/unitags\/addresses$/).query(true).reply(200, {})
  }

  nock('https://graphql.interface.gateway.uniswap.org')
    .persist()
    .post('/v1/graphql', (body) => isTokenGraphqlBody(body))
    .reply(200, { data: { token: null } })
  nock('https://graphql.wallet.gateway.uniswap.org')
    .persist()
    .post('/v1/graphql', (body) => isTokenGraphqlBody(body))
    .reply(200, { data: { token: null } })

  // `globalThis.origin` / 部分环境下相对 `/api/...` 会解析到生产 host。
  nock('https://app.uniswap.org').persist().get('/api/unitags/address').query(true).reply(200, {})
  nock('https://app.uniswap.org')
    .persist()
    .post('/v1/graphql', (body) => isTokenGraphqlBody(body))
    .reply(200, { data: { token: null } })
}

export function installPersistentLocalhostApiNocks(): void {
  const hosts = ['http://localhost', 'http://localhost:80', 'http://127.0.0.1', 'http://127.0.0.1:80'] as const
  for (const origin of hosts) {
    nock(origin)
      .persist()
      .get(/^\/api\/aggregator\/.+\/quote$/)
      .query(true)
      .reply(200, { error: 'jest-nock-stub' })
    nock(origin)
      .persist()
      .get(/^\/api\/trading\/v1\/quote$/)
      .query(true)
      .reply(200, { error: 'jest-nock-stub' })
    nock(origin)
      .persist()
      .post(/^\/api\/trading\/v1\/quote$/)
      .reply(200, { errorCode: 'NO_ROUTE', detail: 'jest nock stub' })
    nock(origin).persist().get('/api/csrf-token').reply(200, { token: 'jest-csrf-stub' })
    nock(origin).persist().get('/api/trading/csrf-token').reply(200, { token: 'jest-csrf-stub' })

    // Unitags: `Identicon` / send flows / modals call `useUnitagsAddressQuery` → GET `/api/unitags/address`.
    nock(origin).persist().get('/api/unitags/address').query(true).reply(200, {})

    // Connect REST explore fixtures: when env enables fixture mode, index is fetched from same origin.
    nock(origin)
      .persist()
      .get('/connect-rest-fixtures/_fixture-index.json')
      .reply(200, { files: [] })

    // `apolloClient.query(TokenDocument)` (e.g. `useFilterPossiblyMaliciousPositions`) bypasses MockedProvider.
    nock(origin).persist().post('/v1/graphql', (body) => isTokenGraphqlBody(body)).reply(200, { data: { token: null } })
  }

  installPersistentCloudflareGatewayNocks()
}

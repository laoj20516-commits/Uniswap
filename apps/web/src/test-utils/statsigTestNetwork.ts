/**
 * Helpers when tests opt into **Statsig network I/O** (e.g. `StatsigTestProvider` `enableStatsigEventLogging`).
 *
 * ## Two paths the JS SDK may use
 * 1. **Local proxy** — same shape as dev: CRA `setupProxy` forwards `/v1/statsig-proxy` → backend
 *    (`backend/src/index.ts` + `backend/src/routes/statsig.ts`: `initialize`, `log_event`, `rgstr`, …).
 *    `uniswapUrls.statsigProxyUrl` in interface dev is `/v1/statsig-proxy` (see `packages/uniswap/src/constants/urls.ts`).
 * 2. **Statsig cloud** — default hosts from `@statsig/client-core` (`prodregistryv2.org`, `featureassets.org`, …).
 *    Use when the client is not pointed at the proxy.
 *
 * ## fetch vs nock
 * - `installStatsigFetchStub()` wraps `global.fetch` (fine when the SDK uses `fetch`).
 * - `installStatsigNock` / `installStatsigProxyNock` / `installStatsigSdkCloudNock` use **nock** (Node `http`/`https`);
 *   use when code paths bypass fetch or you want parity with `setupTests` + `disableNetConnect()`.
 *   Replies include **CORS** headers and an **OPTIONS** stub so jsdom’s `XMLHttpRequest` (used by some SDK paths)
 *   does not emit `Cross origin http://localhost forbidden` when the document origin differs from the request URL.
 *
 * `getOrCreatePersistedAnonymousUserId` / `unitTestRuntime` do not perform HTTP; they only affect user id resolution.
 *
 * **Cleanup:** returned functions call `nock.cleanAll()`, which removes **all** nock interceptors in the process
 * (including `setupTests` + {@link installPersistentLocalhostApiNocks} from `jestLocalhostApiNocks.ts`).
 * Prefer dedicated Jest 工程 / 不用默认 `setupTests`，或避免在同 worker 里与全局本地 API 桩混用。
 */

import nock from 'nock'
import {
  buildLocalStatsigInitializeResponse,
  type InitializeRequest,
} from 'test-utils/statsigLocalInitializeResponse'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/** Default Statsig JS client hosts (see `@statsig/client-core` NetworkDefault). */
const STATSIG_SDK_URL_MARKERS = [
  'prodregistryv2.org',
  'featureassets.org',
  'featuregates.org',
  'statsigcdn.com',
  'statsigapi.net',
] as const

/** JSON bodies + ACAO so jsdom XHR cross-origin checks pass (see `xhr-utils.js` `validCORSHeaders`). */
const STATSIG_MOCK_JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
} as const

/** Preflight for non-simple methods / headers; `Allow-Headers: *` is accepted by jsdom. */
const STATSIG_MOCK_PREFLIGHT_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': '*',
} as const

function registerStatsigNockCorsPreflightForOrigin(origin: string): void {
  nock(origin).persist().options(/.*/).reply(204, '', STATSIG_MOCK_PREFLIGHT_HEADERS)
}

/** 与真实客户端 `POST …/initialize` 同形请求体；响应由 `buildLocalStatsigInitializeResponse` 生成（与 backend 路由唯一真源一致）。 */
function defaultStatsigInitializeRequestForTests(): InitializeRequest {
  return {
    user: {
      userID: 'jest-statsig-bootstrap',
      customIDs: { address: '' },
      statsigEnvironment: { tier: 'development' },
    },
    hash: 'djb2',
    deltasResponseRequested: false,
  }
}

function statsigProxyInitializePayload() {
  return buildLocalStatsigInitializeResponse(defaultStatsigInitializeRequestForTests())
}

const DEFAULT_STATSIG_PROXY_ORIGINS = [
  'https://app.uniswap.org',
  /** Jest/jsdom 常见 `location` 无显式端口，请求落在 `http://localhost/v1/...` */
  'http://localhost',
  'http://127.0.0.1',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:4000',
  'http://127.0.0.1:4000',
] as const

function normalizeOrigin(origin: string): string {
  return origin.replace(/\/$/, '')
}

function collectProxyOrigins(extraOrigins: readonly string[] = []): string[] {
  const set = new Set<string>()
  for (const o of DEFAULT_STATSIG_PROXY_ORIGINS) {
    set.add(normalizeOrigin(o))
  }
  for (const o of extraOrigins) {
    const t = o.trim()
    if (t && /^https?:\/\//i.test(t)) {
      set.add(normalizeOrigin(t))
    }
  }
  const fromEnv = readReactAppEnvVar('REACT_APP_DOMAIN')?.trim()
  if (fromEnv && /^https?:\/\//i.test(fromEnv)) {
    set.add(normalizeOrigin(fromEnv))
  }
  return [...set]
}

/**
 * Nock **local** `/v1/statsig-proxy/*` on common Jest origins (matches `apps/web/src/setupProxy.js` → backend
 * `app.use('/v1/statsig-proxy', statsigRouter)`).
 */
function registerStatsigProxyInterceptors(extraOrigins: readonly string[] = []): void {
  for (const origin of collectProxyOrigins(extraOrigins)) {
    registerStatsigNockCorsPreflightForOrigin(origin)
    const initBody = statsigProxyInitializePayload()

    nock(origin).persist().post('/v1/statsig-proxy/initialize').reply(200, initBody, STATSIG_MOCK_JSON_HEADERS)

    nock(origin).persist().post('/v1/statsig-proxy/rgstr').reply(200, { success: true }, STATSIG_MOCK_JSON_HEADERS)

    nock(origin).persist().post('/v1/statsig-proxy/reload').reply(200, { success: true }, STATSIG_MOCK_JSON_HEADERS)

    // 勿匹配 `initialize` / `rgstr` / `reload`，避免与上文专用桩重复或覆盖错误顺序。
    nock(origin)
      .persist()
      .post(/\/v1\/statsig-proxy\/(?!initialize|rgstr|reload)(?:[^?#]*)/)
      .reply(200, { success: true }, STATSIG_MOCK_JSON_HEADERS)

    nock(origin)
      .persist()
      .get('/v1/statsig-proxy/sdk-config')
      .reply(200, { sdkKey: 'client-jest-bootstrap-only' }, STATSIG_MOCK_JSON_HEADERS)
    nock(origin).persist().get('/v1/statsig-proxy/health').reply(200, { status: 'ok' }, STATSIG_MOCK_JSON_HEADERS)
    nock(origin).persist().get('/v1/statsig-proxy/flags').reply(200, { flags: {} }, STATSIG_MOCK_JSON_HEADERS)
    nock(origin).persist().get(/\/v1\/statsig-proxy\//).reply(200, { ok: true }, STATSIG_MOCK_JSON_HEADERS)
  }
}

/** Nock default Statsig cloud API bases (POST/GET). */
function registerStatsigSdkCloudInterceptors(): void {
  const cloudOrigins = [
    'https://prodregistryv2.org',
    'https://featureassets.org',
    'https://featuregates.org',
    'https://api.statsigcdn.com',
  ] as const

  for (const origin of cloudOrigins) {
    registerStatsigNockCorsPreflightForOrigin(origin)
    nock(origin).persist().post(/.*/).reply(200, { success: true }, STATSIG_MOCK_JSON_HEADERS)
    nock(origin).persist().get(/.*/).reply(200, { has_updates: false }, STATSIG_MOCK_JSON_HEADERS)
  }
}

export type InstallStatsigNockOptions = {
  /** Default `true`. Intercept `/v1/statsig-proxy` on typical dev/test origins (+ `REACT_APP_DOMAIN` when absolute). */
  localProxy?: boolean
  /** Default `true`. Intercept Statsig cloud hosts (when SDK is not using the proxy). */
  statsigCloud?: boolean
  /** Extra full origins for proxy mocking, e.g. `readReactAppEnvVar('REACT_APP_BACKEND_BASE_URL')`. */
  extraProxyOrigins?: string[]
}

/**
 * For `installStatsigNock({ extraProxyOrigins: statsigNockExtraProxyOriginsFromEnv() })` when CI/local sets
 * `REACT_APP_BACKEND_BASE_URL` (absolute `http(s)://…`); returns `[]` if unset or invalid.
 */
export function statsigNockExtraProxyOriginsFromEnv(): string[] {
  const raw = readReactAppEnvVar('REACT_APP_BACKEND_BASE_URL')?.trim()
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return []
  }
  return [normalizeOrigin(raw)]
}

/**
 * Install selected nock interceptors; **`afterAll` / `afterEach` must call the returned function** (uses `nock.cleanAll()`).
 */
export function installStatsigNock(options?: InstallStatsigNockOptions): () => void {
  const { localProxy = true, statsigCloud = true, extraProxyOrigins = [] } = options ?? {}
  if (localProxy) {
    registerStatsigProxyInterceptors(extraProxyOrigins)
  }
  if (statsigCloud) {
    registerStatsigSdkCloudInterceptors()
  }
  return () => {
    nock.cleanAll()
  }
}

/** Proxy-only variant of {@link installStatsigNock}. */
export function installStatsigProxyNock(extraProxyOrigins?: string[]): () => void {
  registerStatsigProxyInterceptors(extraProxyOrigins ?? [])
  return () => {
    nock.cleanAll()
  }
}

/** Cloud-only variant of {@link installStatsigNock}. */
export function installStatsigSdkCloudNock(): () => void {
  registerStatsigSdkCloudInterceptors()
  return () => {
    nock.cleanAll()
  }
}

function isStatsigSdkRequestUrl(url: string): boolean {
  return STATSIG_SDK_URL_MARKERS.some((m) => url.includes(m))
}

function resolveRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input
  }
  if (input instanceof URL) {
    return input.href
  }
  return input.url
}

/**
 * Wrap `global.fetch`: URLs containing `/v1/statsig-proxy` (dev `setupProxy` → backend `statsig.ts`) or Statsig
 * cloud hosts get stubbed JSON; everything else uses the previous `fetch`.
 * @returns Restore previous `global.fetch` — call in `afterAll` / `afterEach`.
 */
export function installStatsigFetchStub(): () => void {
  const previous = global.fetch

  const stub: typeof fetch = async (input, init) => {
    const url = resolveRequestUrl(input)
    if (url.includes('/v1/statsig-proxy') || url.includes('/api/gating')) {
      const initPayload = statsigProxyInitializePayload()
      if (/\/(?:v1\/statsig-proxy|api\/gating)\/initialize\b/.test(url.split('?')[0])) {
        return new Response(JSON.stringify(initPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (isStatsigSdkRequestUrl(url)) {
      return new Response(JSON.stringify({ success: true, has_updates: false }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    if (typeof previous === 'function') {
      return previous.call(globalThis, input as RequestInfo, init as RequestInit)
    }
    throw new TypeError('fetch is not defined for non-Statsig URL')
  }

  global.fetch = stub

  return () => {
    global.fetch = previous
  }
}

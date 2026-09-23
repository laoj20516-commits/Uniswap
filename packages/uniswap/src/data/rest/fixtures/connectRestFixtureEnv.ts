/**
 * Runtime Connect REST fixtures（浏览器里用 `fetch` 读 JSON，替代走 `/v2` Connect 的 TanStack 分支）。
 * 与 `REACT_APP_CHART_PRICE_FIXTURE` 类似：用 env 切换数据源。
 *
 * ---------------------------------------------------------------------------
 * 重要：「generated」与「后端」分别是两条线，不要混在 `getConnectRestFixtureBaseUrl()` 里
 * ---------------------------------------------------------------------------
 *
 * 1) **生成期（Node，写磁盘）** — 与本文件里的 `REACT_APP_*` 无关
 *    - 脚本：`yarn workspace uniswap generate:connect-rest-fixtures`
 *    - 输出目录：`packages/uniswap/src/data/rest/fixtures/generated/*.json`
 *    - 脚本从哪拉数据：环境变量 **`CONNECT_REST_FIXTURE_BASE_URL`**（默认官方网关）。
 *      若要让 **generated 里的 Explore 等快照来自本机后端**，在仓库根执行生成命令前设置例如：
 *      `CONNECT_REST_FIXTURE_BASE_URL=http://127.0.0.1:4000`（路径需与 manifest 里 `/v2/...` 一致，且后端对该 GET 返回 Connect JSON）。
 *      Pools 另有 `CONNECT_REST_FIXTURE_POOLS_BASE_URL`，见 `scripts/generate-connect-rest-fixtures.mjs` 注释。
 *
 * 2) **运行期（浏览器，只认 HTTP URL）** — 本文件管的就是这段
 *    - 浏览器 **不能** 读 monorepo 里的 `packages/.../generated` 路径；必须通过 **HTTP** 拉 JSON。
 *    - 默认：`getConnectRestFixtureBaseUrl()` → **`${window.location.origin}/connect-rest-fixtures`**
 *      对应 **`apps/web/public/connect-rest-fixtures/`** 下的文件（需先把 `generated` 拷过去：
 *      `yarn workspace uniswap copy:connect-rest-fixtures-to-web`）。
 *    - 可选：`REACT_APP_CONNECT_REST_FIXTURE_BASE_URL` 指向任意可 GET 的静态目录（仍须是 URL，不是磁盘路径）。
 *
 * 3) **后端进程读 generated（又一回事）**
 *    - `backend/src/services/connectrpcFixtureDataSource.ts` 在 **Node 服务端** 读
 *      `packages/.../fixtures/generated`，用于后端自己「从 fixture 文件回 Connect」的逻辑。
 *    - 这与前端 `fetchConnectRestFixtureWrappedData` 从 **public URL** 读 JSON **不是同一条链路**。
 *
 * Read `REACT_APP_*` via **dynamic** `process.env[key]`（见下方 `const env`）。原因：`packages/uniswap` 的 Babel
 * `transform-inline-environment-variables` 会把 `process.env.REACT_APP_FOO` 在 Jest/Metro 里冻成编译期常量；
 * 方括号访问保持运行时。Webpack（apps/web）在构建时仍会注入可用的 `process.env`。
 *
 * ---------------------------------------------------------------------------
 * 与 `base.ts` 的 `ALL_NETWORKS_ARG`（本文件 re-export）
 * ---------------------------------------------------------------------------
 * - 启用 fixture 与 fixture base URL：仅本文件（`isConnectRestExploreFixtureActive`、`getConnectRestFixtureBaseUrl` 等）。
 * - `ALL_NETWORKS_ARG`：定义在 `data/rest/base.ts`，表示发给 Connect「/v2」的聚合 chainId 字面量；
 *   fixture 侧用它判断是否全链聚合、解析 `*.ALL_NETWORKS.json` 文件名，不替代上面的启用与 URL 逻辑。
 */

import { ALL_NETWORKS_ARG } from 'uniswap/src/data/rest/base'

/** Same literal as live Connect `chainId` for aggregated explore data; re-exported for fixture modules. */
export { ALL_NETWORKS_ARG }

const env = process.env as Record<string, string | undefined>

/** Dynamic key so Babel does not freeze this flag at compile time (see file header). */
const ENV_KEY_FIXTURE_CHAIN1_FOR_ALL = 'REACT_APP_CONNECT_REST_FIXTURE_USE_CHAIN1_FOR_ALL_NETWORKS'
/** Runtime source selector for Explore REST data. `backend` / `live` means skip fixture JSON and use Connect /v2. */
const ENV_KEY_EXPLORE_SOURCE = 'REACT_APP_CONNECT_REST_EXPLORE_SOURCE'

export function isConnectRestExploreFixtureEnabled(): boolean {
  const v = env.REACT_APP_CONNECT_REST_EXPLORE_FIXTURE
  return v === '1' || v === 'true'
}

/**
 * Force live backend mode for Explore REST (`/v2`) even if fixture flag is on.
 * Useful when local `generated`/public fixture snapshots are stale or broken.
 */
export function isConnectRestExploreForceBackendMode(): boolean {
  const raw = env[ENV_KEY_EXPLORE_SOURCE]
  const v = (raw ?? '').trim().toLowerCase()
  return v === 'backend' || v === 'live' || v === 'connectrpc'
}

/**
 * When true (opt-in), Explore/Protocol/TokenRankings fixture loads `*.chain1.json` instead of
 * `*.ALL_NETWORKS.json` for aggregated views — smaller file, faster local dev, but **not** full
 * multi-chain data. Default off: full `*.ALL_NETWORKS.json` is used when present.
 * 大文件解析策略见 `fetchConnectRestFixtureWrappedData.ts`（development 默认主线程 fetch，可选 Blob Worker）。
 */
export function isConnectRestFixtureUseChain1ForAllNetworks(): boolean {
  const v = env[ENV_KEY_FIXTURE_CHAIN1_FOR_ALL]
  return v === '1' || v === 'true'
}

/** Resolves which on-disk explore fixture chain snapshot to load (live RPC `chainId` unchanged elsewhere). */
export function resolveChainIdForExploreRestFixture(
  chainId: string | undefined,
): string | undefined {
  if (!isConnectRestFixtureUseChain1ForAllNetworks()) {
    return chainId
  }
  const id = (chainId ?? '1').toString()
  if (id === ALL_NETWORKS_ARG || id.toUpperCase() === 'ALL_NETWORKS') {
    return '1'
  }
  return chainId
}

/** True when `chainId` requests aggregated multi-chain explore data (same string as live RPC). */
export function isAggregatedAllNetworksExploreChainId(chainId: string | undefined): boolean {
  const id = (chainId ?? '').toString()
  return id === ALL_NETWORKS_ARG || id.toUpperCase() === 'ALL_NETWORKS'
}

/**
 * Serve explore fixtures whenever fixture mode is active (including `ALL_NETWORKS` when that JSON exists).
 * This allows frontend display to align with existing official-structure snapshots under
 * `apps/web/public/connect-rest-fixtures`.
 */
export function shouldServeExploreConnectRestFixtureForChainId(
  _chainId: string | undefined,
): boolean {
  if (!isConnectRestExploreFixtureActive()) {
    return false
  }
  return true
}

/**
 * `localhost` vs `127.0.0.1` are different origins; an explicit base using one while the app runs on the
 * other makes `fetch` succeed at HTTP level but the browser blocks reading the response (opaque / CORS),
 * leaving ExploreStats pending forever while smaller fixture JSON may still appear to work.
 */
function normalizeExplicitFixtureBaseForPageOrigin(explicitRaw: string): string {
  const explicit = explicitRaw.replace(/\/$/, '')
  if (typeof window === 'undefined' || !window.location?.origin) {
    return explicit
  }
  try {
    const explicitUrl = new URL(explicit.startsWith('http') ? explicit : `http://${explicit}`)
    const pageUrl = new URL(window.location.origin)
    const eh = explicitUrl.hostname
    const ph = pageUrl.hostname
    const loopback = (h: string): boolean => h === 'localhost' || h === '127.0.0.1'
    const mismatch = loopback(eh) && loopback(ph) && eh !== ph && explicitUrl.port === pageUrl.port
    if (mismatch) {
      return `${pageUrl.origin}${explicitUrl.pathname}`.replace(/\/$/, '')
    }
  } catch {
    /* ignore */
  }
  return explicit
}

/**
 * Base URL for fixture JSON (no trailing slash). Empty → fixture mode inactive (falls back to live /v2).
 * - Explicit: REACT_APP_CONNECT_REST_FIXTURE_BASE_URL (e.g. https://localhost:3000/connect-rest-fixtures)
 * - Browser default: `${window.location.origin}/connect-rest-fixtures`
 */
export function getConnectRestFixtureBaseUrl(): string {
  const explicit = env.REACT_APP_CONNECT_REST_FIXTURE_BASE_URL?.trim()
  if (explicit) {
    return normalizeExplicitFixtureBaseForPageOrigin(explicit)
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/connect-rest-fixtures`
  }
  return ''
}

/** True when env flag on and we have a URL to fetch from (browser or explicit base). */
export function isConnectRestExploreFixtureActive(): boolean {
  if (isConnectRestExploreForceBackendMode()) {
    return false
  }
  return isConnectRestExploreFixtureEnabled() && getConnectRestFixtureBaseUrl().length > 0
}

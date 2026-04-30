// Use local token list instead of external API
// When BACKEND_BASE_URL is set, fetch list from backend (GET /api/lists/default); otherwise use /web/… mirrors.

import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/**
 * 与 `packages/routing-api/lib/cron/cache-token-lists.ts` 中 `TOKEN_LISTS` 保持一致（单一事实来源在 routing-api；此处为前端镜像）。
 * 缓存目录布局见 `packages/routing-api/lib/cron/token-lists.ts/` 下各 host 路径。
 */
export const TOKEN_LIST_CRON_SOURCE_URLS = [
  'https://raw.githubusercontent.com/The-Blockchain-Association/sec-notice-list/master/ba-sec-list.json',
  'https://tokens.coingecko.com/uniswap/all.json',
  'https://gateway.ipfs.io/ipns/tokens.uniswap.org',
] as const

/**
 * 与 routing-api 缓存文件名一致，对应 `apps/web/public/web/` 下静态文件（可由后端 web 或 copy 脚本同步）。
 * 顺序：Uniswap 默认列表在前，与 `TOKEN_LIST_FETCH_URLS[0]` / 默认 TokenList 一致。
 */
export const LOCAL_WEB_TOKEN_LIST_PATHS: readonly string[] = [
  '/web/gateway.ipfs.io/ipns/tokens.uniswap.org/default.json',
  '/web/tokens.coingecko.com/uniswap/all.json',
  '/web/raw.githubusercontent.com/The-Blockchain-Association/sec-notice-list/master/ba-sec-list.json',
]

/** 与上述路径同源合并后 chainify 的产物：`backend` 下 `yarn build:tokenlist` → `src/web/tokenlist.json` → GET /api/lists/default */
const LOCAL_TOKEN_LIST_LEGACY = '/web/tokenlist.json'

/**
 * 为 true/1 时：Token List 只读 `public/web` 下镜像（{@link LOCAL_WEB_TOKEN_LIST_PATHS}），**不**请求
 * `GET /api/lists/default`。`REACT_APP_BACKEND_BASE_URL` 仍可给报价、GraphQL 代理等其它接口用。
 */
const useLocalTokenListsOnly =
  readReactAppEnvVar('REACT_APP_USE_LOCAL_TOKEN_LISTS') === 'true' ||
  readReactAppEnvVar('REACT_APP_USE_LOCAL_TOKEN_LISTS') === '1'

const reactBackendBase = readReactAppEnvVar('REACT_APP_BACKEND_BASE_URL')
let backendBase =
  typeof reactBackendBase !== 'undefined'
    ? reactBackendBase
    : typeof process.env.BACKEND_BASE_URL !== 'undefined'
      ? process.env.BACKEND_BASE_URL
      : ''

// 开发环境：若 backend 是 localhost，用相对路径 /api/lists/default，走 setupProxy 代理，避免 https 或跨域
const isDev = typeof process !== 'undefined' && process.env?.NODE_ENV === 'development'
function isLocalhostBase(base: string): boolean {
  if (!base || typeof base !== 'string') {
    return false
  }
  const trimmed = base.replace(/\/$/, '').toLowerCase()
  return (
    trimmed.startsWith('http://localhost') ||
    trimmed.startsWith('https://localhost') ||
    trimmed.startsWith('http://127.0.0.1') ||
    trimmed.startsWith('https://127.0.0.1')
  )
}
const useRelativeListUrl = isDev && backendBase && isLocalhostBase(backendBase)

// 非代理场景下若 backend 是 https localhost，改为 http，避免 ERR_SSL_PROTOCOL_ERROR
if (backendBase && !useRelativeListUrl && backendBase.toLowerCase().startsWith('https://') && isLocalhostBase(backendBase)) {
  backendBase = backendBase.replace(/^https:/i, 'http:')
}

const mergedListFromBackendUrl = useLocalTokenListsOnly
  ? null
  : useRelativeListUrl
    ? '/api/lists/default'
    : backendBase
      ? `${backendBase.replace(/\/$/, '')}/api/lists/default`
      : null

/**
 * 实际发起请求的列表 URL（无重复）。有后端时只拉合并后的 default；否则拉三份本地镜像（与 cron 源一一对应）。
 */
export const TOKEN_LIST_FETCH_URLS: string[] = mergedListFromBackendUrl
  ? [mergedListFromBackendUrl]
  : [...LOCAL_WEB_TOKEN_LIST_PATHS]

/**
 * Redux migration 9：保留的 `lists.byUrl` 键白名单（含历史 https、旧版单文件 `/web/tokenlist.json`、当前拉取 URL）。
 */
function buildInactiveListUrlWhitelist(): string[] {
  const fromCron = [...TOKEN_LIST_CRON_SOURCE_URLS]
  const locals = [...LOCAL_WEB_TOKEN_LIST_PATHS]
  const fetchUrls = [...TOKEN_LIST_FETCH_URLS]
  return [...new Set([...fetchUrls, ...fromCron, ...locals, LOCAL_TOKEN_LIST_LEGACY])]
}

export const DEFAULT_INACTIVE_LIST_URLS: string[] = buildInactiveListUrlWhitelist()

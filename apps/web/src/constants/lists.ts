// Use local token list instead of external API
// When BACKEND_BASE_URL is set, fetch list from backend (GET /api/lists/default); otherwise use /web/tokenlist.json
const LOCAL_TOKEN_LIST = '/web/tokenlist.json'

let backendBase =
  typeof process.env.REACT_APP_BACKEND_BASE_URL !== 'undefined'
    ? process.env.REACT_APP_BACKEND_BASE_URL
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

const listUrl = useRelativeListUrl
  ? '/api/lists/default'
  : backendBase
    ? `${backendBase.replace(/\/$/, '')}/api/lists/default`
    : LOCAL_TOKEN_LIST

export const DEFAULT_INACTIVE_LIST_URLS: string[] = [listUrl]

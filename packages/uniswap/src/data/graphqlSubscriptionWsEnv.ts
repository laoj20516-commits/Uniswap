/**
 * graphql-ws 解析用的 backend base / port 读取。
 *
 * 使用 `process.env[动态键]`，避免 `packages/uniswap` Babel 链里的
 * `transform-inline-environment-variables` 在 Jest/Metro 编译期把 `process.env.REACT_APP_*`
 * 钉死（见 `connectRestFixtureEnv.ts` 文件头说明）；否则单测无法验证相对 GraphQL + BACKEND 回退。
 */

const K_REACT_BACKEND_BASE = 'REACT_APP_BACKEND_BASE_URL'
const K_BACKEND_BASE = 'BACKEND_BASE_URL'
const K_REACT_BACKEND_PORT = 'REACT_APP_BACKEND_PORT'

function envRecord(): Record<string, string | undefined> | undefined {
  if (typeof process === 'undefined') {
    return undefined
  }
  return process.env as Record<string, string | undefined>
}

/** 与 `links.ts` 中 `REACT_APP_BACKEND_BASE_URL || BACKEND_BASE_URL` 语义一致 */
export function getBackendBaseUrlForGraphqlSubscriptionWs(): string {
  const env = envRecord()
  if (!env) {
    return ''
  }
  const v = env[K_REACT_BACKEND_BASE] || env[K_BACKEND_BASE]
  return typeof v === 'string' ? v : ''
}

/** 与 `links.ts` 中 `REACT_APP_BACKEND_PORT || '4000'` 语义一致（空串视为未设置） */
export function getBackendPortForGraphqlSubscriptionWs(): string {
  const env = envRecord()
  if (!env) {
    return '4000'
  }
  const raw = env[K_REACT_BACKEND_PORT]
  if (typeof raw !== 'string' || raw.trim() === '') {
    return '4000'
  }
  return raw.trim()
}

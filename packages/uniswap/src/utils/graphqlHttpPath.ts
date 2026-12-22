/**
 * GraphQL HTTP + WS mount path（与后端 `BACKEND_GRAPHQL_PATH`、apps/web setupProxy 对齐）。
 *
 * - 浏览器 bundle：优先 `REACT_APP_BACKEND_GRAPHQL_PATH`（CRA 注入）。
 * - 与根目录 `.env` 共用时可设 `BACKEND_GRAPHQL_PATH`（Node / 部分工具链会注入）。
 */

export const DEFAULT_GRAPHQL_HTTP_MOUNT_PATH = '/v1/graphql'

function normalizeGraphqlHttpMountPath(raw: string | undefined): string {
  if (raw === undefined) {
    return DEFAULT_GRAPHQL_HTTP_MOUNT_PATH
  }
  let p = raw.trim()
  if (p === '') {
    return DEFAULT_GRAPHQL_HTTP_MOUNT_PATH
  }
  if (!p.startsWith('/')) {
    p = `/${p}`
  }
  p = p.replace(/\/+$/, '')
  if (p === '' || p === '/') {
    return DEFAULT_GRAPHQL_HTTP_MOUNT_PATH
  }
  return p
}

/** 动态键名，避免 `transform-inline-environment-variables` 把 `process.env.REACT_APP_*` 内联成构建期常量 */
const ENV_KEY_REACT_GRAPHQL_PATH = 'REACT_APP_BACKEND_GRAPHQL_PATH'
const ENV_KEY_BACKEND_GRAPHQL_PATH = 'BACKEND_GRAPHQL_PATH'

/**
 * 前端 Apollo / graphql-ws 使用的路径段；默认 `/v1/graphql`。
 */
function pickNonEmptyEnv(
  e: Record<string, string | undefined>,
  ...keys: string[]
): string | undefined {
  for (const k of keys) {
    const v = e[k]
    if (v !== undefined && String(v).trim() !== '') {
      return v
    }
  }
  return undefined
}

export function getGraphqlHttpMountPath(): string {
  if (typeof process === 'undefined' || !process.env) {
    return normalizeGraphqlHttpMountPath(undefined)
  }
  const raw = pickNonEmptyEnv(process.env, ENV_KEY_REACT_GRAPHQL_PATH, ENV_KEY_BACKEND_GRAPHQL_PATH)
  return normalizeGraphqlHttpMountPath(raw)
}

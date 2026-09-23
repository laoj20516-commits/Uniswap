/**
 * GraphQL HTTP + WS mount path（与后端 `BACKEND_GRAPHQL_PATH`、apps/web `setupProxy` 对齐）。
 *
 * - 浏览器 bundle：优先 `REACT_APP_BACKEND_GRAPHQL_PATH`（CRA 注入）。
 * - 与根目录 `.env` 共用时可设 `BACKEND_GRAPHQL_PATH`（Node / 部分工具链会注入）。
 */
import { trimmedNonEmptyOrUndefined } from 'utilities/src/primitives/string'

export const DEFAULT_GRAPHQL_HTTP_MOUNT_PATH = '/v1/graphql'

/** 动态键名，避免 `transform-inline-environment-variables` 把 `process.env.REACT_APP_*` 内联成构建期常量 */
const ENV_KEY_REACT_GRAPHQL_PATH = 'REACT_APP_BACKEND_GRAPHQL_PATH'
const ENV_KEY_BACKEND_GRAPHQL_PATH = 'BACKEND_GRAPHQL_PATH'

function pickNonEmptyEnv(
  e: Record<string, string | undefined>,
  ...keys: string[]
): string | undefined {
  for (const k of keys) {
    const v = e[k]
    const t = trimmedNonEmptyOrUndefined(v)
    if (t !== undefined) {
      return t
    }
  }
  return undefined
}

export function normalizeGraphqlHttpMountPath(raw: string | undefined): string {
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

/**
 * 与 `getGraphqlHttpMountPath` 相同逻辑，便于 Node（setupProxy）注入自定义 `env` 做测试。
 */
export function getGraphqlHttpMountPathFromEnv(env: Record<string, string | undefined>): string {
  const raw = pickNonEmptyEnv(env, ENV_KEY_REACT_GRAPHQL_PATH, ENV_KEY_BACKEND_GRAPHQL_PATH)
  return normalizeGraphqlHttpMountPath(raw)
}

/**
 * 前端 Apollo / graphql-ws 使用的路径段；默认 `/v1/graphql`。
 */
export function getGraphqlHttpMountPath(): string {
  const processRef = (
    globalThis as typeof globalThis & { process?: { env?: Record<string, string | undefined> } }
  ).process
  if (processRef === undefined || !processRef.env) {
    return normalizeGraphqlHttpMountPath(undefined)
  }
  return getGraphqlHttpMountPathFromEnv(processRef.env)
}

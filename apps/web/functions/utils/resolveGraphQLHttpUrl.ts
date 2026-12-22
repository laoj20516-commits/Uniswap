import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

/**
 * Cloudflare Pages / Worker 内解析 GraphQL HTTP(S) 绝对 URL（供 `fetch` / Apollo `HttpLink` 使用）。
 *
 * 优先级：`GRAPHQL_URL_OVERRIDE` → `REACT_APP_GRAPHQL_URL` → `REACT_APP_AWS_API_ENDPOINT` →
 * `REACT_APP_UNISWAP_BASE_API_URL` + GraphQL 挂载路径 → 相对路径 + `origin`（路径见 `graphqlPathSuffix`）。
 *
 * 不再隐式回退 `http://localhost:4000`：缺少配置且无法从 `origin` 拼出绝对 URL 时返回 `null`，避免 Worker 误连本机。
 *
 * @param origin 当前请求的 origin（如 `https://app.uniswap.org`）；相对 `REACT_APP_GRAPHQL_URL` 或默认路径拼绝对 URL 时需要。
 * @returns 无法解析时 `null`（例如相对路径但未提供 `origin`，或无任何相关 env）
 */
const DEFAULT_GRAPHQL_PATH = '/v1/graphql'

function graphqlPathSuffix(): string {
  const raw = readReactAppEnvVar('REACT_APP_BACKEND_GRAPHQL_PATH') ?? process.env.BACKEND_GRAPHQL_PATH
  if (raw === undefined || String(raw).trim() === '') {
    return DEFAULT_GRAPHQL_PATH
  }
  let p = String(raw).trim()
  if (!p.startsWith('/')) {
    p = `/${p}`
  }
  p = p.replace(/\/+$/, '')
  if (p === '' || p === '/') {
    return DEFAULT_GRAPHQL_PATH
  }
  return p
}

export function resolveGraphQLHttpUrl(origin?: string): string | null {
  const trim = (v: string | undefined) => v?.trim() || ''
  const gqlPath = graphqlPathSuffix()

  const override = trim(process.env.GRAPHQL_URL_OVERRIDE)
  if (override) {
    return override
  }

  const reactGraphql = trim(readReactAppEnvVar('REACT_APP_GRAPHQL_URL'))
  if (reactGraphql) {
    if (reactGraphql.startsWith('http://') || reactGraphql.startsWith('https://')) {
      return reactGraphql
    }
    if (reactGraphql.startsWith('/') && origin) {
      try {
        return new URL(reactGraphql, origin).toString()
      } catch {
        return null
      }
    }
    return null
  }

  const aws = trim(readReactAppEnvVar('REACT_APP_AWS_API_ENDPOINT'))
  if (aws) {
    return aws
  }

  const base = trim(readReactAppEnvVar('REACT_APP_UNISWAP_BASE_API_URL'))
  if (base) {
    return `${base.replace(/\/$/, '')}${gqlPath}`
  }

  if (origin) {
    try {
      return new URL(gqlPath, origin).toString()
    } catch {
      return null
    }
  }

  return null
}

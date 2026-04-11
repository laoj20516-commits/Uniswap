/**
 * Cloudflare Pages / Worker 内解析 GraphQL HTTP(S) 绝对 URL（供 `fetch` / Apollo `HttpLink` 使用）。
 *
 * 优先级：`GRAPHQL_URL_OVERRIDE` → `REACT_APP_GRAPHQL_URL` → `REACT_APP_AWS_API_ENDPOINT` →
 * `REACT_APP_UNISWAP_BASE_API_URL` + `/v1/graphql` → 相对 `/v1/graphql` + `origin` → 本地回退。
 *
 * @param origin 当前请求的 origin（如 `https://app.uniswap.org`）；相对 `REACT_APP_GRAPHQL_URL` 或默认路径拼绝对 URL 时需要。
 * @returns 无法解析时 `null`（例如相对路径但未提供 `origin`）
 */
export function resolveGraphQLHttpUrl(origin?: string): string | null {
  const trim = (v: string | undefined) => v?.trim() || ''

  const override = trim(process.env.GRAPHQL_URL_OVERRIDE)
  if (override) {
    return override
  }

  const reactGraphql = trim(process.env.REACT_APP_GRAPHQL_URL)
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

  const aws = trim(process.env.REACT_APP_AWS_API_ENDPOINT)
  if (aws) {
    return aws
  }

  const base = trim(process.env.REACT_APP_UNISWAP_BASE_API_URL)
  if (base) {
    return `${base.replace(/\/$/, '')}/v1/graphql`
  }

  if (origin) {
    try {
      return new URL('/v1/graphql', origin).toString()
    } catch {
      return null
    }
  }

  return 'http://localhost:4000/v1/graphql'
}

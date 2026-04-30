/**
 * Backend GraphQL HTTP + WebSocket mount path — single source of truth.
 * Must stay aligned with apps/web setupProxy and Apollo client base URL.
 *
 * Optional override: `BACKEND_GRAPHQL_PATH` (e.g. `/v1/graphql`).
 */

export const DEFAULT_BACKEND_GRAPHQL_HTTP_PATH = '/v1/graphql'

function normalizeBackendGraphqlMountPath(raw: string | undefined): string {
  if (raw === undefined) {
    return DEFAULT_BACKEND_GRAPHQL_HTTP_PATH
  }
  let p = raw.trim()
  if (p === '') {
    return DEFAULT_BACKEND_GRAPHQL_HTTP_PATH
  }
  if (!p.startsWith('/')) {
    p = `/${p}`
  }
  p = p.replace(/\/+$/, '')
  if (p === '' || p === '/') {
    return DEFAULT_BACKEND_GRAPHQL_HTTP_PATH
  }
  return p
}

/**
 * Path for `app.use`, Apollo middleware matching, and `WebSocketServer({ path })`.
 * Read once per call so tests can set `process.env.BACKEND_GRAPHQL_PATH` in `beforeEach`.
 */
export function getBackendGraphQLHttpPath(): string {
  return normalizeBackendGraphqlMountPath(process.env.BACKEND_GRAPHQL_PATH)
}

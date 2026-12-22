import { getGraphqlHttpMountPathFromEnv } from 'utilities/src/format/graphqlHttpMountPath'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

const DEFAULT_BACKEND_GRAPHQL_HTTP_PATH = '/v1/graphql'

function trimEnv(value: string | undefined): string {
  return value?.trim() || ''
}

function readReactAppEnvTrimmed(key: string): string {
  return trimEnv(readReactAppEnvVar(key))
}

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

function getBackendGraphQLHttpPath(): string {
  return normalizeBackendGraphqlMountPath(
    trimEnv(process.env.BACKEND_GRAPHQL_PATH) || readReactAppEnvTrimmed('REACT_APP_BACKEND_GRAPHQL_PATH') || undefined,
  )
}

function resolveBackendPort(defaultPort = 4000): number {
  const raw = trimEnv(process.env.BACKEND_PORT)
  if (!raw) {
    return defaultPort
  }
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) ? n : defaultPort
}

function resolveAbsoluteGraphqlUrl(candidate: string, origin?: string): string | null {
  if (candidate.startsWith('http://') || candidate.startsWith('https://')) {
    return candidate
  }
  if (candidate.startsWith('/') && origin) {
    try {
      return new URL(candidate, origin).toString()
    } catch {
      return null
    }
  }
  return null
}

function appendGraphqlMountPath(baseUrl: string, mountPath: string): string {
  const base = baseUrl.replace(/\/+$/, '')
  const path = mountPath.startsWith('/') ? mountPath : `/${mountPath}`
  if (base.endsWith(path)) {
    return base
  }
  return `${base}${path}`
}

/** True when `origin` targets the Node backend directly (not CRA / Pages proxy on :3000). */
export function isDirectBackendGraphqlOrigin(origin: string, backendPort = resolveBackendPort()): boolean {
  try {
    const url = new URL(origin)
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
      return false
    }
    const port = url.port ? Number.parseInt(url.port, 10) : backendPort
    return Number.isFinite(port) && port === backendPort
  } catch {
    return false
  }
}

/**
 * Resolve GraphQL HTTP URL for Apollo / diagnostics (Pages Functions + Jest).
 * Worker-safe: no Node backend `config/env` or logger imports.
 */
export function resolveGraphQLHttpUrl(origin?: string): string | null {
  if (origin && isDirectBackendGraphqlOrigin(origin)) {
    return `${origin.replace(/\/$/, '')}${getBackendGraphQLHttpPath()}`
  }

  const gqlPath = getGraphqlHttpMountPathFromEnv(process.env)

  const reactOverride = readReactAppEnvTrimmed('REACT_APP_GRAPHQL_URL_OVERRIDE')
  if (reactOverride) {
    const resolved = resolveAbsoluteGraphqlUrl(reactOverride, origin)
    if (resolved) {
      return resolved
    }
  }

  const override = trimEnv(process.env.GRAPHQL_URL_OVERRIDE)
  if (override) {
    const resolved = resolveAbsoluteGraphqlUrl(override, origin)
    if (resolved) {
      return resolved
    }
    return override
  }

  const reactGraphql = readReactAppEnvTrimmed('REACT_APP_GRAPHQL_URL')
  if (reactGraphql) {
    return resolveAbsoluteGraphqlUrl(reactGraphql, origin)
  }

  const aws = readReactAppEnvTrimmed('REACT_APP_AWS_API_ENDPOINT')
  if (aws) {
    return aws
  }

  const uniswapBase = readReactAppEnvTrimmed('REACT_APP_UNISWAP_BASE_API_URL')
  if (uniswapBase) {
    return appendGraphqlMountPath(uniswapBase, gqlPath)
  }

  const backendBase =
    readReactAppEnvTrimmed('REACT_APP_BACKEND_BASE_URL') ||
    trimEnv(process.env.BACKEND_BASE_URL) ||
    trimEnv(process.env.BACKEND_ORIGIN)
  if (backendBase) {
    return appendGraphqlMountPath(backendBase, gqlPath)
  }

  if (origin) {
    try {
      return new URL(gqlPath, origin).toString()
    } catch {
      return null
    }
  }

  const port = resolveBackendPort()
  return `http://127.0.0.1:${port}${getBackendGraphQLHttpPath()}`
}

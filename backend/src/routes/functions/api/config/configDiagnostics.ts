/**
 * Config diagnostics shared by Cloudflare Pages (`apps/web/functions/api/config/diagnostics`)
 * and the Node backend functions router (Playwright E2E / local dev without wrangler).
 */

import { config } from '../../../../config/env.js'
import { getBackendGraphQLHttpPath } from '../../../../graphql/graphqlHttpPath.js'
import { readReactAppEnvTrimmed } from '../../../../utils/reactAppEnv.js'
import { getGraphqlHttpMountPathFromEnv } from 'utilities/src/format/graphqlHttpMountPath.js'

const REVALIDATE_TIMEOUT_MS = 10_000
const MINIMAL_PING_QUERY = `query RevalidateConfigPing { __typename }`

export type ConfigDiagnostics = {
  nodeEnv: string
  graphqlEndpointConfigured: boolean
  flags: {
    GRAPHQL_URL_OVERRIDE: boolean
    REACT_APP_GRAPHQL_URL: boolean
    REACT_APP_AWS_API_ENDPOINT: boolean
    REACT_APP_UNISWAP_BASE_API_URL: boolean
  }
}

export function exportConfigDiagnostics(): ConfigDiagnostics {
  return {
    nodeEnv: config.NODE_ENV || 'development',
    graphqlEndpointConfigured: Boolean(
      readReactAppEnvTrimmed('GRAPHQL_URL_OVERRIDE') ||
        readReactAppEnvTrimmed('REACT_APP_GRAPHQL_URL') ||
        readReactAppEnvTrimmed('REACT_APP_AWS_API_ENDPOINT') ||
        readReactAppEnvTrimmed('REACT_APP_UNISWAP_BASE_API_URL') ||
        readReactAppEnvTrimmed('REACT_APP_BACKEND_BASE_URL') ||
        readReactAppEnvTrimmed('BACKEND_BASE_URL'),
    ),
    flags: {
      GRAPHQL_URL_OVERRIDE: Boolean(readReactAppEnvTrimmed('GRAPHQL_URL_OVERRIDE')),
      REACT_APP_GRAPHQL_URL: Boolean(readReactAppEnvTrimmed('REACT_APP_GRAPHQL_URL')),
      REACT_APP_AWS_API_ENDPOINT: Boolean(readReactAppEnvTrimmed('REACT_APP_AWS_API_ENDPOINT')),
      REACT_APP_UNISWAP_BASE_API_URL: Boolean(readReactAppEnvTrimmed('REACT_APP_UNISWAP_BASE_API_URL')),
    },
  }
}

export type RevalidateResult = {
  ok: boolean
  checkedAt: string
  message?: string
  endpoint?: string
  statusCode?: number
  latencyMs?: number
  graphqlErrors?: string[]
}

function trimEnv(value: string | undefined): string {
  return value?.trim() || ''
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

/** True when `origin` targets the Node backend directly (not CRA setupProxy on :3000). */
export function isDirectBackendGraphqlOrigin(origin: string, backendPort = config.BACKEND_PORT || 4000): boolean {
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

/** Resolve GraphQL HTTP URL for diagnostics ping (aligned with apps/web/functions/utils/resolveGraphQLHttpUrl). */
export function resolveGraphQLHttpUrl(origin?: string): string | null {
  if (origin && isDirectBackendGraphqlOrigin(origin)) {
    return `${origin.replace(/\/$/, '')}${getBackendGraphQLHttpPath()}`
  }

  const gqlPath = getGraphqlHttpMountPathFromEnv(process.env)

  const reactOverride = trimEnv(readReactAppEnvTrimmed('REACT_APP_GRAPHQL_URL_OVERRIDE'))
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

  const reactGraphql = trimEnv(readReactAppEnvTrimmed('REACT_APP_GRAPHQL_URL'))
  if (reactGraphql) {
    return resolveAbsoluteGraphqlUrl(reactGraphql, origin)
  }

  const aws = trimEnv(readReactAppEnvTrimmed('REACT_APP_AWS_API_ENDPOINT'))
  if (aws) {
    return aws
  }

  const uniswapBase = trimEnv(readReactAppEnvTrimmed('REACT_APP_UNISWAP_BASE_API_URL'))
  if (uniswapBase) {
    return appendGraphqlMountPath(uniswapBase, gqlPath)
  }

  const backendBase =
    trimEnv(readReactAppEnvTrimmed('REACT_APP_BACKEND_BASE_URL')) ||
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

  // Same-process backend fallback (Playwright E2E / local Node).
  const port = config.BACKEND_PORT || 4000
  return `http://127.0.0.1:${port}${getBackendGraphQLHttpPath()}`
}

export async function revalidateConfig(options?: { origin?: string }): Promise<RevalidateResult> {
  const checkedAt = new Date().toISOString()
  const endpoint = resolveGraphQLHttpUrl(options?.origin)

  if (!endpoint) {
    return {
      ok: false,
      checkedAt,
      message:
        'Cannot resolve GraphQL URL: set GRAPHQL_URL_OVERRIDE or REACT_APP_GRAPHQL_URL (absolute), or pass a request origin for relative paths.',
    }
  }

  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REVALIDATE_TIMEOUT_MS)

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Origin: options?.origin || 'https://app.uniswap.org',
        'User-Agent': 'Mozilla/5.0 (compatible; UniswapConfigRevalidate/1.0; +https://uniswap.org)',
      },
      body: JSON.stringify({ query: MINIMAL_PING_QUERY }),
      signal: controller.signal,
    })

    const latencyMs = Date.now() - started
    const statusCode = res.status
    const text = await res.text()

    type GraphqlPingJson = {
      data?: { __typename?: string }
      errors?: Array<{ message?: string }>
    }

    let json: GraphqlPingJson | null = null
    try {
      json = JSON.parse(text) as GraphqlPingJson
    } catch {
      return {
        ok: false,
        checkedAt,
        endpoint,
        statusCode,
        latencyMs,
        message: 'Response is not JSON (GraphQL endpoint may be wrong or returning HTML error page).',
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        checkedAt,
        endpoint,
        statusCode,
        latencyMs,
        message: `HTTP ${statusCode}`,
        graphqlErrors: json?.errors?.map((e) => e.message ?? 'unknown').filter(Boolean),
      }
    }

    if (json?.errors?.length) {
      return {
        ok: false,
        checkedAt,
        endpoint,
        statusCode,
        latencyMs,
        message: 'GraphQL returned errors',
        graphqlErrors: json.errors.map((e) => e.message ?? 'unknown'),
      }
    }

    if (json?.data?.__typename !== 'Query') {
      return {
        ok: false,
        checkedAt,
        endpoint,
        statusCode,
        latencyMs,
        message: `Unexpected data shape: expected data.__typename === "Query", got ${JSON.stringify(json?.data)}`,
      }
    }

    return {
      ok: true,
      checkedAt,
      endpoint,
      statusCode,
      latencyMs,
      message: 'GraphQL ping succeeded',
    }
  } catch (e) {
    const latencyMs = Date.now() - started
    const aborted = e instanceof Error && e.name === 'AbortError'
    return {
      ok: false,
      checkedAt,
      endpoint,
      latencyMs,
      message: aborted
        ? `Request aborted after ${REVALIDATE_TIMEOUT_MS}ms`
        : e instanceof Error
          ? e.message
          : String(e),
    }
  } finally {
    clearTimeout(timer)
  }
}

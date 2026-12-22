/**
 * Config diagnostics for Cloudflare Pages Functions (Worker-safe).
 * Node backend keeps `backend/.../configDiagnostics.ts` for Express; keep behaviors aligned.
 */

import { resolveGraphQLHttpUrl } from '../../../utils/resolveGraphQLHttpUrl'
import { readProcessEnvVar } from 'utilities/src/environment'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

const REVALIDATE_TIMEOUT_MS = 10_000
const MINIMAL_PING_QUERY = `query RevalidateConfigPing { __typename }`

function trimEnv(value: string | undefined): string {
  return value?.trim() || ''
}

function readReactAppEnvTrimmed(key: string): string {
  return trimEnv(readReactAppEnvVar(key))
}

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
    nodeEnv: trimEnv(readProcessEnvVar('NODE_ENV')) || 'development',
    graphqlEndpointConfigured: Boolean(
      readReactAppEnvTrimmed('GRAPHQL_URL_OVERRIDE') ||
        trimEnv(process.env.GRAPHQL_URL_OVERRIDE) ||
        readReactAppEnvTrimmed('REACT_APP_GRAPHQL_URL') ||
        readReactAppEnvTrimmed('REACT_APP_AWS_API_ENDPOINT') ||
        readReactAppEnvTrimmed('REACT_APP_UNISWAP_BASE_API_URL') ||
        readReactAppEnvTrimmed('REACT_APP_BACKEND_BASE_URL') ||
        trimEnv(process.env.BACKEND_BASE_URL),
    ),
    flags: {
      GRAPHQL_URL_OVERRIDE: Boolean(
        readReactAppEnvTrimmed('GRAPHQL_URL_OVERRIDE') || trimEnv(process.env.GRAPHQL_URL_OVERRIDE),
      ),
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

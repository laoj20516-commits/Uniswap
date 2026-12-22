/**
 * Local config diagnostics for Cloudflare Pages functions.
 * (Monorepo 无 `uniswap/src/config`；避免引用不存在模块。)
 */

import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { resolveGraphQLHttpUrl } from '../../../utils/resolveGraphQLHttpUrl'

export { resolveGraphQLHttpUrl }

const REVALIDATE_TIMEOUT_MS = 10_000

const MINIMAL_PING_QUERY = `query RevalidateConfigPing { __typename }`

export type ConfigDiagnostics = {
  nodeEnv: string
  graphqlEndpointConfigured: boolean
  /** 仅标识是否设置了常见 GraphQL 相关变量，不输出具体 URL（避免泄露内网地址到日志栈） */
  flags: {
    GRAPHQL_URL_OVERRIDE: boolean
    REACT_APP_GRAPHQL_URL: boolean
    REACT_APP_AWS_API_ENDPOINT: boolean
    REACT_APP_UNISWAP_BASE_API_URL: boolean
  }
}

export function exportConfigDiagnostics(): ConfigDiagnostics {
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    graphqlEndpointConfigured: Boolean(
      process.env.GRAPHQL_URL_OVERRIDE?.trim() ||
        readReactAppEnvVar('REACT_APP_GRAPHQL_URL')?.trim() ||
        readReactAppEnvVar('REACT_APP_AWS_API_ENDPOINT')?.trim() ||
        readReactAppEnvVar('REACT_APP_UNISWAP_BASE_API_URL')?.trim(),
    ),
    flags: {
      GRAPHQL_URL_OVERRIDE: Boolean(process.env.GRAPHQL_URL_OVERRIDE?.trim()),
      REACT_APP_GRAPHQL_URL: Boolean(readReactAppEnvVar('REACT_APP_GRAPHQL_URL')?.trim()),
      REACT_APP_AWS_API_ENDPOINT: Boolean(readReactAppEnvVar('REACT_APP_AWS_API_ENDPOINT')?.trim()),
      REACT_APP_UNISWAP_BASE_API_URL: Boolean(readReactAppEnvVar('REACT_APP_UNISWAP_BASE_API_URL')?.trim()),
    },
  }
}

export type RevalidateResult = {
  ok: boolean
  checkedAt: string
  message?: string
  /** 实际请求的 GraphQL URL（诊断接口受访问控制，仅内部使用） */
  endpoint?: string
  statusCode?: number
  latencyMs?: number
  graphqlErrors?: string[]
}

/**
 * 对 GraphQL 端点发起最小 POST（`query { __typename }`），验证后端可达且返回合法 JSON。
 * 不依赖具体业务字段，一般不会被 introspection 关闭策略误伤。
 */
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
        'User-Agent':
          'Mozilla/5.0 (compatible; UniswapConfigRevalidate/1.0; +https://uniswap.org)',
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

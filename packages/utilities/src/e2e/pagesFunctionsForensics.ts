import type { E2eJsonObject } from 'utilities/src/e2e/types'

/** Stable E2E issue codes for Cloudflare Pages functions (proxy + meta + OG + diagnostics). */
export const PagesFunctionsE2eIssueCode = {
  ProxyCompleted: 'PAGES_PROXY_COMPLETED',
  ProxyFailed: 'PAGES_PROXY_FAILED',
  ProxySlow: 'PAGES_PROXY_SLOW',
  MetaCompleted: 'CF_META_COMPLETED',
  MetaFailed: 'CF_META_FAILED',
  MetaSkipped: 'CF_META_SKIPPED',
  OgImageCompleted: 'CF_OG_IMAGE_COMPLETED',
  OgImageEmpty: 'CF_OG_IMAGE_EMPTY',
  OgImageFailed: 'CF_OG_IMAGE_FAILED',
  ConfigDiagnosticsCompleted: 'CF_CONFIG_DIAG_COMPLETED',
  ConfigDiagnosticsFailed: 'CF_CONFIG_DIAG_FAILED',
} as const

export type PagesFunctionsE2eIssueCode =
  (typeof PagesFunctionsE2eIssueCode)[keyof typeof PagesFunctionsE2eIssueCode]

export const PAGES_FUNCTIONS_E2E_ISSUE_CODES: ReadonlySet<string> = new Set(
  Object.values(PagesFunctionsE2eIssueCode),
)

/** Response headers written by Pages proxy so browser/forensics can correlate hops. */
export const E2E_PROXY_DURATION_MS_HEADER = 'x-e2e-proxy-duration-ms'
export const E2E_PROXY_ROUTE_HEADER = 'x-e2e-proxy-route'
export const E2E_PROXY_BACKEND_ORIGIN_HEADER = 'x-e2e-proxy-backend-origin'

/** Proxy latency above this marks PAGES_PROXY_SLOW (still returns the upstream response). */
export const PAGES_PROXY_SLOW_THRESHOLD_MS = 5_000

export function isPagesFunctionsE2eRuntime(
  env: Record<string, string | undefined> = typeof process !== 'undefined' ? process.env : {},
): boolean {
  return (
    env.PLAYWRIGHT_E2E === '1' ||
    env.PLAYWRIGHT_E2E === 'true' ||
    env.IS_E2E_TEST === 'true' ||
    env.REACT_APP_PLAYWRIGHT_E2E === '1' ||
    Boolean(env.PLAYWRIGHT_RUN_DIR?.trim())
  )
}

export function buildPagesProxyE2eContext(input: {
  pathname: string
  method: string
  statusCode?: number
  latencyMs?: number
  backendOrigin?: string
  requestId?: string
  errorMessage?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    surface: 'pages_proxy',
    pathname: input.pathname,
    method: input.method,
    ...(input.statusCode !== undefined ? { statusCode: input.statusCode } : {}),
    ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    ...(input.backendOrigin ? { backendOrigin: input.backendOrigin } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildPagesMetaE2eContext(input: {
  kind: 'token' | 'pool' | 'default'
  pathname: string
  chain?: string
  address?: string
  hasMetaData?: boolean
  latencyMs?: number
  requestId?: string
  errorMessage?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    surface: 'cf_meta',
    kind: input.kind,
    pathname: input.pathname,
    ...(input.chain ? { chain: input.chain } : {}),
    ...(input.address ? { address: input.address } : {}),
    ...(input.hasMetaData !== undefined ? { hasMetaData: input.hasMetaData } : {}),
    ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(input.extra ?? {}),
  }
}

export function buildPagesOgImageE2eContext(input: {
  kind: 'token' | 'pool'
  pathname: string
  chain?: string
  address?: string
  statusCode?: number
  latencyMs?: number
  requestId?: string
  errorMessage?: string
  extra?: E2eJsonObject
}): E2eJsonObject {
  return {
    surface: 'cf_og_image',
    kind: input.kind,
    pathname: input.pathname,
    ...(input.chain ? { chain: input.chain } : {}),
    ...(input.address ? { address: input.address } : {}),
    ...(input.statusCode !== undefined ? { statusCode: input.statusCode } : {}),
    ...(input.latencyMs !== undefined ? { latencyMs: input.latencyMs } : {}),
    ...(input.requestId ? { requestId: input.requestId } : {}),
    ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
    ...(input.extra ?? {}),
  }
}

export function resolvePagesProxyIssueCode(input: {
  ok: boolean
  latencyMs: number
  statusCode?: number
}): PagesFunctionsE2eIssueCode {
  if (!input.ok || (input.statusCode !== undefined && input.statusCode >= 500)) {
    return PagesFunctionsE2eIssueCode.ProxyFailed
  }
  if (input.latencyMs >= PAGES_PROXY_SLOW_THRESHOLD_MS) {
    return PagesFunctionsE2eIssueCode.ProxySlow
  }
  return PagesFunctionsE2eIssueCode.ProxyCompleted
}

export function pagesFunctionsDiagnosticSource(
  surface: 'proxy' | 'meta' | 'og_image' | 'config_diagnostics',
  phase: 'completed' | 'failed' | 'slow' | 'empty' | 'skipped',
): string {
  return `pages.${surface}.${phase}`
}

type PagesDiagBuckets = {
  proxyCompleted: number
  proxyFailed: number
  proxySlow: number
  metaCompleted: number
  metaFailed: number
  ogCompleted: number
  ogEmpty: number
  ogFailed: number
  lastProxy?: E2eJsonObject
  lastMeta?: E2eJsonObject
  lastOg?: E2eJsonObject
  recentSources: string[]
}

const PAGES_DIAG_RULES: ReadonlyArray<{
  sources: readonly string[]
  counter: Exclude<keyof PagesDiagBuckets, 'lastProxy' | 'lastMeta' | 'lastOg' | 'recentSources'>
  last: 'lastProxy' | 'lastMeta' | 'lastOg'
}> = [
  {
    sources: ['pages.proxy.completed', pagesFunctionsDiagnosticSource('proxy', 'completed')],
    counter: 'proxyCompleted',
    last: 'lastProxy',
  },
  {
    sources: ['pages.proxy.failed', pagesFunctionsDiagnosticSource('proxy', 'failed')],
    counter: 'proxyFailed',
    last: 'lastProxy',
  },
  {
    sources: ['pages.proxy.slow', pagesFunctionsDiagnosticSource('proxy', 'slow')],
    counter: 'proxySlow',
    last: 'lastProxy',
  },
  {
    sources: ['pages.meta.completed', pagesFunctionsDiagnosticSource('meta', 'completed')],
    counter: 'metaCompleted',
    last: 'lastMeta',
  },
  {
    sources: ['pages.meta.failed', pagesFunctionsDiagnosticSource('meta', 'failed')],
    counter: 'metaFailed',
    last: 'lastMeta',
  },
  {
    sources: ['pages.og_image.completed', pagesFunctionsDiagnosticSource('og_image', 'completed')],
    counter: 'ogCompleted',
    last: 'lastOg',
  },
  {
    sources: ['pages.og_image.empty', pagesFunctionsDiagnosticSource('og_image', 'empty')],
    counter: 'ogEmpty',
    last: 'lastOg',
  },
  {
    sources: ['pages.og_image.failed', pagesFunctionsDiagnosticSource('og_image', 'failed')],
    counter: 'ogFailed',
    last: 'lastOg',
  },
]

function emptyPagesDiagBuckets(): PagesDiagBuckets {
  return {
    proxyCompleted: 0,
    proxyFailed: 0,
    proxySlow: 0,
    metaCompleted: 0,
    metaFailed: 0,
    ogCompleted: 0,
    ogEmpty: 0,
    ogFailed: 0,
    recentSources: [],
  }
}

/**
 * Summarize Pages functions diagnostics for failure forensics (proxy / meta / OG).
 */
export function summarizePagesFunctionsDiagnostics(
  diagnostics: ReadonlyArray<{ source: string; detail?: E2eJsonObject }>,
): E2eJsonObject {
  const buckets = emptyPagesDiagBuckets()
  for (const event of diagnostics) {
    buckets.recentSources.push(event.source)
    const detail = event.detail ?? {}
    for (const rule of PAGES_DIAG_RULES) {
      if (!rule.sources.some((entry) => event.source === entry || event.source.endsWith(entry))) {
        continue
      }
      buckets[rule.counter] += 1
      buckets[rule.last] = detail
    }
  }

  return {
    proxyCompleted: buckets.proxyCompleted,
    proxyFailed: buckets.proxyFailed,
    proxySlow: buckets.proxySlow,
    metaCompleted: buckets.metaCompleted,
    metaFailed: buckets.metaFailed,
    ogCompleted: buckets.ogCompleted,
    ogEmpty: buckets.ogEmpty,
    ogFailed: buckets.ogFailed,
    proxyFailedWithoutSuccess: buckets.proxyFailed > 0 && buckets.proxyCompleted === 0,
    lastProxy: buckets.lastProxy ?? null,
    lastMeta: buckets.lastMeta ?? null,
    lastOg: buckets.lastOg ?? null,
    recentSources: buckets.recentSources.slice(-16),
  }
}

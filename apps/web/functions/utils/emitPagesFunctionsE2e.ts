import {
  PagesFunctionsE2eIssueCode,
  buildPagesMetaE2eContext,
  buildPagesOgImageE2eContext,
  isPagesFunctionsE2eRuntime,
  pagesFunctionsDiagnosticSource,
} from 'utilities/src/e2e/pagesFunctionsForensics'
import {
  ensurePagesProxyRequestId,
  recordPagesFunctionsSurfaceE2eTrace,
} from 'utilities/src/e2e/recordPagesFunctionsE2eTrace'

function envRecord(env?: Record<string, unknown>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {}
  if (typeof process !== 'undefined' && process.env) {
    for (const [key, value] of Object.entries(process.env)) {
      if (typeof value === 'string') {
        out[key] = value
      }
    }
  }
  if (env) {
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === 'string') {
        out[key] = value
      }
    }
  }
  return out
}

/** Cloudflare Pages + local wrangler: emit meta SSR forensics when Playwright E2E is on. */
export async function emitCfMetaE2e(input: {
  request: Request
  env?: Record<string, unknown>
  kind: 'token' | 'pool' | 'default'
  chain?: string
  address?: string
  hasMetaData: boolean
  latencyMs: number
  failed?: boolean
  errorMessage?: string
  skipped?: boolean
}): Promise<string> {
  const headers = new Headers(input.request.headers)
  const requestId = ensurePagesProxyRequestId(headers)
  if (!isPagesFunctionsE2eRuntime(envRecord(input.env))) {
    return requestId
  }
  const pathname = new URL(input.request.url).pathname
  const context = buildPagesMetaE2eContext({
    kind: input.kind,
    pathname,
    chain: input.chain,
    address: input.address,
    hasMetaData: input.hasMetaData,
    latencyMs: input.latencyMs,
    requestId,
    errorMessage: input.errorMessage,
  })
  const code = input.failed
    ? PagesFunctionsE2eIssueCode.MetaFailed
    : input.skipped
      ? PagesFunctionsE2eIssueCode.MetaSkipped
      : PagesFunctionsE2eIssueCode.MetaCompleted
  const phase = input.failed ? 'failed' : input.skipped ? 'skipped' : 'completed'
  await recordPagesFunctionsSurfaceE2eTrace({
    severity: input.failed ? 'error' : 'warn',
    code,
    message: input.failed
      ? `CF meta failed ${pathname}`
      : input.skipped
        ? `CF meta skipped ${pathname}`
        : `CF meta completed ${pathname}`,
    requestId,
    url: pathname,
    statusCode: input.failed ? 500 : 200,
    op: 'pages.meta',
    spanName: `CF meta ${input.kind}`,
    durationMs: input.latencyMs,
    context: {
      ...context,
      diagnosticSource: pagesFunctionsDiagnosticSource('meta', phase),
    },
  })
  return requestId
}

/** Cloudflare Pages OG image forensics. */
export async function emitCfOgImageE2e(input: {
  request: Request
  env?: Record<string, unknown>
  kind: 'token' | 'pool'
  chain?: string
  address?: string
  statusCode: number
  latencyMs: number
  errorMessage?: string
}): Promise<string> {
  const headers = new Headers(input.request.headers)
  const requestId = ensurePagesProxyRequestId(headers)
  if (!isPagesFunctionsE2eRuntime(envRecord(input.env))) {
    return requestId
  }
  const pathname = new URL(input.request.url).pathname
  const empty = input.statusCode === 404
  const failed = input.statusCode >= 500
  const code = failed
    ? PagesFunctionsE2eIssueCode.OgImageFailed
    : empty
      ? PagesFunctionsE2eIssueCode.OgImageEmpty
      : PagesFunctionsE2eIssueCode.OgImageCompleted
  const phase = failed ? 'failed' : empty ? 'empty' : 'completed'
  const context = buildPagesOgImageE2eContext({
    kind: input.kind,
    pathname,
    chain: input.chain,
    address: input.address,
    statusCode: input.statusCode,
    latencyMs: input.latencyMs,
    requestId,
    errorMessage: input.errorMessage,
  })
  await recordPagesFunctionsSurfaceE2eTrace({
    severity: failed ? 'error' : 'warn',
    code,
    message: failed
      ? `CF OG image failed ${pathname}`
      : empty
        ? `CF OG image empty ${pathname}`
        : `CF OG image completed ${pathname}`,
    requestId,
    url: pathname,
    statusCode: input.statusCode,
    op: 'pages.og_image',
    spanName: `CF OG ${input.kind}`,
    durationMs: input.latencyMs,
    context: {
      ...context,
      diagnosticSource: pagesFunctionsDiagnosticSource('og_image', phase),
    },
  })
  return requestId
}

export async function emitCfConfigDiagnosticsE2e(input: {
  request: Request
  env?: Record<string, unknown>
  statusCode: number
  latencyMs: number
  errorMessage?: string
}): Promise<string> {
  const headers = new Headers(input.request.headers)
  const requestId = ensurePagesProxyRequestId(headers)
  if (!isPagesFunctionsE2eRuntime(envRecord(input.env))) {
    return requestId
  }
  const pathname = new URL(input.request.url).pathname
  const failed = input.statusCode >= 400
  await recordPagesFunctionsSurfaceE2eTrace({
    severity: failed ? 'error' : 'warn',
    code: failed
      ? PagesFunctionsE2eIssueCode.ConfigDiagnosticsFailed
      : PagesFunctionsE2eIssueCode.ConfigDiagnosticsCompleted,
    message: failed
      ? `CF config diagnostics failed ${pathname}`
      : `CF config diagnostics completed ${pathname}`,
    requestId,
    url: pathname,
    statusCode: input.statusCode,
    op: 'pages.config_diagnostics',
    spanName: 'CF config diagnostics',
    durationMs: input.latencyMs,
    context: {
      surface: 'cf_config_diagnostics',
      pathname,
      statusCode: input.statusCode,
      latencyMs: input.latencyMs,
      requestId,
      ...(input.errorMessage ? { errorMessage: input.errorMessage } : {}),
      diagnosticSource: pagesFunctionsDiagnosticSource(
        'config_diagnostics',
        failed ? 'failed' : 'completed',
      ),
    },
  })
  return requestId
}

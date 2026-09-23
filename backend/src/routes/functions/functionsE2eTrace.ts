import type { Request } from 'express'
import {
  PagesFunctionsE2eIssueCode,
  buildPagesMetaE2eContext,
  buildPagesOgImageE2eContext,
  isPagesFunctionsE2eRuntime,
  pagesFunctionsDiagnosticSource,
} from 'utilities/src/e2e/pagesFunctionsForensics.js'
import {
  readPagesProxyRequestIdFromHeaders,
  recordPagesFunctionsSurfaceE2eTrace,
} from 'utilities/src/e2e/recordPagesFunctionsE2eTrace.js'

function resolveRequestId(req: Request, fallback: string): string {
  return readPagesProxyRequestIdFromHeaders(req.headers as Record<string, string | string[] | undefined>) || fallback
}

/** Backend Express mirror of Pages meta/OG forensics (CRA setupProxy SSR path). */
export async function emitBackendFunctionsMetaE2e(input: {
  req: Request
  kind: 'token' | 'pool' | 'default'
  chain?: string
  address?: string
  hasMetaData: boolean
  latencyMs: number
  failed?: boolean
  skipped?: boolean
  errorMessage?: string
}): Promise<void> {
  if (!isPagesFunctionsE2eRuntime()) {
    return
  }
  const pathname = input.req.originalUrl || input.req.url || '/'
  const requestId = resolveRequestId(input.req, `cf_meta_${Date.now()}`)
  const code = input.failed
    ? PagesFunctionsE2eIssueCode.MetaFailed
    : input.skipped
      ? PagesFunctionsE2eIssueCode.MetaSkipped
      : PagesFunctionsE2eIssueCode.MetaCompleted
  const phase = input.failed ? 'failed' : input.skipped ? 'skipped' : 'completed'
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
  await recordPagesFunctionsSurfaceE2eTrace({
    severity: input.failed ? 'error' : 'warn',
    code,
    message: input.failed ? `Backend meta failed ${pathname}` : `Backend meta ${pathname}`,
    requestId,
    method: input.req.method,
    url: pathname,
    statusCode: input.failed ? 500 : 200,
    op: 'pages.meta',
    spanName: `Backend meta ${input.kind}`,
    durationMs: input.latencyMs,
    context: {
      ...context,
      diagnosticSource: pagesFunctionsDiagnosticSource('meta', phase),
    },
  })
}

export async function emitBackendFunctionsOgImageE2e(input: {
  req: Request
  kind: 'token' | 'pool'
  chain?: string
  address?: string
  statusCode: number
  latencyMs: number
  errorMessage?: string
}): Promise<void> {
  if (!isPagesFunctionsE2eRuntime()) {
    return
  }
  const pathname = input.req.originalUrl || input.req.url || '/'
  const requestId = resolveRequestId(input.req, `cf_og_${Date.now()}`)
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
    message: failed ? `Backend OG failed ${pathname}` : `Backend OG ${pathname}`,
    requestId,
    method: input.req.method,
    url: pathname,
    statusCode: input.statusCode,
    op: 'pages.og_image',
    spanName: `Backend OG ${input.kind}`,
    durationMs: input.latencyMs,
    context: {
      ...context,
      diagnosticSource: pagesFunctionsDiagnosticSource('og_image', phase),
    },
  })
}

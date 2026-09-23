import fs from 'node:fs'
import path from 'node:path'
import { buildE2eTraceIngestSummary } from 'utilities/src/e2e/buildSummary.js'
import { mergeE2eJsonObjects } from 'utilities/src/e2e/jsonObject.js'
import {
  isPlaywrightE2eRuntime,
  resolvePlaywrightRunDiaryTracesDir,
} from 'utilities/src/e2e/runDiaryPath.js'
import type { BackendE2eProcessRole } from 'utilities/src/e2e/backendProcessRole.js'
import type { E2eIssueSeverity, E2eJsonObject, E2eTraceSnapshot } from 'utilities/src/e2e/types.js'

export type RecordE2eBackendIssueInput = {
  severity: E2eIssueSeverity
  code: string
  message: string
  requestId: string
  correlationId?: string
  method?: string
  url?: string
  /** Pathname without query (optional; derived from url when omitted). */
  pathname?: string
  statusCode?: number
  /** Which backend listener wrote this snapshot (multi-process E2E). */
  processRole?: BackendE2eProcessRole
  listenPort?: number
  context?: E2eJsonObject
}

export type RecordE2eBackendTraceInput = RecordE2eBackendIssueInput & {
  span?: {
    name: string
    op: string
    durationMs: number
    data?: E2eJsonObject
  }
}

export function recordE2eBackendIssue(input: RecordE2eBackendIssueInput): string | null {
  return writeBackendE2eTraceSnapshot(input, [])
}

export function recordE2eBackendTrace(input: RecordE2eBackendTraceInput): string | null {
  const spans = input.span
    ? [
        {
          name: input.span.name,
          op: input.span.op,
          durationMs: input.span.durationMs,
          recordedAt: Date.now(),
          path: input.url || '(backend)',
          href: input.url || '(backend)',
          ...(input.span.data ? { data: input.span.data } : {}),
        },
      ]
    : []
  return writeBackendE2eTraceSnapshot(input, spans)
}

function writeBackendE2eTraceSnapshot(
  input: RecordE2eBackendIssueInput,
  spans: E2eTraceSnapshot['spans'],
): string | null {
  if (!isPlaywrightE2eRuntime()) {
    return null
  }
  const tracesDir = resolvePlaywrightRunDiaryTracesDir()
  if (!tracesDir) {
    return null
  }
  fs.mkdirSync(tracesDir, { recursive: true })

  const snapshot = buildBackendE2eTraceSnapshot(input, spans)
  const safeId = String(input.requestId)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .slice(0, 80)
  const filePath = path.join(tracesDir, `backend-request-${safeId}.json`)

  // Merge with prior spans/issues for the same requestId — HTTP_SLOW must not wipe RPC_PROXY_COMPLETED.
  let toWrite = snapshot
  try {
    if (fs.existsSync(filePath)) {
      const prev = JSON.parse(fs.readFileSync(filePath, 'utf8')) as E2eTraceSnapshot
      const mergedSpans = [...(Array.isArray(prev.spans) ? prev.spans : []), ...snapshot.spans]
      const mergedIssues = [...(Array.isArray(prev.issues) ? prev.issues : []), ...snapshot.issues]
      toWrite = {
        ...snapshot,
        spans: mergedSpans,
        issues: mergedIssues,
        summary: buildE2eTraceIngestSummary(mergedSpans, mergedIssues),
      }
    }
  } catch {
    toWrite = snapshot
  }

  fs.writeFileSync(filePath, `${JSON.stringify(toWrite, null, 2)}\n`, 'utf8')
  return filePath
}

function pathnameFromUrl(url: string | undefined): string | undefined {
  if (!url) {
    return undefined
  }
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return new URL(url).pathname
    }
    const q = url.indexOf('?')
    return q >= 0 ? url.slice(0, q) : url
  } catch {
    return url
  }
}

export function buildBackendE2eTraceSnapshot(
  input: RecordE2eBackendIssueInput,
  spans: E2eTraceSnapshot['spans'] = [],
): E2eTraceSnapshot {
  const recordedAt = Date.now()
  const pathname = input.pathname ?? pathnameFromUrl(input.url)
  const context = mergeE2eJsonObjects(input.context, {
    requestId: input.requestId,
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
    ...(input.method ? { method: input.method } : {}),
    ...(input.url ? { url: input.url } : {}),
    ...(pathname ? { pathname } : {}),
    ...(input.statusCode != null ? { statusCode: input.statusCode } : {}),
    ...(input.processRole ? { processRole: input.processRole } : {}),
    ...(input.listenPort != null ? { listenPort: input.listenPort } : {}),
  })
  const issue = {
    severity: input.severity,
    code: input.code,
    message: input.message,
    recordedAt,
    path: input.url || '(backend)',
    href: input.url || '(backend)',
    source: 'backend' as const,
    requestId: input.requestId,
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
    context,
  }
  return {
    timestamp: recordedAt,
    path: input.url || '(backend)',
    href: input.url || '(backend)',
    gitCommitHash: process.env.GIT_COMMIT_HASH || process.env.REACT_APP_GIT_COMMIT_HASH || null,
    source: 'backend',
    requestId: input.requestId,
    ...(input.correlationId ? { correlationId: input.correlationId } : {}),
    spans,
    issues: [issue],
    measures: [],
    summary: buildE2eTraceIngestSummary(spans, [issue]),
  }
}

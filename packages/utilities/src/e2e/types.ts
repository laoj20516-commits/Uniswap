/** Shared Playwright E2E trace/issue snapshot types (frontend + backend + dev proxy). */

export type E2eJsonPrimitive = string | number | boolean | null
export type E2eJsonValue = E2eJsonPrimitive | E2eJsonValue[] | { [key: string]: E2eJsonValue }
/** JSON-serializable object payloads for E2E diagnostics, trace issues, and forensics. */
export type E2eJsonObject = { [key: string]: E2eJsonValue }

/**
 * Wire encoding of {@link E2eJsonObject} for Playwright `page.evaluate`.
 * Playwright `Serialize<T>` cannot expand recursive {@link E2eJsonValue}; tests pass
 * `contextJson` and the app bundle decodes via `decodeE2eJsonObjectFromPlaywright`.
 */
export type E2eJsonObjectWire = string

export type E2eTraceSource = 'frontend' | 'backend' | 'proxy'

/** Re-export for snapshot consumers; canonical definition in backendProcessRole.ts */
export type { BackendE2eProcessRole } from './backendProcessRole.js'

export type E2eIssueSeverity = 'warn' | 'error'

/** Playwright test → app bundle issue payload (`window.__playwrightRecordE2eIssueFromWire__`). */
export type PlaywrightE2eIssueWireInput = {
  severity: E2eIssueSeverity
  code: string
  message: string
  contextJson?: E2eJsonObjectWire
}

export type E2eTraceSpanRecord = {
  name: string
  op: string
  durationMs: number
  recordedAt: number
  path: string
  href: string
  data?: E2eJsonObject
}

export type E2eIssueRecord = {
  severity: E2eIssueSeverity
  code: string
  message: string
  recordedAt: number
  path: string
  href: string
  source?: E2eTraceSource
  requestId?: string
  correlationId?: string
  context?: E2eJsonObject
}

export type E2eUserTimingMeasure = {
  name: string
  durationMs: number
  startTimeMs: number
}

export type E2eTraceSnapshotSummary = {
  spanCount: number
  issueCount: number
  slowestSpans: Pick<E2eTraceSpanRecord, 'name' | 'op' | 'durationMs'>[]
  recentIssues: Pick<E2eIssueRecord, 'severity' | 'code' | 'message' | 'requestId' | 'source'>[]
}

export type E2eTraceSnapshot = {
  timestamp: number
  path: string
  href: string
  gitCommitHash: string | null
  source?: E2eTraceSource
  requestId?: string
  correlationId?: string
  spans: E2eTraceSpanRecord[]
  issues: E2eIssueRecord[]
  measures: E2eUserTimingMeasure[]
  summary: E2eTraceSnapshotSummary
}

export type E2eProxyCorrelationRecord = {
  routeLabel: string
  method: string
  url: string
  statusCode: number
  requestId?: string
  correlationId?: string
  recordedAt: number
}

/** On-disk trace snapshot under `PLAYWRIGHT_RUN_DIR/traces/`. */
export type E2eTraceSnapshotFileEntry = {
  fileName: string
  filePath: string
  snapshot: E2eTraceSnapshot
}

export type E2eFailureMatchInput = {
  suite?: string
  test?: string
  failureReason?: string
}

export type E2eTraceSnapshotsMatchResult = {
  frontend?: E2eTraceSnapshotFileEntry | null
  backend?: E2eTraceSnapshotFileEntry | null
  /** All backend snapshots linked by requestId, tx hash, or inferred GraphQL operation */
  backends?: E2eTraceSnapshotFileEntry[]
  byFilename?: E2eTraceSnapshotFileEntry | null
  linkedRequestIds: string[]
  /** Tx hashes from FE issues / Amplitude props used for FE↔BE correlation */
  linkedTxHashes?: string[]
  /** GraphQL operation inferred from failure text (e.g. SearchTokensWeb) */
  inferredGraphqlOperation?: string
}

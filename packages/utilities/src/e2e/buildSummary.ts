import type {
  E2eIssueRecord,
  E2eTraceSnapshotSummary,
  E2eTraceSpanRecord,
} from 'utilities/src/e2e/types.js'

export function buildE2eTraceIngestSummary(
  spans: E2eTraceSpanRecord[],
  issues: E2eIssueRecord[],
): E2eTraceSnapshotSummary {
  const slowestSpans = [...spans]
    .sort((a, b) => (Number(b.durationMs) || 0) - (Number(a.durationMs) || 0))
    .slice(0, 10)
    .map(({ name, op, durationMs }) => ({ name, op, durationMs }))
  const recentIssues = issues.slice(-10).map(({ severity, code, message, requestId, source }) => ({
    severity,
    code,
    message,
    ...(requestId ? { requestId } : {}),
    ...(source ? { source } : {}),
  }))
  return {
    spanCount: spans.length,
    issueCount: issues.length,
    slowestSpans,
    recentIssues,
  }
}

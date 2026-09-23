/** Slack formatting helpers for E2E trace snapshot headers (keeps slackMatch.ts under max-lines). */

export function readTraceSummaryRecord(snapshot: Record<string, unknown>): Record<string, unknown> {
  return snapshot.summary && typeof snapshot.summary === 'object'
    ? (snapshot.summary as Record<string, unknown>)
    : {}
}

export function formatTraceSnapshotHeaderLines(
  snapshot: Record<string, unknown>,
  summary: Record<string, unknown>,
): string[] {
  const lines: string[] = []
  if (typeof snapshot.source === 'string') {
    lines.push(`source: ${snapshot.source}`)
  }
  if (typeof snapshot.requestId === 'string') {
    lines.push(`requestId: \`${snapshot.requestId}\``)
  }
  const firstIssue =
    Array.isArray(snapshot.issues) && snapshot.issues[0] && typeof snapshot.issues[0] === 'object'
      ? (snapshot.issues[0] as { context?: Record<string, unknown>; code?: string })
      : undefined
  const ctx = firstIssue?.context
  if (ctx && typeof ctx.processRole === 'string') {
    const port = typeof ctx.listenPort === 'number' ? `:${ctx.listenPort}` : ''
    lines.push(`processRole: \`${ctx.processRole}${port}\``)
  }
  if (typeof firstIssue?.code === 'string') {
    lines.push(`issue: \`${firstIssue.code}\``)
  }
  if (typeof summary.spanCount === 'number') {
    lines.push(`spans: ${summary.spanCount}`)
  }
  if (typeof summary.issueCount === 'number' && summary.issueCount > 0) {
    lines.push(`issues: ${summary.issueCount}`)
  }
  return lines
}

export function formatRecentTraceIssueLines(summary: Record<string, unknown>): string[] {
  const recentIssues = Array.isArray(summary.recentIssues) ? summary.recentIssues : []
  return recentIssues.slice(-3).flatMap((issue) => {
    if (!issue || typeof issue !== 'object') {
      return []
    }
    const row = issue as { code?: string; message?: string; requestId?: string }
    const code = row.code ?? 'UNKNOWN'
    const message = row.message ?? ''
    const rid = row.requestId ? ` [${row.requestId}]` : ''
    return [`• \`${code}\`${rid} ${message}`]
  })
}

export function formatSlowestSpanSlackLine(summary: Record<string, unknown>): string | undefined {
  const slowest = Array.isArray(summary.slowestSpans) ? summary.slowestSpans : []
  const top = slowest[0]
  if (!top || typeof top !== 'object') {
    return undefined
  }
  const row = top as { op?: string; durationMs?: number }
  if (!row.op) {
    return undefined
  }
  return `slowest: \`${row.op}\` ${row.durationMs}ms`
}

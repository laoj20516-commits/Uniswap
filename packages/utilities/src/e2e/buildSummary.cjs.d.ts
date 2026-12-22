import type {
  E2eIssueRecord,
  E2eTraceSnapshotSummary,
  E2eTraceSpanRecord,
} from 'utilities/src/e2e/types.js'

export function buildE2eTraceIngestSummary(
  spans: E2eTraceSpanRecord[],
  issues: E2eIssueRecord[],
): E2eTraceSnapshotSummary

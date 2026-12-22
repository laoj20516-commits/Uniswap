import type {
  E2eFailureMatchInput,
  E2eTraceSnapshotFileEntry,
  E2eTraceSnapshotsMatchResult,
} from 'utilities/src/e2e/types.js'

export function normalizeForMatch(text: string | undefined): string

export function collectRequestIdsFromSnapshot(snapshot: Record<string, unknown>): string[]

export function collectTxHashesFromSnapshot(snapshot: Record<string, unknown>): string[]

export function findE2eTraceSnapshotForFailure(
  failure: E2eFailureMatchInput,
  snapshots: E2eTraceSnapshotFileEntry[],
): E2eTraceSnapshotFileEntry | null

export function findE2eTraceSnapshotsForFailure(
  failure: E2eFailureMatchInput,
  snapshots: E2eTraceSnapshotFileEntry[],
): E2eTraceSnapshotsMatchResult

export function formatE2eTraceSummaryForSlack(snapshot: Record<string, unknown>): string

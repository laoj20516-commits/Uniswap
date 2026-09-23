import { GRAPHQL_E2E_ISSUE_CODES } from 'utilities/src/e2e/graphqlForensics.js'
import { LIQUIDITY_E2E_ISSUE_CODES } from 'utilities/src/e2e/liquidityForensics.js'
import { PAGES_FUNCTIONS_E2E_ISSUE_CODES } from 'utilities/src/e2e/pagesFunctionsForensics.js'
import { REST_E2E_ISSUE_CODES } from 'utilities/src/e2e/restForensics.js'
import type {
  E2eFailureMatchInput,
  E2eIssueRecord,
  E2eTraceSnapshotFileEntry,
  E2eTraceSnapshotsMatchResult,
} from 'utilities/src/e2e/types.js'
import {
  formatUniversalSearchDiagnosticForSlack,
  inferGraphqlOperationFromFailure,
  UNIVERSAL_SEARCH_ISSUE_CODES_WITH_DIAGNOSTICS,
} from 'utilities/src/e2e/universalSearchIssues.js'
import { formatSwapAmplitudeIssueContextLines } from 'utilities/src/e2e/slackMatchSwapFormat.js'
import {
  formatRecentTraceIssueLines,
  formatSlowestSpanSlackLine,
  formatTraceSnapshotHeaderLines,
  readTraceSummaryRecord,
} from 'utilities/src/e2e/slackMatchTraceFormat.js'

export type { E2eFailureMatchInput, E2eTraceSnapshotFileEntry, E2eTraceSnapshotsMatchResult }

export function normalizeForMatch(text: string | undefined): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

export function collectRequestIdsFromSnapshot(snapshot: Record<string, unknown>): string[] {
  const ids = new Set<string>()
  if (snapshot && typeof snapshot === 'object') {
    if (typeof snapshot.requestId === 'string' && snapshot.requestId.trim() !== '') {
      ids.add(snapshot.requestId.trim())
    }
    const issues = Array.isArray(snapshot.issues) ? snapshot.issues : []
    for (const issue of issues) {
      if (issue && typeof issue === 'object') {
        const issueRecord = issue as { requestId?: string; context?: { requestId?: string } }
        if (typeof issueRecord.requestId === 'string' && issueRecord.requestId.trim() !== '') {
          ids.add(issueRecord.requestId.trim())
        }
        const ctx = issueRecord.context
        if (
          ctx &&
          typeof ctx === 'object' &&
          typeof ctx.requestId === 'string' &&
          ctx.requestId.trim() !== ''
        ) {
          ids.add(ctx.requestId.trim())
        }
      }
    }
  }
  return [...ids]
}

/** Collect tx hashes from issues / Amplitude proxy context for FE↔BE correlation. */
export function collectTxHashesFromSnapshot(snapshot: Record<string, unknown>): string[] {
  const hashes = new Set<string>()
  const addHash = (value: unknown): void => {
    if (typeof value === 'string' && value.trim() !== '') {
      hashes.add(value.trim().toLowerCase())
    }
  }
  if (!snapshot || typeof snapshot !== 'object') {
    return []
  }
  const issues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  for (const issue of issues) {
    if (!issue || typeof issue !== 'object') {
      continue
    }
    const ctx = (issue as { context?: Record<string, unknown> }).context
    if (!ctx || typeof ctx !== 'object') {
      continue
    }
    addHash(ctx.hash)
    if (Array.isArray(ctx.hashes)) {
      for (const h of ctx.hashes) {
        addHash(h)
      }
    }
  }
  return [...hashes]
}

function snapshotSource(snapshot: Record<string, unknown>): string | undefined {
  if (snapshot && typeof snapshot === 'object' && typeof snapshot.source === 'string') {
    return snapshot.source
  }
  return undefined
}

function snapshotGraphqlOperation(snapshot: Record<string, unknown>): string | undefined {
  const issues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  for (const issue of issues) {
    if (!issue || typeof issue !== 'object') {
      continue
    }
    const ctx = (issue as { context?: { graphqlOperation?: string } }).context
    if (typeof ctx?.graphqlOperation === 'string' && ctx.graphqlOperation.trim() !== '') {
      return ctx.graphqlOperation.trim()
    }
  }
  return undefined
}

function isBackendTraceEntry(entry: E2eTraceSnapshotFileEntry): boolean {
  const source = snapshotSource(entry.snapshot)
  const baseNorm = normalizeForMatch(entry.fileName.replace(/\.json$/, ''))
  return (
    source === 'backend' ||
    baseNorm.startsWith('backendrequest') ||
    entry.fileName.includes('backend-request')
  )
}

function isGraphqlBackendTraceEntry(entry: E2eTraceSnapshotFileEntry): boolean {
  if (!isBackendTraceEntry(entry)) {
    return false
  }
  if (snapshotGraphqlOperation(entry.snapshot)) {
    return true
  }
  const issues = Array.isArray(entry.snapshot.issues) ? entry.snapshot.issues : []
  for (const issue of issues) {
    const ctx = (issue as { context?: { url?: string } })?.context
    const url = typeof ctx?.url === 'string' ? ctx.url : ''
    if (/graphql/i.test(url)) {
      return true
    }
  }
  const path = typeof entry.snapshot.path === 'string' ? entry.snapshot.path : ''
  return /graphql/i.test(path)
}

function pickBackendTrace(
  candidates: E2eTraceSnapshotFileEntry[],
  preferredOperation?: string,
): E2eTraceSnapshotFileEntry | null {
  if (candidates.length === 0) {
    return null
  }
  if (preferredOperation) {
    const opMatch = candidates.find(
      (entry) => snapshotGraphqlOperation(entry.snapshot) === preferredOperation,
    )
    if (opMatch) {
      return opMatch
    }
    const graphqlMatch = candidates.find((entry) => isGraphqlBackendTraceEntry(entry))
    if (graphqlMatch) {
      return graphqlMatch
    }
  }
  return candidates[0] ?? null
}

type PartitionedTraceSnapshots = {
  backendCandidates: E2eTraceSnapshotFileEntry[]
  frontend: E2eTraceSnapshotFileEntry | null
  byFilename: E2eTraceSnapshotFileEntry | null
  backend: E2eTraceSnapshotFileEntry | null
}

function partitionTraceSnapshotsByFailure(
  snapshots: E2eTraceSnapshotFileEntry[],
  testNorm: string,
  suiteNorm: string,
): PartitionedTraceSnapshots {
  let byFilename: E2eTraceSnapshotFileEntry | null = null
  let frontend: E2eTraceSnapshotFileEntry | null = null
  let backend: E2eTraceSnapshotFileEntry | null = null
  const backendCandidates: E2eTraceSnapshotFileEntry[] = []

  for (const entry of snapshots) {
    if (isBackendTraceEntry(entry)) {
      backendCandidates.push(entry)
      backend = backend ?? entry
      continue
    }
    const baseNorm = normalizeForMatch(entry.fileName.replace(/\.json$/, ''))
    if (baseNorm.includes(testNorm) || testNorm.includes(baseNorm)) {
      frontend = entry
      byFilename = entry
    } else if (suiteNorm && baseNorm.includes(suiteNorm)) {
      frontend = frontend ?? entry
      byFilename = byFilename ?? entry
    }
  }

  return { backendCandidates, frontend, byFilename, backend }
}

function findBackendsLinkedByRequestIds(
  backendCandidates: E2eTraceSnapshotFileEntry[],
  primaryRequestIds: string[],
): E2eTraceSnapshotFileEntry[] {
  if (primaryRequestIds.length === 0) {
    return []
  }
  return backendCandidates.filter((entry) => {
    const ids = collectRequestIdsFromSnapshot(entry.snapshot)
    return ids.some((id) => primaryRequestIds.includes(id))
  })
}

function findBackendsLinkedByTxHashes(
  backendCandidates: E2eTraceSnapshotFileEntry[],
  primaryHashes: string[],
): E2eTraceSnapshotFileEntry[] {
  if (primaryHashes.length === 0) {
    return []
  }
  return backendCandidates.filter((entry) => {
    const hashes = collectTxHashesFromSnapshot(entry.snapshot)
    return hashes.some((hash) => primaryHashes.includes(hash))
  })
}

function findBackendsByInferredGraphqlOperation(
  backendCandidates: E2eTraceSnapshotFileEntry[],
  inferredGraphqlOperation: string,
): E2eTraceSnapshotFileEntry[] {
  const byOperation = backendCandidates.filter(
    (entry) => snapshotGraphqlOperation(entry.snapshot) === inferredGraphqlOperation,
  )
  if (byOperation.length > 0) {
    return byOperation
  }
  return backendCandidates.filter((entry) => isGraphqlBackendTraceEntry(entry))
}

function resolveLinkedBackendTraces(
  backendCandidates: E2eTraceSnapshotFileEntry[],
  primaryRequestIds: string[],
  primaryTxHashes: string[],
  inferredGraphqlOperation?: string,
): E2eTraceSnapshotFileEntry[] {
  const linkedByRequestId = findBackendsLinkedByRequestIds(backendCandidates, primaryRequestIds)
  if (linkedByRequestId.length > 0) {
    return linkedByRequestId
  }
  const linkedByHash = findBackendsLinkedByTxHashes(backendCandidates, primaryTxHashes)
  if (linkedByHash.length > 0) {
    return linkedByHash
  }
  if (!inferredGraphqlOperation) {
    return []
  }
  return findBackendsByInferredGraphqlOperation(backendCandidates, inferredGraphqlOperation)
}

export function findE2eTraceSnapshotForFailure(
  failure: E2eFailureMatchInput,
  snapshots: E2eTraceSnapshotFileEntry[],
): E2eTraceSnapshotFileEntry | null {
  const matched = findE2eTraceSnapshotsForFailure(failure, snapshots)
  return matched.frontend ?? matched.backend ?? matched.byFilename ?? null
}

export function findE2eTraceSnapshotsForFailure(
  failure: E2eFailureMatchInput,
  snapshots: E2eTraceSnapshotFileEntry[],
): E2eTraceSnapshotsMatchResult {
  const testNorm = normalizeForMatch(failure.test)
  const suiteNorm = normalizeForMatch(failure.suite)
  const inferredGraphqlOperation = inferGraphqlOperationFromFailure(failure)

  const { backendCandidates, frontend, byFilename } = partitionTraceSnapshotsByFailure(
    snapshots,
    testNorm,
    suiteNorm,
  )

  const primary = frontend ?? byFilename
  const primaryRequestIds = primary ? collectRequestIdsFromSnapshot(primary.snapshot) : []
  const primaryTxHashes = primary ? collectTxHashesFromSnapshot(primary.snapshot) : []
  const linkedBackends = resolveLinkedBackendTraces(
    backendCandidates,
    primaryRequestIds,
    primaryTxHashes,
    inferredGraphqlOperation,
  )

  const backend = pickBackendTrace(
    linkedBackends.length > 0 ? linkedBackends : backendCandidates,
    inferredGraphqlOperation,
  )

  return {
    frontend: frontend ?? byFilename,
    backend,
    backends: linkedBackends.length > 0 ? linkedBackends : backend ? [backend] : [],
    byFilename,
    linkedRequestIds: primaryRequestIds,
    linkedTxHashes: primaryTxHashes,
    inferredGraphqlOperation,
  }
}

export function formatE2eTraceFilePathForSlack(filePath: string): string {
  return `\`${filePath.replace(/\\/g, '/')}\``
}

function formatUniversalSearchIssueContextLines(snapshot: Record<string, unknown>): string[] {
  const fullIssues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  return fullIssues.slice(-3).flatMap((issue) => {
    if (!issue || typeof issue !== 'object') {
      return []
    }
    const row = issue as Pick<E2eIssueRecord, 'code' | 'context'>
    if (!row.code || !UNIVERSAL_SEARCH_ISSUE_CODES_WITH_DIAGNOSTICS.has(row.code)) {
      return []
    }
    return formatUniversalSearchDiagnosticForSlack(row.context)
  })
}

function formatLiquidityIssueContextLines(snapshot: Record<string, unknown>): string[] {
  const fullIssues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  return fullIssues.slice(-5).flatMap((issue) => {
    if (!issue || typeof issue !== 'object') {
      return []
    }
    const row = issue as Pick<E2eIssueRecord, 'code' | 'context' | 'message'>
    if (!row.code || !LIQUIDITY_E2E_ISSUE_CODES.has(row.code)) {
      return []
    }
    const ctx = row.context && typeof row.context === 'object' ? row.context : {}
    const stepType = typeof ctx.stepType === 'string' ? ctx.stepType : undefined
    const source = typeof ctx.source === 'string' ? ctx.source : undefined
    const hash = typeof ctx.hash === 'string' ? ctx.hash : undefined
    const parts = [
      stepType ? `step=${stepType}` : undefined,
      source ? `source=${source}` : undefined,
      hash ? `hash=\`${hash.slice(0, 10)}…\`` : undefined,
    ].filter(Boolean)
    return parts.length > 0 ? [`  ↳ ${parts.join(' ')}`] : []
  })
}

function formatRestIssueContextLines(snapshot: Record<string, unknown>): string[] {
  const fullIssues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  return fullIssues.slice(-6).flatMap((issue) => {
    if (!issue || typeof issue !== 'object') {
      return []
    }
    const row = issue as Pick<E2eIssueRecord, 'code' | 'context' | 'message'>
    if (!row.code || !REST_E2E_ISSUE_CODES.has(row.code)) {
      return []
    }
    const ctx = row.context && typeof row.context === 'object' ? row.context : {}
    const parts = [
      typeof ctx.poolCount === 'number' ? `pools=${ctx.poolCount}` : undefined,
      typeof ctx.poolId === 'string' ? `poolId=\`${ctx.poolId.slice(0, 10)}…\`` : undefined,
      typeof ctx.positionCount === 'number' ? `positions=${ctx.positionCount}` : undefined,
      typeof ctx.firstTokenId === 'string' ? `tokenId=\`${ctx.firstTokenId}\`` : undefined,
      typeof ctx.positionTokenId === 'string' ? `tokenId=\`${ctx.positionTokenId}\`` : undefined,
      ctx.hasPosition === true
        ? 'hasPosition=1'
        : ctx.hasPosition === false
        ? 'hasPosition=0'
        : undefined,
      ctx.hasSdkPool === true ? 'sdkPool=1' : ctx.hasSdkPool === false ? 'sdkPool=0' : undefined,
      typeof ctx.reason === 'string' ? `reason=${ctx.reason}` : undefined,
      typeof ctx.gate === 'string' ? `gate=${ctx.gate}` : undefined,
      typeof ctx.latencyMs === 'number' ? `latency=${ctx.latencyMs}ms` : undefined,
    ].filter(Boolean)
    return [`  ↳ REST ${row.code}${parts.length ? ` ${parts.join(' ')}` : ''}`]
  })
}

function formatGraphqlIssueContextLines(snapshot: Record<string, unknown>): string[] {
  const fullIssues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  return fullIssues.slice(-6).flatMap((issue) => {
    if (!issue || typeof issue !== 'object') {
      return []
    }
    const row = issue as Pick<E2eIssueRecord, 'code' | 'context' | 'message'>
    if (!row.code || !GRAPHQL_E2E_ISSUE_CODES.has(row.code)) {
      return []
    }
    const ctx = row.context && typeof row.context === 'object' ? row.context : {}
    const parts = [
      typeof ctx.graphqlOperation === 'string' ? `op=\`${ctx.graphqlOperation}\`` : undefined,
      typeof ctx.resultCount === 'number' ? `results=${ctx.resultCount}` : undefined,
      typeof ctx.searchQuery === 'string' ? `q=\`${ctx.searchQuery.slice(0, 24)}\`` : undefined,
      typeof ctx.latencyMs === 'number' ? `latency=${ctx.latencyMs}ms` : undefined,
      typeof ctx.statusCode === 'number' ? `status=${ctx.statusCode}` : undefined,
    ].filter(Boolean)
    return [`  ↳ GQL ${row.code}${parts.length ? ` ${parts.join(' ')}` : ''}`]
  })
}

function formatPagesFunctionsIssueContextLines(snapshot: Record<string, unknown>): string[] {
  const fullIssues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  return fullIssues.slice(-6).flatMap((issue) => {
    if (!issue || typeof issue !== 'object') {
      return []
    }
    const row = issue as Pick<E2eIssueRecord, 'code' | 'context' | 'message'>
    if (!row.code || !PAGES_FUNCTIONS_E2E_ISSUE_CODES.has(row.code)) {
      return []
    }
    const ctx = row.context && typeof row.context === 'object' ? row.context : {}
    const parts = [
      typeof ctx.pathname === 'string' ? `path=\`${ctx.pathname}\`` : undefined,
      typeof ctx.surface === 'string' ? `surface=${ctx.surface}` : undefined,
      typeof ctx.latencyMs === 'number' ? `latency=${ctx.latencyMs}ms` : undefined,
      typeof ctx.statusCode === 'number' ? `status=${ctx.statusCode}` : undefined,
    ].filter(Boolean)
    return [`  ↳ PAGES ${row.code}${parts.length ? ` ${parts.join(' ')}` : ''}`]
  })
}

export function formatE2eTraceSummaryForSlack(
  snapshot: Record<string, unknown>,
  options?: { filePath?: string },
): string {
  const summary = readTraceSummaryRecord(snapshot)
  const lines = [
    ...formatTraceSnapshotHeaderLines(snapshot, summary),
    ...formatRecentTraceIssueLines(summary),
    ...formatUniversalSearchIssueContextLines(snapshot),
    ...formatLiquidityIssueContextLines(snapshot),
    ...formatRestIssueContextLines(snapshot),
    ...formatGraphqlIssueContextLines(snapshot),
    ...formatPagesFunctionsIssueContextLines(snapshot),
    ...formatSwapAmplitudeIssueContextLines(snapshot),
  ]
  const slowestLine = formatSlowestSpanSlackLine(summary)
  if (slowestLine) {
    lines.push(slowestLine)
  }
  if (options?.filePath) {
    lines.push(`trace: ${formatE2eTraceFilePathForSlack(options.filePath)}`)
  }
  return lines.join('\n')
}

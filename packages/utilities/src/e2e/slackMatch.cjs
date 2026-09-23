/** Slack / run-diary snapshot matching (frontend spec files + backend requestId). */

const UNIVERSAL_SEARCH_ISSUE_CODES_WITH_DIAGNOSTICS = new Set([
  'UNIVERSAL_SEARCH_HISTORY_EMPTY',
  'UNIVERSAL_SEARCH_RECENT_ASSETS_FAILED',
  'UNIVERSAL_SEARCH_TOKENS_WEB_FAILED',
])

const SWAP_PIPELINE_ISSUE_CODES = new Set([
  'SWAP_REVIEW_CTA_UNAVAILABLE',
  'SWAP_APPROVAL_CTA_MISMATCH',
  'SWAP_CHECK_APPROVAL_FAILED',
  'ANVIL_EVM_MINE_FAILED',
  'SWAP_ONCHAIN_FAILED',
  'SWAP_PIPELINE_TIMEOUT',
  'SWAP_CONFIRMED_TOAST_MISSING',
  'SWAP_TTS_AMPLITUDE_MISSING',
  'SWAP_TTS_AMPLITUDE_EMITTED',
  'AMPLITUDE_PROXY_INGEST',
])

function normalizeForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

function collectRequestIdsFromSnapshot(snapshot) {
  const ids = new Set()
  if (snapshot && typeof snapshot === 'object') {
    if (typeof snapshot.requestId === 'string' && snapshot.requestId.trim() !== '') {
      ids.add(snapshot.requestId.trim())
    }
    const issues = Array.isArray(snapshot.issues) ? snapshot.issues : []
    for (const issue of issues) {
      if (issue && typeof issue === 'object') {
        if (typeof issue.requestId === 'string' && issue.requestId.trim() !== '') {
          ids.add(issue.requestId.trim())
        }
        const ctx = issue.context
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

function collectTxHashesFromSnapshot(snapshot) {
  const hashes = new Set()
  const addHash = (value) => {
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
    const ctx = issue.context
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

function snapshotSource(snapshot) {
  if (snapshot && typeof snapshot === 'object' && typeof snapshot.source === 'string') {
    return snapshot.source
  }
  return undefined
}

function inferGraphqlOperationFromFailure(failure) {
  const haystack = `${failure.failureReason ?? ''} ${failure.test ?? ''} ${failure.suite ?? ''}`
  if (/SearchTokensWeb/i.test(haystack)) {
    return 'SearchTokensWeb'
  }
  if (/RecentlySearchedAssets/i.test(haystack)) {
    return 'RecentlySearchedAssets'
  }
  if (/UNIVERSAL_SEARCH|Universal search|Recent searches/i.test(haystack)) {
    return 'SearchTokensWeb'
  }
  return undefined
}

function snapshotGraphqlOperation(snapshot) {
  const issues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  for (const issue of issues) {
    const ctx = issue?.context
    if (typeof ctx?.graphqlOperation === 'string' && ctx.graphqlOperation.trim() !== '') {
      return ctx.graphqlOperation.trim()
    }
  }
  return undefined
}

function isBackendTraceEntry(entry) {
  const source = snapshotSource(entry.snapshot)
  const baseNorm = normalizeForMatch(entry.fileName.replace(/\.json$/, ''))
  return (
    source === 'backend' ||
    baseNorm.startsWith('backendrequest') ||
    entry.fileName.includes('backend-request')
  )
}

function isGraphqlBackendTraceEntry(entry) {
  if (!isBackendTraceEntry(entry)) {
    return false
  }
  if (snapshotGraphqlOperation(entry.snapshot)) {
    return true
  }
  const issues = Array.isArray(entry.snapshot.issues) ? entry.snapshot.issues : []
  for (const issue of issues) {
    const url = typeof issue?.context?.url === 'string' ? issue.context.url : ''
    if (/graphql/i.test(url)) {
      return true
    }
  }
  const path = typeof entry.snapshot.path === 'string' ? entry.snapshot.path : ''
  return /graphql/i.test(path)
}

function pickBackendTrace(candidates, preferredOperation) {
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

function formatUniversalSearchDiagnosticForSlack(context) {
  if (!context || typeof context !== 'object') {
    return []
  }
  const lines = []
  if (typeof context.rehydrated === 'boolean') {
    lines.push(`  rehydrated: ${context.rehydrated}`)
  }
  if (context.stubHits && typeof context.stubHits === 'object') {
    lines.push(
      `  stub: SearchTokensWeb=${
        context.stubHits.searchTokensWeb ? 'hit' : 'miss'
      } RecentlySearchedAssets=${context.stubHits.recentlySearchedAssets ? 'hit' : 'miss'}`,
    )
  }
  if (typeof context.resultCount === 'number' || typeof context.persistedResultCount === 'number') {
    lines.push(
      `  searchHistory: redux=${context.resultCount ?? '?'} persisted=${
        context.persistedResultCount ?? '?'
      } persistKey=${String(context.persistKey ?? 'none')}`,
    )
  }
  if (typeof context.graphqlOperation === 'string') {
    lines.push(`  graphql: \`${context.graphqlOperation}\``)
  }
  if (typeof context.searchQuery === 'string' && context.searchQuery.trim() !== '') {
    lines.push(`  query: \`${context.searchQuery}\``)
  }
  if (context.status != null) {
    lines.push(`  status: ${String(context.status)}`)
  }
  if (typeof context.expectedAddress === 'string') {
    lines.push(`  expected: \`${context.expectedAddress}\``)
  }
  return lines
}

function findE2eTraceSnapshotForFailure(failure, snapshots) {
  const matched = findE2eTraceSnapshotsForFailure(failure, snapshots)
  return matched.frontend ?? matched.backend ?? matched.byFilename ?? null
}

// Flat decision table: match order matters more than splitting into helpers.
// eslint-disable-next-line complexity
function findE2eTraceSnapshotsForFailure(failure, snapshots) {
  const testNorm = normalizeForMatch(failure.test)
  const suiteNorm = normalizeForMatch(failure.suite)
  const inferredGraphqlOperation = inferGraphqlOperationFromFailure(failure)

  let byFilename = null
  let frontend = null
  let backend = null
  const backendCandidates = []

  for (const entry of snapshots) {
    if (isBackendTraceEntry(entry)) {
      backendCandidates.push(entry)
      backend = backend ?? entry
      continue
    }
    const base = entry.fileName.replace(/\.json$/, '')
    const baseNorm = normalizeForMatch(base)
    if (baseNorm.includes(testNorm) || testNorm.includes(baseNorm)) {
      frontend = entry
      byFilename = entry
    } else if (suiteNorm && baseNorm.includes(suiteNorm)) {
      frontend = frontend ?? entry
      byFilename = byFilename ?? entry
    }
  }

  const primary = frontend ?? byFilename
  const primaryRequestIds = primary ? collectRequestIdsFromSnapshot(primary.snapshot) : []
  const primaryTxHashes = primary ? collectTxHashesFromSnapshot(primary.snapshot) : []
  const linkedBackends = []

  if (primaryRequestIds.length > 0) {
    for (const entry of backendCandidates) {
      const ids = collectRequestIdsFromSnapshot(entry.snapshot)
      if (ids.some((id) => primaryRequestIds.includes(id))) {
        linkedBackends.push(entry)
      }
    }
  }

  if (linkedBackends.length === 0 && primaryTxHashes.length > 0) {
    for (const entry of backendCandidates) {
      const hashes = collectTxHashesFromSnapshot(entry.snapshot)
      if (hashes.some((hash) => primaryTxHashes.includes(hash))) {
        linkedBackends.push(entry)
      }
    }
  }

  if (linkedBackends.length === 0 && inferredGraphqlOperation) {
    for (const entry of backendCandidates) {
      if (snapshotGraphqlOperation(entry.snapshot) === inferredGraphqlOperation) {
        linkedBackends.push(entry)
      }
    }
  }

  if (linkedBackends.length === 0 && inferredGraphqlOperation) {
    for (const entry of backendCandidates) {
      if (isGraphqlBackendTraceEntry(entry)) {
        linkedBackends.push(entry)
      }
    }
  }

  backend = pickBackendTrace(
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

function formatE2eTraceFilePathForSlack(filePath) {
  return `\`${filePath.replace(/\\/g, '/')}\``
}

// Flat decision table: each branch is one Slack line, not a separate helper.
// eslint-disable-next-line complexity
function formatE2eTraceSummaryForSlack(snapshot, options) {
  const summary = snapshot.summary && typeof snapshot.summary === 'object' ? snapshot.summary : {}
  const lines = []
  if (typeof snapshot.source === 'string') {
    lines.push(`source: ${snapshot.source}`)
  }
  if (typeof snapshot.requestId === 'string') {
    lines.push(`requestId: \`${snapshot.requestId}\``)
  }
  if (typeof summary.spanCount === 'number') {
    lines.push(`spans: ${summary.spanCount}`)
  }
  if (typeof summary.issueCount === 'number' && summary.issueCount > 0) {
    lines.push(`issues: ${summary.issueCount}`)
  }
  const recentIssues = Array.isArray(summary.recentIssues) ? summary.recentIssues : []
  for (const issue of recentIssues.slice(-3)) {
    if (issue && typeof issue === 'object') {
      const code = issue.code ?? 'UNKNOWN'
      const message = issue.message ?? ''
      const rid = issue.requestId ? ` [${issue.requestId}]` : ''
      lines.push(`• \`${code}\`${rid} ${message}`)
    }
  }
  const fullIssues = Array.isArray(snapshot.issues) ? snapshot.issues : []
  for (const issue of fullIssues.slice(-3)) {
    if (!issue || typeof issue !== 'object') {
      continue
    }
    if (!issue.code || !UNIVERSAL_SEARCH_ISSUE_CODES_WITH_DIAGNOSTICS.has(issue.code)) {
      continue
    }
    lines.push(...formatUniversalSearchDiagnosticForSlack(issue.context))
  }
  for (const issue of fullIssues.slice(-8)) {
    if (!issue || typeof issue !== 'object' || !issue.code || !SWAP_PIPELINE_ISSUE_CODES.has(issue.code)) {
      continue
    }
    const ctx = issue.context && typeof issue.context === 'object' ? issue.context : {}
    const hash = typeof ctx.hash === 'string' ? ctx.hash : undefined
    const parts = [
      typeof ctx.eventType === 'string' ? `event=\`${ctx.eventType}\`` : undefined,
      hash ? `hash=\`${hash.slice(0, 10)}…\`` : undefined,
      typeof ctx.routing === 'string' ? `routing=${ctx.routing}` : undefined,
      ctx.toastSeen === true ? 'toast=1' : ctx.toastSeen === false ? 'toast=0' : undefined,
      ctx.formReady === true ? 'formReady=1' : ctx.formReady === false ? 'formReady=0' : undefined,
      typeof ctx.dismissMs === 'number' ? `dismissMs=${ctx.dismissMs}` : undefined,
      typeof ctx.time_to_swap === 'number' ? `tts=${ctx.time_to_swap}ms` : undefined,
      Array.isArray(ctx.seenEventTypes) && ctx.seenEventTypes.length
        ? `seen=[${ctx.seenEventTypes.slice(0, 6).join(',')}]`
        : undefined,
      Array.isArray(ctx.eventTypes) && ctx.eventTypes.length
        ? `proxyEvents=[${ctx.eventTypes.slice(0, 6).join(',')}]`
        : undefined,
      typeof ctx.eventsIngested === 'number' ? `ingested=${ctx.eventsIngested}` : undefined,
    ].filter(Boolean)
    lines.push(`  ↳ SWAP ${issue.code}${parts.length ? ` ${parts.join(' ')}` : ''}`)
  }
  const slowest = Array.isArray(summary.slowestSpans) ? summary.slowestSpans : []
  const top = slowest[0]
  if (top && typeof top === 'object' && top.op) {
    lines.push(`slowest: \`${top.op}\` ${top.durationMs}ms`)
  }
  if (options?.filePath) {
    lines.push(`trace: ${formatE2eTraceFilePathForSlack(options.filePath)}`)
  }
  return lines.join('\n')
}

module.exports = {
  normalizeForMatch,
  collectRequestIdsFromSnapshot,
  collectTxHashesFromSnapshot,
  findE2eTraceSnapshotForFailure,
  findE2eTraceSnapshotsForFailure,
  formatE2eTraceFilePathForSlack,
  formatE2eTraceSummaryForSlack,
}

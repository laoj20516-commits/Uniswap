import {
  buildE2eTraceSlackMeta,
  findE2eTraceSnapshotsForFailure,
  formatE2eTraceSummaryForSlack,
  loadE2eTraceSnapshotsFromRunDir,
  resolvePlaywrightRunDiaryDir,
} from 'playwright/utils/e2eTraceRunDiaryContext'

type SlackMetaEntry = { key: string; value: string }

type SlackFailure = {
  suite?: string
  test?: string
  browser?: string
  failureReason?: string
}

type SummaryResults = {
  passed?: number
  failed?: number
  skipped?: number
  flaky?: number
  meta?: SlackMetaEntry[]
  failures?: SlackFailure[]
}

function simplifyFailureReason(failureReason: string | undefined): string {
  if (!failureReason) {
    return 'Test failed'
  }
  if (failureReason.includes('SWAP_CONFIRMED_TOAST_MISSING') || failureReason.includes('ActivityPopup')) {
    return 'Confirmed toast (Swapped) missing'
  }
  if (failureReason.includes('SWAP_TTS_AMPLITUDE_MISSING')) {
    return 'Swap TTS Amplitude missing'
  }
  if (failureReason.includes('SWAP_TRANSACTION_COMPLETED')) {
    return 'Swap completed Amplitude missing'
  }
  if (/Swapped/i.test(failureReason) && /never observed|not observed|missing/i.test(failureReason)) {
    return 'Confirmed toast (Swapped) missing'
  }
  if (failureReason.includes('confirmLiquidityReview timed out')) {
    const titleMatch = failureReason.match(/waiting for ([^\n]+)/)
    return titleMatch?.[1]
      ? `LP confirm timeout (${titleMatch[1].trim()})`
      : 'LP confirm timeout'
  }
  if (failureReason.includes('LIQUIDITY_WAIT_RECEIPT')) {
    return 'LP receipt wait stalled'
  }
  if (failureReason.includes('LIQUIDITY_SAGA_FAILED')) {
    return 'LP saga failed'
  }
  if (failureReason.includes('Test timeout')) {
    return 'Test timeout exceeded'
  }
  if (failureReason.includes('expect.toBeVisible')) {
    return 'Element not visible'
  }
  if (failureReason.includes('strict mode violation')) {
    const match = failureReason.match(/getByText\('([^']+)'\)/)
    if (match?.[1]) {
      return `Element "${match[1]}" not found`
    }
    return 'Element not found'
  }
  return 'Test failed'
}

function formatSnapshotBlock(
  label: string,
  entry: { filePath: string; snapshot: Record<string, unknown> } | null | undefined,
): string[] {
  if (!entry) {
    return []
  }
  const traceSummary = formatE2eTraceSummaryForSlack(entry.snapshot, { filePath: entry.filePath })
  if (!traceSummary) {
    return []
  }
  return ['', `*${label}*`, traceSummary]
}

function formatFailureBlock(
  failure: SlackFailure,
  traceSnapshots: ReturnType<typeof loadE2eTraceSnapshotsFromRunDir>,
): string {
  const testInfo = `${failure.suite ?? 'unknown'} → ${(failure.test ?? 'unknown').replace(
    ` [${failure.browser || 'chromium'}]`,
    '',
  )}`
  const errorMessage = simplifyFailureReason(failure.failureReason)
  const lines = [`:exclamation: ${testInfo}`, `_${errorMessage}_`]

  const matched = findE2eTraceSnapshotsForFailure(failure, traceSnapshots)
  lines.push(...formatSnapshotBlock('E2E trace (frontend)', matched.frontend ?? matched.byFilename))
  const linkedBackends = matched.backends ?? (matched.backend ? [matched.backend] : [])
  for (const [index, backendEntry] of linkedBackends.entries()) {
    const label =
      linkedBackends.length > 1 ? `E2E trace (backend ${index + 1}/${linkedBackends.length})` : 'E2E trace (backend)'
    lines.push(...formatSnapshotBlock(label, backendEntry))
  }
  if (matched.linkedRequestIds?.length) {
    lines.push('', `linked requestId: \`${matched.linkedRequestIds.join('`, `')}\``)
  }
  if (matched.linkedTxHashes?.length) {
    lines.push(`linked tx hash: \`${matched.linkedTxHashes.join('`, `')}\``)
  }
  if (matched.inferredGraphqlOperation) {
    lines.push(`inferred GraphQL: \`${matched.inferredGraphqlOperation}\``)
  }

  return lines.join('\n')
}

function generateCustomLayout(summaryResults: SummaryResults) {
  const runDir = resolvePlaywrightRunDiaryDir()
  const traceSnapshots = runDir ? loadE2eTraceSnapshotsFromRunDir(runDir) : []
  const traceMeta = buildE2eTraceSlackMeta(runDir ?? undefined)

  const metaBlocks = [...(summaryResults.meta ?? []), ...traceMeta].map(({ key, value }) => ({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: `\n*${key}*: ${value}`,
    },
  }))

  const statusParts: string[] = []
  if ((summaryResults.passed ?? 0) > 0) {
    statusParts.push(`:white_check_mark: *${summaryResults.passed} tests passed*`)
  }
  if ((summaryResults.failed ?? 0) > 0) {
    statusParts.push(`:x: *${summaryResults.failed} tests failed*`)
  }
  if ((summaryResults.skipped ?? 0) > 0) {
    statusParts.push(`:large_yellow_circle: *${summaryResults.skipped} tests skipped*`)
  }
  if ((summaryResults.flaky ?? 0) > 0) {
    statusParts.push(`:fast_forward: *${summaryResults.flaky} tests flaky*`)
  }

  const failureBlocks =
    summaryResults.failures && summaryResults.failures.length > 0
      ? [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: summaryResults.failures
                .map((failure) => formatFailureBlock(failure, traceSnapshots))
                .join('\n\n'),
            },
          },
        ]
      : []

  return [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: '🎭 Playwright E2E Test Results',
        emoji: true,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: statusParts.join('\n'),
      },
    },
    ...metaBlocks,
    ...failureBlocks,
  ]
}

module.exports = { generateCustomLayout }

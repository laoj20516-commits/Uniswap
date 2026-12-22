import { describe, expect, it } from '@jest/globals'
import type {
  E2eIssueRecord,
  E2eTraceSnapshot,
  E2eTraceSnapshotFileEntry,
} from 'utilities/src/e2e/types'

const {
  collectTxHashesFromSnapshot,
  findE2eTraceSnapshotsForFailure,
  formatE2eTraceSummaryForSlack,
} = require('./slackMatch.cjs') as typeof import('./slackMatch.cjs')

function e2eIssueRecord(
  partial: Pick<E2eIssueRecord, 'code' | 'message'> & Partial<E2eIssueRecord>,
): E2eIssueRecord {
  return {
    severity: 'error',
    recordedAt: 1,
    path: '/',
    href: 'http://localhost/',
    ...partial,
  }
}

function e2eTraceSnapshotFileEntry(
  fileName: string,
  filePath: string,
  snapshot: Pick<E2eTraceSnapshot, 'issues' | 'summary'> & Partial<E2eTraceSnapshot>,
): E2eTraceSnapshotFileEntry {
  return {
    fileName,
    filePath,
    snapshot: {
      timestamp: 1,
      path: '/',
      href: 'http://localhost/',
      gitCommitHash: null,
      spans: [],
      measures: [],
      ...snapshot,
    },
  }
}

describe('findE2eTraceSnapshotsForFailure', () => {
  it('should link frontend and backend snapshots by requestId', () => {
    const snapshots: E2eTraceSnapshotFileEntry[] = [
      e2eTraceSnapshotFileEntry(
        'App.smoketest.e2e.test.ts-gas-fee.json',
        '/tmp/traces/App.smoketest.e2e.test.ts-gas-fee.json',
        {
          source: 'frontend',
          requestId: 'req_123',
          issues: [e2eIssueRecord({ code: 'HTTP_404', message: 'gas fee', requestId: 'req_123' })],
          summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
        },
      ),
      e2eTraceSnapshotFileEntry(
        'backend-request-req_123.json',
        '/tmp/traces/backend-request-req_123.json',
        {
          source: 'backend',
          requestId: 'req_123',
          issues: [e2eIssueRecord({ code: 'HTTP_404', message: 'backend', requestId: 'req_123' })],
          summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
        },
      ),
    ]

    const matched = findE2eTraceSnapshotsForFailure(
      { suite: 'App smoke', test: 'gas-fee route is mounted' },
      snapshots,
    )

    expect(matched.frontend?.fileName).toContain('App.smoketest')
    expect(matched.backend?.fileName).toContain('backend-request')
    expect(matched.linkedRequestIds).toEqual(['req_123'])
    expect(matched.backends?.length).toBe(1)
  })

  it('should infer SearchTokensWeb backend trace from failure reason when requestId is missing', () => {
    const snapshots: E2eTraceSnapshotFileEntry[] = [
      e2eTraceSnapshotFileEntry(
        'UniversalSearch.e2e.test.ts-search.json',
        '/tmp/traces/UniversalSearch.e2e.test.ts-search.json',
        {
          source: 'frontend',
          issues: [
            e2eIssueRecord({
              code: 'UNIVERSAL_SEARCH_TOKENS_WEB_FAILED',
              message: 'SearchTokensWeb failed',
              context: { graphqlOperation: 'SearchTokensWeb' },
            }),
          ],
          summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
        },
      ),
      e2eTraceSnapshotFileEntry(
        'backend-request-req_graphql_slow.json',
        '/tmp/traces/backend-request-req_graphql_slow.json',
        {
          source: 'backend',
          requestId: 'req_graphql_slow',
          issues: [
            e2eIssueRecord({
              code: 'SEARCH_TOKENS_WEB_SLA_EXCEEDED',
              message: 'slow search',
              requestId: 'req_graphql_slow',
              context: { graphqlOperation: 'SearchTokensWeb', url: '/v1/graphql' },
            }),
          ],
          summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
        },
      ),
    ]

    const matched = findE2eTraceSnapshotsForFailure(
      {
        suite: 'Universal search bar',
        test: 'should yield clickable result',
        failureReason: 'SearchTokensWeb failed: status=503 query=uni',
      },
      snapshots,
    )

    expect(matched.inferredGraphqlOperation).toBe('SearchTokensWeb')
    expect(matched.backend?.fileName).toContain('backend-request-req_graphql_slow')
  })

  it('should link frontend and backend snapshots by tx hash when requestId is missing', () => {
    const hash = '0xabc123def456'
    const snapshots: E2eTraceSnapshotFileEntry[] = [
      e2eTraceSnapshotFileEntry(
        'SwapLogging.e2e.test.ts-tts.json',
        '/tmp/traces/SwapLogging.e2e.test.ts-tts.json',
        {
          source: 'frontend',
          issues: [
            e2eIssueRecord({
              code: 'SWAP_TTS_AMPLITUDE_MISSING',
              message: 'Amplitude missing',
              context: { hash, eventType: 'Swap Transaction Completed' },
            }),
          ],
          summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
        },
      ),
      e2eTraceSnapshotFileEntry(
        'backend-request-amp_xyz.json',
        '/tmp/traces/backend-request-amp_xyz.json',
        {
          source: 'backend',
          issues: [
            e2eIssueRecord({
              code: 'AMPLITUDE_PROXY_INGEST',
              message: 'ingested',
              context: { hashes: [hash], eventTypes: ['Swap Transaction Completed'] },
            }),
          ],
          summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
        },
      ),
    ]

    const matched = findE2eTraceSnapshotsForFailure(
      { suite: 'Swap Logging', test: 'tts' },
      snapshots,
    )

    expect(matched.linkedTxHashes).toEqual([hash])
    expect(matched.backend?.fileName).toContain('backend-request-amp_xyz')
  })
})

describe('formatE2eTraceSummaryForSlack', () => {
  it('should format swap toast/amplitude issue context lines', () => {
    const summary = formatE2eTraceSummaryForSlack({
      source: 'frontend',
      issues: [
        e2eIssueRecord({
          code: 'SWAP_CONFIRMED_TOAST_MISSING',
          message: 'toast missing',
          context: { hash: '0xdeadbeef01', formReady: true, dismissMs: 10000 },
        }),
        e2eIssueRecord({
          code: 'SWAP_TTS_AMPLITUDE_EMITTED',
          message: 'emitted',
          context: {
            eventType: 'Swap Transaction Completed',
            hash: '0xdeadbeef01',
            time_to_swap: 1200,
          },
        }),
      ],
      summary: {
        spanCount: 0,
        issueCount: 2,
        slowestSpans: [],
        recentIssues: [{ code: 'SWAP_CONFIRMED_TOAST_MISSING', message: 'toast missing' }],
      },
    })

    expect(summary).toContain('SWAP_CONFIRMED_TOAST_MISSING')
    expect(summary).toMatch(/SWAP SWAP_CONFIRMED_TOAST_MISSING/)
    expect(summary).toContain('formReady=1')
    expect(summary).toContain('SWAP_TTS_AMPLITUDE_EMITTED')
    expect(summary).toContain('tts=1200ms')
  })
})

describe('collectTxHashesFromSnapshot', () => {
  it('should collect hashes from issue context and hashes arrays', () => {
    expect(
      collectTxHashesFromSnapshot({
        issues: [{ context: { hash: '0xAAA' } }, { context: { hashes: ['0xBBB', '0xaaa'] } }],
      }),
    ).toEqual(['0xaaa', '0xbbb'])
  })
})

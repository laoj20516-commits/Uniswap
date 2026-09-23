import { describe, expect, it } from '@jest/globals'
import { buildE2eTraceIngestSummary } from 'utilities/src/e2e/buildSummary'

describe('buildE2eTraceIngestSummary', () => {
  it('should rank slowest spans and include requestId in recent issues', () => {
    const summary = buildE2eTraceIngestSummary(
      [
        { name: 'a', op: 'quote', durationMs: 10, recordedAt: 1, path: '/', href: '/' },
        { name: 'b', op: 'swap.classic', durationMs: 50, recordedAt: 2, path: '/', href: '/' },
      ],
      [
        {
          severity: 'error',
          code: 'SWAP_FAIL',
          message: 'boom',
          recordedAt: 3,
          path: '/swap',
          href: 'http://localhost/swap',
          source: 'frontend',
          requestId: 'req_abc',
        },
      ],
    )
    expect(summary.slowestSpans[0]?.durationMs).toBe(50)
    expect(summary.recentIssues[0]?.requestId).toBe('req_abc')
    expect(summary.recentIssues[0]?.source).toBe('frontend')
  })
})

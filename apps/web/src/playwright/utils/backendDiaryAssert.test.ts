/**
 * @jest-environment jsdom
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  findBackendDiaryByIssueCode,
  hasBackendDiaryArtifacts,
  readAmplitudeDiarySummary,
} from 'playwright/utils/backendDiaryAssert'

describe('backendDiaryAssert', () => {
  const savedEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...savedEnv }
  })

  it('should find AMPLITUDE_PROXY_INGEST and summarize jsonl from a run dir', () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-assert-'))
    const tracesDir = path.join(tmpRunDir, 'traces')
    fs.mkdirSync(tracesDir, { recursive: true })
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir
    process.env.PLAYWRIGHT_E2E = '1'

    fs.writeFileSync(
      path.join(tracesDir, 'amplitude-events.jsonl'),
      `${JSON.stringify({ recordedAt: 1, event_type: 'Swap Transaction Completed' })}\n`,
      'utf8',
    )
    fs.writeFileSync(
      path.join(tracesDir, 'backend-request-amp.json'),
      JSON.stringify({
        timestamp: 1,
        path: '/v1/amplitude-proxy',
        href: '/v1/amplitude-proxy',
        gitCommitHash: null,
        source: 'backend',
        requestId: 'amp',
        spans: [],
        issues: [
          {
            severity: 'warn',
            code: 'AMPLITUDE_PROXY_INGEST',
            message: 'ingested',
            recordedAt: 1,
            path: '/v1/amplitude-proxy',
            href: '/v1/amplitude-proxy',
            context: { processRole: 'full-backend', listenPort: 4000, eventTypes: ['Swap Transaction Completed'] },
          },
        ],
        measures: [],
        summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
      }),
      'utf8',
    )

    expect(hasBackendDiaryArtifacts(tmpRunDir)).toBe(true)
    expect(findBackendDiaryByIssueCode('AMPLITUDE_PROXY_INGEST', tmpRunDir)).toHaveLength(1)
    const amp = readAmplitudeDiarySummary(tmpRunDir)
    expect(amp.jsonlEventTypes).toContain('Swap Transaction Completed')
    expect(amp.proxyIngestCount).toBe(1)

    fs.rmSync(tmpRunDir, { recursive: true, force: true })
  })
})

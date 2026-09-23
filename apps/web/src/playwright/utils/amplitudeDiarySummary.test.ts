import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { summarizeAmplitudeDiaryArtifacts } from 'playwright/utils/e2eTraceRunDiaryContext'

describe('summarizeAmplitudeDiaryArtifacts', () => {
  it('should summarize harness jsonl and AMPLITUDE_PROXY_INGEST snapshots', () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-amp-meta-'))
    const tracesDir = path.join(tmpRunDir, 'traces')
    fs.mkdirSync(tracesDir, { recursive: true })
    fs.writeFileSync(
      path.join(tracesDir, 'amplitude-events.jsonl'),
      `${JSON.stringify({ recordedAt: 1, event_type: 'Swap Transaction Completed', event_properties: { hash: '0x1' } })}\n`,
      'utf8',
    )
    fs.writeFileSync(
      path.join(tracesDir, 'backend-request-amp1.json'),
      JSON.stringify({
        timestamp: 1,
        path: '/v1/amplitude-proxy',
        href: '/v1/amplitude-proxy',
        gitCommitHash: null,
        source: 'backend',
        requestId: 'amp1',
        spans: [],
        issues: [
          {
            severity: 'warn',
            code: 'AMPLITUDE_PROXY_INGEST',
            message: 'ingested',
            recordedAt: 1,
            path: '/v1/amplitude-proxy',
            href: '/v1/amplitude-proxy',
            context: { eventTypes: ['Swap Transaction Completed'] },
          },
        ],
        measures: [],
        summary: { spanCount: 0, issueCount: 1, slowestSpans: [], recentIssues: [] },
      }),
      'utf8',
    )

    const meta = summarizeAmplitudeDiaryArtifacts(tmpRunDir)
    expect(meta.some((m) => m.key === 'Amplitude jsonl' && m.value.includes('1 event'))).toBe(true)
    expect(meta.some((m) => m.key === 'Amplitude proxy ingest')).toBe(true)

    fs.rmSync(tmpRunDir, { recursive: true, force: true })
  })
})

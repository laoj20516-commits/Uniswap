import { afterEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { recordE2eBackendIssue, recordE2eBackendTrace } from 'utilities/src/e2e/recordBackendIssue'

describe('recordE2eBackendIssue', () => {
  const savedEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...savedEnv }
  })

  it('should write backend-request snapshot under PLAYWRIGHT_RUN_DIR/traces', () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-traces-'))
    process.env.PLAYWRIGHT_E2E = '1'
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir

    const filePath = recordE2eBackendIssue({
      severity: 'warn',
      code: 'HTTP_404',
      message: 'GET /v1/quote → 404',
      requestId: 'req_test_1',
      method: 'GET',
      url: '/v1/quote',
      statusCode: 404,
      processRole: 'full-backend',
      listenPort: 4000,
    })

    expect(filePath).toBe(path.join(tmpRunDir, 'traces', 'backend-request-req_test_1.json'))
    const snapshot = JSON.parse(fs.readFileSync(filePath!, 'utf8'))
    expect(snapshot.source).toBe('backend')
    expect(snapshot.requestId).toBe('req_test_1')
    expect(snapshot.issues[0]?.context?.requestId).toBe('req_test_1')
    expect(snapshot.issues[0]?.context?.processRole).toBe('full-backend')
    expect(snapshot.issues[0]?.context?.listenPort).toBe(4000)
    expect(snapshot.issues[0]?.context?.pathname).toBe('/v1/quote')

    fs.rmSync(tmpRunDir, { recursive: true, force: true })
  })

  it('should merge issues and spans for the same requestId instead of overwriting', () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-traces-merge-'))
    process.env.PLAYWRIGHT_E2E = '1'
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir

    recordE2eBackendTrace({
      severity: 'warn',
      code: 'RPC_PROXY_COMPLETED',
      message: 'RPC proxy upstream success',
      requestId: 'req_merge_1',
      url: '/api/rpc?chainId=1',
      span: { name: 'rpc.proxy', op: 'http.client', durationMs: 120, data: { rpcMethod: 'eth_call' } },
    })
    const filePath = recordE2eBackendIssue({
      severity: 'warn',
      code: 'HTTP_SLOW',
      message: 'POST /api/rpc?chainId=1 → 200 (7339ms)',
      requestId: 'req_merge_1',
      url: '/api/rpc?chainId=1',
      context: { rpcMethod: 'eth_call' },
    })

    const snapshot = JSON.parse(fs.readFileSync(filePath!, 'utf8'))
    expect(snapshot.spans.some((s: { name: string }) => s.name === 'rpc.proxy')).toBe(true)
    expect(snapshot.issues.map((i: { code: string }) => i.code)).toEqual(
      expect.arrayContaining(['RPC_PROXY_COMPLETED', 'HTTP_SLOW']),
    )
    expect(snapshot.summary.issueCount).toBe(2)

    fs.rmSync(tmpRunDir, { recursive: true, force: true })
  })
})

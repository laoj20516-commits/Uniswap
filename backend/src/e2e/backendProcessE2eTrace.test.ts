import { afterEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { emitBackendHttpE2eTrace, setBackendE2eProcessIdentity } from './backendProcessE2eTrace.js'

describe('emitBackendHttpE2eTrace', () => {
  const savedEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...savedEnv }
  })

  it('should noop when PLAYWRIGHT_RUN_DIR is unset and not Playwright E2E', () => {
    delete process.env.PLAYWRIGHT_E2E
    delete process.env.IS_E2E_TEST
    delete process.env.PLAYWRIGHT_RUN_DIR
    const filePath = emitBackendHttpE2eTrace({
      role: 'rpc-stub',
      port: 4001,
      method: 'POST',
      url: '/api/rpc?chainId=1',
      status: 200,
      durationMs: 12,
      code: 'RPC_PROXY_COMPLETED',
      requestId: 'rpc_noop_1',
    })
    expect(filePath).toBeNull()
  })

  it('should write backend-request snapshot with processRole and listenPort', () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-backend-proc-'))
    process.env.PLAYWRIGHT_E2E = '1'
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir
    setBackendE2eProcessIdentity({ role: 'rpc-stub', listenPort: 4001 })

    const filePath = emitBackendHttpE2eTrace({
      method: 'POST',
      url: '/api/rpc?chainId=1',
      status: 200,
      durationMs: 15,
      code: 'RPC_PROXY_COMPLETED',
      requestId: 'rpc_ok_1',
      correlationId: 'corr_1',
    })

    expect(filePath).toBe(path.join(tmpRunDir, 'traces', 'backend-request-rpc_ok_1.json'))
    const snapshot = JSON.parse(fs.readFileSync(filePath!, 'utf8')) as {
      issues: Array<{ context?: Record<string, unknown> }>
    }
    expect(snapshot.issues[0]?.context?.processRole).toBe('rpc-stub')
    expect(snapshot.issues[0]?.context?.listenPort).toBe(4001)
    expect(snapshot.issues[0]?.context?.pathname).toBe('/api/rpc')
    expect(snapshot.issues[0]?.context?.correlationId).toBe('corr_1')

    fs.rmSync(tmpRunDir, { recursive: true, force: true })
  })
})

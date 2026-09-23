/**
 * Permit2 route → Playwright diary (`backend-request-*.json`).
 * Mirrors `amplitudeProxy.e2eDiary.test.ts`; mocks ORM like `permit2.test.ts`.
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals'
import express from 'express'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { Permit2E2eIssueCode } from 'utilities/src/e2e/backendHttpForensics.js'
import { setBackendE2eProcessIdentity } from '../e2e/backendProcessE2eTrace.js'

jest.mock('../ormconfig.js', () => ({
  __esModule: true,
  default: {
    getRepository: jest.fn(),
  },
}))

jest.mock('@ethersproject/contracts', () => ({
  Contract: jest.fn(),
}))

jest.mock('../utils/permit2SubmitVerify.js', () => {
  const actual = jest.requireActual<typeof import('../utils/permit2SubmitVerify.js')>(
    '../utils/permit2SubmitVerify.js',
  )
  return {
    isFullPermitData: actual.isFullPermitData,
    parsePositiveChainId: actual.parsePositiveChainId,
    verifyPermit2Submittal: jest.fn(),
  }
})

import permit2Router from './permit2.js'

describe('permit2 E2E diary', () => {
  const savedEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...savedEnv }
  })

  it('should write PERMIT2_STATUS_COMPLETED and PERMIT2_HEALTH_COMPLETED when Playwright E2E', async () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-permit2-'))
    process.env.PLAYWRIGHT_E2E = '1'
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir
    process.env.PERMIT2_ALWAYS_SIGN = 'true'
    setBackendE2eProcessIdentity({ role: 'full-backend', listenPort: 4000 })

    const app = express()
    app.use(express.json())
    app.use('/api/permit2', permit2Router)

    await request(app).get('/api/permit2/health').expect(200)
    await request(app)
      .get('/api/permit2/status')
      .query({
        address: '0x1111111111111111111111111111111111111111',
        chainId: '1',
        token: '0x2222222222222222222222222222222222222222',
      })
      .set('x-request-id', 'permit2_status_1')
      .expect(200)

    const tracesDir = path.join(tmpRunDir, 'traces')
    const files = fs.readdirSync(tracesDir).filter((f) => f.startsWith('backend-request-'))
    expect(files.length).toBeGreaterThanOrEqual(2)

    const codes = files.flatMap((file) => {
      const snapshot = JSON.parse(fs.readFileSync(path.join(tracesDir, file), 'utf8')) as {
        issues: Array<{ code: string; context?: Record<string, unknown> }>
      }
      return snapshot.issues.map((issue) => issue.code)
    })

    expect(codes).toContain(Permit2E2eIssueCode.HealthCompleted)
    expect(codes).toContain(Permit2E2eIssueCode.StatusCompleted)

    const statusSnap = files
      .map(
        (file) =>
          JSON.parse(fs.readFileSync(path.join(tracesDir, file), 'utf8')) as {
            issues: Array<{ code: string; context?: Record<string, unknown> }>
          },
      )
      .find((snap) => snap.issues[0]?.code === Permit2E2eIssueCode.StatusCompleted)
    expect(statusSnap?.issues[0]?.context?.processRole).toBe('full-backend')
    expect(statusSnap?.issues[0]?.context?.handler).toBe('status')

    fs.rmSync(tmpRunDir, { recursive: true, force: true })
  })
})

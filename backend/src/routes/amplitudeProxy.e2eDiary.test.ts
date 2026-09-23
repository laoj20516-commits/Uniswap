import { afterEach, describe, expect, it } from '@jest/globals'
import express from 'express'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import request from 'supertest'
import { setBackendE2eProcessIdentity } from '../e2e/backendProcessE2eTrace.js'
import amplitudeProxyRouter from './amplitudeProxy.js'

describe('amplitudeProxy E2E diary', () => {
  const savedEnv = { ...process.env }

  afterEach(() => {
    process.env = { ...savedEnv }
  })

  it('should write AMPLITUDE_PROXY_INGEST with processRole when Playwright E2E', async () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-amp-'))
    process.env.PLAYWRIGHT_E2E = '1'
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir
    setBackendE2eProcessIdentity({ role: 'full-backend', listenPort: 4000 })

    const app = express()
    app.use(express.json())
    app.use('/v1/amplitude-proxy', amplitudeProxyRouter)

    const res = await request(app)
      .post('/v1/amplitude-proxy/')
      .set('x-request-id', 'amp_req_1')
      .set('x-correlation-id', 'amp_corr_1')
      .send({
        events: [
          {
            event_type: 'Swap Transaction Completed',
            event_properties: { hash: '0xabc' },
          },
        ],
      })
      .expect(200)

    expect(res.body.code).toBe(200)
    expect(res.body.events_ingested).toBe(1)

    const tracesDir = path.join(tmpRunDir, 'traces')
    const files = fs.readdirSync(tracesDir).filter((f) => f.startsWith('backend-request-'))
    expect(files.length).toBeGreaterThanOrEqual(1)
    const snapshot = JSON.parse(fs.readFileSync(path.join(tracesDir, files[0]!), 'utf8')) as {
      issues: Array<{ code: string; context?: Record<string, unknown> }>
    }
    expect(snapshot.issues[0]?.code).toBe('AMPLITUDE_PROXY_INGEST')
    expect(snapshot.issues[0]?.context?.processRole).toBe('full-backend')
    expect(snapshot.issues[0]?.context?.listenPort).toBe(4000)
    expect(snapshot.issues[0]?.context?.eventTypes).toEqual(['Swap Transaction Completed'])

    fs.rmSync(tmpRunDir, { recursive: true, force: true })
  })
})

/**
 * Local Amplitude/Telemetry Proxy
 *
 * Noop endpoint for analytics when using local backend.
 * Accepts Amplitude-style requests and returns 200 without forwarding to external services.
 * Under Playwright E2E, writes a diary snapshot so ingest is visible without browser harness.
 */

import type { Request, Response } from 'express'
import { Router as ExpressRouter } from 'express'
import { randomUUID } from 'node:crypto'
import { AMPLITUDE_PROXY_E2E_ISSUE_CODE } from 'utilities/src/e2e/swapForensics.js'
import { isPlaywrightE2eRuntime } from 'utilities/src/e2e/runDiaryPath.js'
import {
  emitBackendHttpE2eTrace,
  resolveBackendE2eCorrelationId,
  resolveBackendE2eRequestId,
} from '../e2e/backendProcessE2eTrace.js'
import { getLogger } from '../utils/logger.js'

const router = ExpressRouter()

router.use((_req: Request, res: Response, next) => {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('access-control-allow-headers', 'Content-Type, Authorization, X-API-Key')
  res.setHeader('access-control-allow-credentials', 'true')
  next()
})

router.options('*', (_req: Request, res: Response) => {
  res.status(200).end()
})

router.all('*', (req: Request, res: Response) => {
  if (process.env.NODE_ENV === 'development') {
    getLogger().debug('Amplitude proxy (local noop)', {
      method: req.method,
      path: req.path,
      contentType: req.headers['content-type'],
    })
  }
  // @amplitude/analytics-core 用 responseJSON.code 判断 Status；缺省则 code=0 → Status.Unknown → 控制台刷屏。
  // 与 Amplitude HTTP API 成功体对齐：code 200 + events_ingested + server_upload_time
  let eventsIngested = 0
  const eventTypes: string[] = []
  const hashes: string[] = []
  const body = req.body as Record<string, unknown> | undefined
  if (body && typeof body === 'object') {
    const ev = body.events
    if (Array.isArray(ev)) {
      eventsIngested = ev.length
      for (const raw of ev) {
        if (!raw || typeof raw !== 'object') {
          continue
        }
        const event = raw as { event_type?: unknown; event_properties?: Record<string, unknown> }
        if (typeof event.event_type === 'string') {
          eventTypes.push(event.event_type)
        }
        const hash = event.event_properties?.hash
        if (typeof hash === 'string' && hash.length > 0 && !hashes.includes(hash)) {
          hashes.push(hash)
        }
      }
    }
  }

  if (isPlaywrightE2eRuntime() && eventsIngested > 0) {
    const headers = req.headers as Record<string, string | string[] | undefined>
    const requestId = resolveBackendE2eRequestId(headers, `amp_${randomUUID().slice(0, 12)}`)
    const correlationId = resolveBackendE2eCorrelationId(headers)
    emitBackendHttpE2eTrace({
      method: req.method,
      url: req.originalUrl || req.url || '/v1/amplitude-proxy',
      status: 200,
      durationMs: 0,
      code: AMPLITUDE_PROXY_E2E_ISSUE_CODE,
      message: `Amplitude proxy ingested ${eventsIngested} event(s)`,
      requestId,
      ...(correlationId ? { correlationId } : {}),
      severity: 'warn',
      spanName: 'amplitude.proxy.ingest',
      spanOp: 'amplitude.proxy',
      context: {
        eventsIngested,
        eventTypes,
        ...(hashes.length ? { hashes } : {}),
      },
    })
  }

  const now = Date.now()
  res.status(200).json({
    code: 200,
    events_ingested: eventsIngested,
    payload_size_bytes: 0,
    server_upload_time: now,
  })
})

export default router

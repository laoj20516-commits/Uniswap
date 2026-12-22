/**
 * Local Amplitude/Telemetry Proxy
 *
 * Noop endpoint for analytics when using local backend.
 * Accepts Amplitude-style requests and returns 200 without forwarding to external services.
 */

import type { Request, Response } from 'express'
import { Router as ExpressRouter } from 'express'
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
  // 与 Amplitude HTTP API 成功体对齐：code 200 + events_ingested + server_upload_time（见 node_modules/@amplitude/analytics-core/transports/base.js）
  let eventsIngested = 0
  const body = req.body as Record<string, unknown> | undefined
  if (body && typeof body === 'object') {
    const ev = body.events
    if (Array.isArray(ev)) {
      eventsIngested = ev.length
    }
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

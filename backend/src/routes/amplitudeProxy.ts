/**
 * Local Amplitude/Telemetry Proxy
 *
 * Noop endpoint for analytics when using local backend.
 * Accepts Amplitude-style requests and returns 200 without forwarding to external services.
 */

import type { Request, Response } from 'express'
import { Router as ExpressRouter } from 'express'
import { logger } from '../utils/logger.js'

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
    logger.debug('Amplitude proxy (local noop)', {
      method: req.method,
      path: req.path,
      contentType: req.headers['content-type'],
    })
  }
  res.status(200).json({ success: true, local: true })
})

export default router

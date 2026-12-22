/**
 * GET /api/config/diagnostics
 * Mirrors apps/web/functions/api/config/diagnostics/[[index]].ts for Playwright E2E + local backend.
 */

import express from 'express'
import { config } from '../../../../config/env.js'
import { exportConfigDiagnostics, revalidateConfig } from './configDiagnostics.js'

const router = express.Router()

router.get('/api/config/diagnostics', async (req, res) => {
  try {
    const isInternal = req.headers['x-internal'] === 'true'
    if (!config.IS_DEVELOPMENT && !isInternal) {
      return res.status(403).send('Forbidden')
    }

    const diagnostics = exportConfigDiagnostics()
    const shouldRevalidate = req.query.revalidate === 'true'
    const origin =
      typeof req.query.origin === 'string' && req.query.origin.trim()
        ? req.query.origin.trim()
        : `${req.protocol}://${req.get('host')}`

    const revalidation = shouldRevalidate ? await revalidateConfig({ origin }) : undefined

    return res.json({
      version: '1.0',
      generatedAt: new Date().toISOString(),
      environment: config.IS_DEVELOPMENT ? 'development' : 'production',
      diagnostics,
      ...(revalidation ? { revalidation } : {}),
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return res.status(500).json({
      error: 'Internal Server Error',
      message,
      timestamp: new Date().toISOString(),
    })
  }
})

export default router

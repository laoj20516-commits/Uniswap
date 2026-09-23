/**
 * Playwright webServer polls `/health` while the full Express graph loads (60–120s locally).
 * Bind a minimal probe first (HTTP 503) so the process stays alive and Playwright keeps waiting.
 */
import express from 'express'
import { createServer, type Server } from 'node:http'
import { getLogger } from './logger.js'

let probeServer: Server | null = null

export async function startPlaywrightEarlyHealthProbe(port: number, host: string): Promise<void> {
  if (process.env.PLAYWRIGHT_E2E !== '1') {
    return
  }
  if (probeServer) {
    return
  }

  const app = express()
  app.get(['/health', '/healthz'], (_req, res) => {
    res.status(503).json({ ok: false, status: 'starting' })
  })
  app.get('/health/explore', (_req, res) => {
    res.status(503).json({ ok: false, status: 'starting' })
  })
  app.get('/health/startup', (_req, res) => {
    res.status(503).json({ ok: false, status: 'starting' })
  })

  probeServer = createServer(app)
  await new Promise<void>((resolve, reject) => {
    probeServer!.once('error', reject)
    probeServer!.listen(port, host, () => resolve())
  })

  getLogger().info('[playwright-health] Early /health probe listening (503 until main server binds)', {
    port,
    host,
  })
}

export async function stopPlaywrightEarlyHealthProbe(): Promise<void> {
  if (!probeServer) {
    return
  }
  await new Promise<void>((resolve, reject) => {
    probeServer!.close((err) => (err ? reject(err) : resolve()))
  })
  probeServer = null
}

/**
 * Poll E2E stack readiness and log phased progress to wrapper stdout.
 * Playwright webServer shows these lines while health probes wait (backend child logs stay drained).
 */
import fs from 'node:fs'
import path from 'node:path'
import { appendDiarySummaryStep, resolvePlaywrightRunDiaryRunDirFromPointer, stepStatus } from './run-diary.cjs'
import { E2E_OFFICIAL_COMMANDS, E2E_OFFICIAL_STACK_READY_SIGNAL } from './e2e-official-stack-flow.mjs'
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'

ensurePlaywrightLoopbackBypassesProxy()

/**
 * @param {string} url
 * @param {number} timeoutMs
 * @returns {Promise<{ ok: boolean; status: number | null; body: unknown; error: string | null }>}
 */
async function probeUrl(url, timeoutMs = 10000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    const contentType = res.headers.get('content-type') || ''
    let body = null
    if (contentType.includes('application/json')) {
      try {
        body = await res.json()
      } catch {
        body = null
      }
    }
    return { ok: res.ok, status: res.status, body, error: null }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const error = /timeout|aborted|timed out/i.test(message) ? 'timeout' : 'unreachable'
    return { ok: false, status: null, body: null, error }
  }
}

/**
 * @param {{
 *   serviceName: string
 *   probes: Array<{ label: string; url: string; required?: boolean }>
 *   intervalMs?: number
 * }} options
 * @returns {{ stop: () => void }}
 */
export function startE2eStackReadinessReporter({ serviceName, probes, intervalMs = 5000 }) {
  const startedMs = Date.now()
  let stopped = false
  let loggedOk = false
  let lastLine = ''

  const tick = async () => {
    if (stopped) {
      return
    }
    const elapsedSec = Math.round((Date.now() - startedMs) / 1000)
    const parts = []
    let allRequiredOk = true

    for (const probe of probes) {
      const { ok, status, body, error } = await probeUrl(probe.url)
      const required = probe.required !== false
      if (required && !ok) {
        allRequiredOk = false
      }
      const statusText = status == null ? error || 'unreachable' : String(status)
      const detail =
        body && typeof body === 'object' && body !== null && 'status' in body
          ? `(${String(body.status)})`
          : body &&
              typeof body === 'object' &&
              body !== null &&
              'explore' in body &&
              body.explore &&
              typeof body.explore === 'object'
            ? `(phase=${String(body.explore.phase ?? '?')}, chain=${String(body.explore.currentChainId ?? '-')}, done=${Array.isArray(body.explore.completedChainIds) ? body.explore.completedChainIds.join(',') || '-' : '-'})`
            : ''
      parts.push(`${probe.label}=${statusText}${detail}`)
    }

    const line = `[${serviceName}] stack readiness ${elapsedSec}s | ${parts.join(' | ')}`
    if (line !== lastLine) {
      lastLine = line
      console.log(line)
    }

    if (allRequiredOk && !loggedOk) {
      loggedOk = true
      stopped = true
      clearInterval(timer)
      console.log(`[${serviceName}] ${E2E_OFFICIAL_STACK_READY_SIGNAL} (${elapsedSec}s)`)
      if (serviceName === 'Frontend') {
        console.log(
          `[E2E stack] Frontend ready — keep this terminal open (stack stays running). In another terminal: ${E2E_OFFICIAL_COMMANDS.preflight} then ${E2E_OFFICIAL_COMMANDS.test}`,
        )
      }
      const runDir = process.env.PLAYWRIGHT_RUN_DIR?.trim() || resolvePlaywrightRunDiaryRunDirFromPointer()
      if (runDir) {
        const summaryTsv = path.join(runDir, 'summary.tsv')
        const logPath = path.join(runDir, 'logs', `${String(serviceName).toLowerCase().replace(/\s+/g, '-')}.log`)
        if (fs.existsSync(summaryTsv)) {
          appendDiarySummaryStep(
            summaryTsv,
            `stack-${String(serviceName).toLowerCase().replace(/\s+/g, '-')}`,
            stepStatus(0),
            0,
            logPath,
          )
        }
      }
    }
  }

  void tick()
  const timer = setInterval(() => {
    void tick()
  }, intervalMs)

  return {
    stop: () => {
      stopped = true
      clearInterval(timer)
    },
  }
}

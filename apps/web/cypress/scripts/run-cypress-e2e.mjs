#!/usr/bin/env node
/**
 * General Cypress E2E harness (Playwright webServer parity):
 * free ports → upstream fork → backend (tsx) → CRA frontend → `cypress run`.
 *
 * Artifacts: `cypress/.tmp/cypress-e2e/<YYYYMMDD-HHMMSS>/` + stable `test-results/cypress/`.
 *
 * Skip auto-start when stack is already up (local) or when explicitly disabled:
 *   CYPRESS_SKIP_WEB_SERVER=1
 *   CYPRESS_SKIP_BACKEND=1
 *
 * Usage (from apps/web):
 *   node cypress/scripts/run-cypress-e2e.mjs [--spec …] [other cypress passthrough]
 */
import net from 'node:net'
import { spawnSync } from 'node:child_process'
import {
  applyHardhatForkEnv,
  buildCypressSharedBrowserEnv,
  buildCypressWalletStackEnv,
  CYPRESS_HARDHAT_PORT,
  DEFAULT_UPSTREAM_RPC,
  loadForkEnvFromRepo,
} from './cypress-env.mjs'
import { ensureUpstreamForkRpc } from './ensure-upstream-fork.mjs'
import {
  acquireRunLock,
  appendSummaryStep,
  createHarnessRunDir,
  finalizeHarnessRun,
  logNote,
  openStepLog,
  releaseRunLock,
  stepStatus,
} from './harness-results.mjs'
import { logStepNote, shutdownHarnessChildren, spawnWithHarnessLog } from './harness-utils.mjs'
import { appsWebRoot, cypressE2eSpecGlobs, freeAnvilPortsScript, resolveCypressPassthroughArgs, runCypressScript } from './cypress-paths.mjs'
import {
  E2E_TRM_HEALTH_PROBE_ADDRESS,
  probeHttpReachable,
  resolveBackendPort,
} from '../../playwright/resolve-e2e-urls.mjs'
import { spawnCypressWalletBackend, spawnCypressWalletFrontendCra } from './spawn-stack.mjs'

const BACKEND_PORT = resolveBackendPort()
const WEB_PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000
const RUN_TYPE = 'cypress-e2e'
const SUMMARY_TITLE = 'Cypress E2E Summary'

const skipWebServer =
  process.env.CYPRESS_SKIP_WEB_SERVER === '1' || process.env.CYPRESS_SKIP_WEB_SERVER === 'true'
const skipBackend =
  process.env.CYPRESS_SKIP_BACKEND === '1' || process.env.CYPRESS_SKIP_BACKEND === 'true'
const reuseExistingServer = process.env.CI !== 'true'

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function isPortFree(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen({ host, port, exclusive: true }, () => {
      server.close(() => resolve(true))
    })
  })
}

async function waitForTcp(host, port, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const ok = await new Promise((resolve) => {
      const socket = net.createConnection({ host, port }, () => {
        socket.destroy()
        resolve(true)
      })
      socket.on('error', () => resolve(false))
    })
    if (ok) return
    await sleep(500)
  }
  throw new Error(`Timeout waiting for ${label} at ${host}:${port}`)
}

async function waitForFrontendHttpReady(baseUrl, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(baseUrl, { signal: AbortSignal.timeout(10_000) })
      if (res.ok) return
    } catch {
      // retry
    }
    await sleep(2000)
  }
  throw new Error(`Timeout waiting for frontend HTTP 200 at ${baseUrl}`)
}

async function waitForBackendHttpReady(port, timeoutMs) {
  const base = `http://127.0.0.1:${port}`
  const checks = [
    { label: 'permit2 health', url: `${base}/api/permit2/health` },
    {
      label: 'unitags address',
      url: `${base}/api/unitags/address?address=${E2E_TRM_HEALTH_PROBE_ADDRESS}`,
    },
    {
      label: 'trm screen',
      url: `${base}/api/v1/screen`,
      method: 'POST',
      body: JSON.stringify({ address: E2E_TRM_HEALTH_PROBE_ADDRESS }),
    },
  ]

  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    let allOk = true
    for (const check of checks) {
      try {
        const res = await fetch(check.url, {
          method: check.method ?? 'GET',
          headers: check.body ? { 'content-type': 'application/json' } : undefined,
          body: check.body,
          signal: AbortSignal.timeout(15_000),
        })
        if (res.status === 404) {
          allOk = false
          break
        }
      } catch {
        allOk = false
        break
      }
    }
    if (allOk) return
    await sleep(2000)
  }
  throw new Error(
    `Timeout waiting for full backend at ${base} — expected permit2, unitags, TRM screen`,
  )
}

function cleanupHarnessPorts(startedBackend, startedFrontend) {
  const ports = ['8545', '8546']
  if (startedBackend) ports.push(String(BACKEND_PORT))
  if (startedFrontend) ports.push(String(WEB_PORT))
  spawnSync(process.execPath, [freeAnvilPortsScript, `--ports=${ports.join(',')}`], {
    cwd: appsWebRoot,
    stdio: 'ignore',
    shell: false,
    windowsHide: true,
  })
}

function runFreePortsStep(logDir, summaryTsv, { freeBackend, freeFrontend }) {
  const { logPath, logStream } = openStepLog(logDir, 'free-ports')
  logStepNote('free-ports', 'RUNNING')
  const ports = ['8545', '8546']
  if (freeBackend) ports.push(String(BACKEND_PORT))
  if (freeFrontend) ports.push(String(WEB_PORT))
  const result = spawnSync(process.execPath, [freeAnvilPortsScript, `--ports=${ports.join(',')}`], {
    cwd: appsWebRoot,
    encoding: 'utf8',
    shell: false,
    windowsHide: true,
  })
  const exitCode = result.status ?? 1
  const log =
    (result.stdout || '') +
    (result.stderr ? (result.stdout ? '\n' : '') + result.stderr : '')
  logStream.write(log || `(no output, exit=${exitCode})\n`)
  logStream.end()
  const status = stepStatus(exitCode)
  appendSummaryStep(summaryTsv, 'free-ports', status, exitCode, logPath)
  logNote(`    ${status} (exit=${exitCode})`)
  if (status === 'FAIL') {
    throw new Error(`freeAnvilPorts failed with exit code ${exitCode}`)
  }
}

async function main() {
  loadForkEnvFromRepo()

  const run = createHarnessRunDir(RUN_TYPE)
  acquireRunLock(run.lockFile)
  logNote(`\nCypress E2E harness started. Output directory: ${run.runDir}`)

  const rawPassthroughArgs = process.argv.slice(2)
  const passthroughArgs = resolveCypressPassthroughArgs(rawPassthroughArgs)
  const usedDefaultSpec = !rawPassthroughArgs.some((arg, index) => {
    if (arg === '--spec') {
      return Boolean(rawPassthroughArgs[index + 1])
    }
    return arg.startsWith('--spec=')
  })
  if (usedDefaultSpec) {
    logNote(`Full Cypress suite: ${cypressE2eSpecGlobs} (override with --spec …)`)
  }
  const frontendOrigin = `http://127.0.0.1:${WEB_PORT}`
  const backendHealthUrl = `http://127.0.0.1:${BACKEND_PORT}/api/permit2/health`

  let upstreamPid
  const children = []
  let finishing = false
  let startedBackend = false
  let startedFrontend = false
  let startedUpstream = false

  function finishHarness(exitCode = 0) {
    if (finishing) {
      return
    }
    finishing = true
    if (startedBackend || startedFrontend) {
      shutdownHarnessChildren(children, startedUpstream ? upstreamPid : undefined)
      cleanupHarnessPorts(startedBackend, startedFrontend)
    } else if (startedUpstream) {
      shutdownHarnessChildren([], upstreamPid)
    }
    finalizeHarnessRun({
      runDir: run.runDir,
      summaryTsv: run.summaryTsv,
      summaryMd: run.summaryMd,
      lockFile: run.lockFile,
      title: SUMMARY_TITLE,
      exitCode,
    })
  }

  process.on('SIGINT', () => finishHarness(130))
  process.on('SIGTERM', () => finishHarness(143))

  try {
    const rpcUrl = process.env.CYPRESS_UPSTREAM_RPC_URL || DEFAULT_UPSTREAM_RPC
    const frontendAlreadyUp =
      skipWebServer || (reuseExistingServer && (await probeHttpReachable(frontendOrigin)))
    const backendAlreadyUp =
      skipBackend || (reuseExistingServer && (await probeHttpReachable(backendHealthUrl)))

    if (skipWebServer && !(await probeHttpReachable(frontendOrigin))) {
      throw new Error(
        `CYPRESS_SKIP_WEB_SERVER is set but frontend is not reachable at ${frontendOrigin}. ` +
          'Start the app (e.g. yarn start) or unset CYPRESS_SKIP_WEB_SERVER.',
      )
    }

    // cypress-hardhat always needs fork upstream (:9545) even when reusing FE/BE.
    logStepNote('upstream-fork', 'RUNNING')
    const autoStartedPid = await ensureUpstreamForkRpc(rpcUrl)
    if (autoStartedPid) {
      upstreamPid = autoStartedPid
      startedUpstream = true
      const { logPath, logStream } = openStepLog(run.logDir, 'upstream-fork')
      logStream.write(`Started upstream anvil pid=${autoStartedPid} at ${rpcUrl}\n`)
      logStream.end()
      appendSummaryStep(run.summaryTsv, 'upstream-fork', 'PASS', 0, logPath)
      logNote(`    PASS (pid=${autoStartedPid})`)
    } else {
      const { logPath, logStream } = openStepLog(run.logDir, 'upstream-fork')
      logStream.write(`Reusing upstream RPC at ${rpcUrl}\n`)
      logStream.end()
      appendSummaryStep(run.summaryTsv, 'upstream-fork', 'SKIPPED', 3, logPath)
      logNote('    SKIPPED (reusing existing RPC)')
    }

    const stackEnv = applyHardhatForkEnv(
      buildCypressWalletStackEnv({
        ...process.env,
        ...buildCypressSharedBrowserEnv({ PORT: String(WEB_PORT) }),
        PORT: String(WEB_PORT),
        BROWSER: 'none',
      }),
      rpcUrl,
    )

    const needStack = !frontendAlreadyUp || !backendAlreadyUp
    if (!needStack) {
      logNote('Reusing existing frontend + backend (Playwright reuseExistingServer parity).')
      const { logPath, logStream } = openStepLog(run.logDir, 'stack-reuse')
      logStream.write(`frontend=${frontendOrigin}\nbackend=${backendHealthUrl}\n`)
      logStream.end()
      appendSummaryStep(run.summaryTsv, 'stack-reuse', 'SKIPPED', 3, logPath)
    } else {
      runFreePortsStep(run.logDir, run.summaryTsv, {
        freeBackend: !backendAlreadyUp,
        freeFrontend: !frontendAlreadyUp,
      })

      if (!(await isPortFree('127.0.0.1', CYPRESS_HARDHAT_PORT))) {
        throw new Error(`Port ${CYPRESS_HARDHAT_PORT} is in use after freeAnvilPorts. Retry.`)
      }
      if (!(await isPortFree('127.0.0.1', 8546))) {
        throw new Error('Port 8546 is in use (cypress-hardhat Base node). Stop stale processes and retry.')
      }

      if (!backendAlreadyUp) {
        const backendLog = openStepLog(run.logDir, 'backend')
        logStepNote('backend', 'RUNNING')
        const backend = spawnCypressWalletBackend(stackEnv, backendLog.logStream)
        children.push(backend)
        startedBackend = true
        backend.on('exit', (code) => {
          backendLog.logStream.end()
          if (finishing) {
            return
          }
          const exitCode = code ?? 1
          const status = stepStatus(exitCode)
          appendSummaryStep(run.summaryTsv, 'backend', status, exitCode, backendLog.logPath)
          logNote(`    ${status} (exit=${exitCode})`)
          if (status === 'FAIL') {
            finishHarness(exitCode)
          }
        })

        await waitForTcp('127.0.0.1', BACKEND_PORT, 360_000, 'backend')
        await waitForBackendHttpReady(BACKEND_PORT, 360_000)
        appendSummaryStep(run.summaryTsv, 'backend-ready', 'PASS', 0, backendLog.logPath)
        logNote('    backend health checks PASS')
      } else {
        logNote('Reusing existing backend.')
      }

      if (!frontendAlreadyUp) {
        const frontendLog = openStepLog(run.logDir, 'frontend')
        logStepNote('frontend', 'RUNNING')
        const web = spawnCypressWalletFrontendCra(stackEnv, frontendLog.logStream)
        children.push(web)
        startedFrontend = true
        web.on('exit', (code) => {
          frontendLog.logStream.end()
          if (finishing) {
            return
          }
          const exitCode = code ?? 1
          const status = stepStatus(exitCode)
          appendSummaryStep(run.summaryTsv, 'frontend', status, exitCode, frontendLog.logPath)
          logNote(`    ${status} (exit=${exitCode})`)
          if (status === 'FAIL') {
            finishHarness(exitCode)
          }
        })

        await waitForTcp('127.0.0.1', WEB_PORT, 120_000, 'frontend port')
        await waitForFrontendHttpReady(frontendOrigin, 600_000)
        appendSummaryStep(run.summaryTsv, 'frontend-ready', 'PASS', 0, frontendLog.logPath)
        logNote('    frontend ready PASS')
      } else {
        logNote('Reusing existing frontend.')
      }
    }

    const cypressLog = openStepLog(run.logDir, 'cypress')
    logStepNote('cypress', `RUNNING args=${JSON.stringify(passthroughArgs)}`)
    const cypressEnv = {
      ...stackEnv,
      CYPRESS_baseUrl: frontendOrigin,
      CYPRESS_HARNESS_RESULTS_DIR: run.runDir,
    }
    const cypress = spawnWithHarnessLog(
      process.execPath,
      [runCypressScript, 'run', ...passthroughArgs],
      { cwd: appsWebRoot, shell: false, env: cypressEnv },
      cypressLog.logStream,
    )

    const exitCode = await new Promise((resolve) => {
      cypress.on('exit', (code) => resolve(code ?? 1))
    })
    cypressLog.logStream.end()
    const status = stepStatus(exitCode)
    appendSummaryStep(run.summaryTsv, 'cypress', status, exitCode, cypressLog.logPath)
    logNote(`    ${status} (exit=${exitCode})`)

    finishHarness(exitCode)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    logNote(`ERROR: ${message}`)
    const { logPath, logStream } = openStepLog(run.logDir, 'harness-error')
    logStream.write(`${message}\n`)
    logStream.end()
    appendSummaryStep(run.summaryTsv, 'harness', 'FAIL', 1, logPath)
    shutdownHarnessChildren(children, startedUpstream ? upstreamPid : undefined)
    if (startedBackend || startedFrontend) {
      cleanupHarnessPorts(startedBackend, startedFrontend)
    }
    releaseRunLock(run.lockFile)
    finalizeHarnessRun({
      runDir: run.runDir,
      summaryTsv: run.summaryTsv,
      summaryMd: run.summaryMd,
      title: SUMMARY_TITLE,
      exitCode: 1,
    })
  }
}

main()

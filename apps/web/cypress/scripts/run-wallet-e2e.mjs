#!/usr/bin/env node
/* global WebSocket -- Node 22+ global; GraphQL WS proxy readiness on static edge stack */
/**
 * Wallet Cypress E2E harness (production path):
 * free ports → upstream fork → **direct backend tsx** + web stack → Cypress specs.
 *
 * Artifacts (smart-order-router `.tmp` parity):
 *   cypress/.tmp/wallet-e2e/<YYYYMMDD-HHMMSS>/
 *     logs/{free-ports,backend,frontend,cypress}.log
 *     results.json
 *     results.xml
 *     summary.tsv
 *     summary.md
 *
 * Stable mirror (Playwright parity):
 *   test-results/cypress/results.{json,xml}
 *
 * Usage (from apps/web):
 *   yarn cypress:run:wallet
 *   yarn cypress:run:wallet --no-edge
 *   yarn cypress:run:wallet --spec cypress/e2e/wallet-dropdown.test.ts
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import net from 'node:net'
import { spawnSync } from 'node:child_process'
import {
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
import { appsWebRoot, freeAnvilPortsScript, repoRoot, runCypressScript } from './cypress-paths.mjs'
import { resolveBackendPort, E2E_TRM_HEALTH_PROBE_ADDRESS } from '../../playwright/resolve-e2e-urls.mjs'
import { spawnCypressWalletBackend, spawnCypressWalletFrontendCra } from './spawn-stack.mjs'

const BACKEND_PORT = resolveBackendPort()
const WEB_PORT = Number.parseInt(process.env.PORT || '3000', 10) || 3000
const WEB_PROXY_PORT = Number.parseInt(process.env.WEB_PROXY_PORT || '3001', 10) || 3001

const DEFAULT_SPECS =
  'cypress/e2e/wallet-connection/**/*.test.ts,cypress/e2e/wallet-dropdown.test.ts'
const DEFAULT_EDGE_MODE = process.env.CYPRESS_EDGE_STACK !== 'false'
const RUN_TYPE = 'wallet-e2e'
const SUMMARY_TITLE = 'Cypress Wallet E2E Summary'

function findYarnCliSync() {
  const abs = join(repoRoot, '.yarn', 'releases')
  if (!existsSync(abs)) return null
  const cjs = readdirSync(abs).find((f) => f.endsWith('.cjs'))
  return cjs ? join(abs, cjs) : null
}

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

async function waitForEdgeApiProxyReady(frontendOrigin, timeoutMs) {
  const url = `${frontendOrigin}/api/permit2/health`
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
      if (res.ok) return
    } catch {
      // retry
    }
    await sleep(2000)
  }
  throw new Error(`Timeout waiting for edge API proxy at ${url}`)
}

function resolveGraphqlMountPathForHarness(env) {
  const raw = env.REACT_APP_BACKEND_GRAPHQL_PATH ?? env.BACKEND_GRAPHQL_PATH ?? '/v1/graphql'
  let gqlPath = String(raw).trim()
  if (!gqlPath.startsWith('/')) gqlPath = `/${gqlPath}`
  gqlPath = gqlPath.replace(/\/+$/, '')
  return gqlPath === '' || gqlPath === '/' ? '/v1/graphql' : gqlPath
}

async function waitForEdgeGraphqlWebSocketProxyReady(frontendOrigin, stackEnv, timeoutMs) {
  const graphqlPath = resolveGraphqlMountPathForHarness(stackEnv)
  const wsUrl = `${frontendOrigin.replace(/^http/i, 'ws')}${graphqlPath}`
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      await new Promise((resolve, reject) => {
        const ws = new WebSocket(wsUrl)
        const timer = setTimeout(() => {
          try {
            ws.close()
          } catch {
            /* ignore */
          }
          reject(new Error('WebSocket open timeout'))
        }, 10_000)
        ws.addEventListener('open', () => {
          clearTimeout(timer)
          try {
            ws.close(1000)
          } catch {
            /* ignore */
          }
          resolve(undefined)
        })
        ws.addEventListener('error', () => {
          clearTimeout(timer)
          reject(new Error('WebSocket connection error'))
        })
      })
      return
    } catch {
      // retry
    }
    await sleep(2000)
  }
  throw new Error(`Timeout waiting for GraphQL WebSocket proxy at ${wsUrl}`)
}

function buildOutputLooksReady(buildDir) {
  return existsSync(join(buildDir, 'index.html'))
}

function runCloudE2eProductionBuild(yarnCli, stackEnv, logDir, summaryTsv) {
  const { logPath, logStream } = openStepLog(logDir, 'web-build')
  const buildDir = join(appsWebRoot, 'build')
  if (process.env.CYPRESS_SKIP_WEB_BUILD === '1' && buildOutputLooksReady(buildDir)) {
    logStepNote('web-build', 'SKIPPED (CYPRESS_SKIP_WEB_BUILD + build/index.html)')
    logStream.write('Step skipped: existing build/index.html\n')
    logStream.end()
    appendSummaryStep(summaryTsv, 'web-build', 'SKIPPED', 3, logPath)
    return
  }

  logStepNote('web-build', 'RUNNING')
  const result = spawnSync(
    process.execPath,
    [yarnCli, 'workspace', '@uniswap/interface', 'build:cloud:e2e'],
    { cwd: repoRoot, encoding: 'utf8', env: stackEnv, shell: false, windowsHide: true },
  )
  const exitCode = result.status ?? 1
  const log =
    (result.stdout || '') +
    (result.stderr ? (result.stdout ? '\n' : '') + result.stderr : '')
  logStream.write(log || `(no output, exit=${exitCode})\n`)
  logStream.end()

  const status = stepStatus(exitCode)
  appendSummaryStep(summaryTsv, 'web-build', status, exitCode, logPath)
  logNote(`    ${status} (exit=${exitCode})`)
  if (status === 'FAIL') {
    throw new Error(`build:cloud:e2e failed with exit code ${exitCode}`)
  }
  if (!buildOutputLooksReady(buildDir)) {
    throw new Error('build finished but apps/web/build/index.html is missing')
  }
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

function cleanupAnvilPorts() {
  const ports = `8545,8546,${BACKEND_PORT},${WEB_PORT},${WEB_PROXY_PORT}`
  spawnSync(process.execPath, [freeAnvilPortsScript, `--ports=${ports}`], {
    cwd: repoRoot,
    stdio: 'ignore',
    shell: false,
    windowsHide: true,
  })
}

function runFreePortsStep(logDir, summaryTsv) {
  const { logPath, logStream } = openStepLog(logDir, 'free-ports')
  logStepNote('free-ports', 'RUNNING')
  const ports = `8545,8546,${BACKEND_PORT},${WEB_PORT},${WEB_PROXY_PORT}`
  const result = spawnSync(process.execPath, [freeAnvilPortsScript, `--ports=${ports}`], {
    cwd: repoRoot,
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
  const yarnCli = findYarnCliSync()
  if (!yarnCli) {
    throw new Error('Missing .yarn/releases/*.cjs — run from monorepo root.')
  }

  const run = createHarnessRunDir(RUN_TYPE)
  acquireRunLock(run.lockFile)
  logNote(`\nWallet E2E harness started. Output directory: ${run.runDir}`)

  const args = process.argv.slice(2)
  const specArgIdx = args.findIndex((a) => a === '--spec')
  const spec =
    specArgIdx >= 0 && args[specArgIdx + 1] ? args[specArgIdx + 1] : DEFAULT_SPECS
  const cypressPassthroughRaw =
    specArgIdx >= 0 ? [...args.slice(0, specArgIdx), ...args.slice(specArgIdx + 2)] : args
  const edgeMode = args.includes('--edge') || (!args.includes('--no-edge') && DEFAULT_EDGE_MODE)
  const useStaticEdgeStack = edgeMode && !args.includes('--edge-wrangler')
  const cypressPassthrough = cypressPassthroughRaw.filter(
    (arg) => arg !== '--edge' && arg !== '--no-edge' && arg !== '--edge-wrangler',
  )

  let upstreamPid
  const children = []
  let finishing = false

  function finishHarness(exitCode = 0) {
    if (finishing) {
      return
    }
    finishing = true
    shutdownHarnessChildren(children, upstreamPid)
    cleanupAnvilPorts()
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
    runFreePortsStep(run.logDir, run.summaryTsv)

    const rpcUrl = process.env.CYPRESS_UPSTREAM_RPC_URL || DEFAULT_UPSTREAM_RPC
    if (!(await isPortFree('127.0.0.1', CYPRESS_HARDHAT_PORT))) {
      throw new Error(`Port ${CYPRESS_HARDHAT_PORT} is in use after freeAnvilPorts. Retry.`)
    }
    if (!(await isPortFree('127.0.0.1', 8546))) {
      throw new Error('Port 8546 is in use (cypress-hardhat Base node). Stop stale processes and retry.')
    }
    if (!useStaticEdgeStack && !(await isPortFree('127.0.0.1', WEB_PROXY_PORT))) {
      throw new Error(`Port ${WEB_PROXY_PORT} is in use (wrangler proxy target). Stop stale processes and retry.`)
    }

    logStepNote('upstream-fork', 'RUNNING')
    const autoStartedPid = await ensureUpstreamForkRpc(rpcUrl)
    if (autoStartedPid) {
      upstreamPid = autoStartedPid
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

    const stackEnv = buildCypressWalletStackEnv({
      ...process.env,
      ...buildCypressSharedBrowserEnv({ PORT: String(WEB_PORT) }),
      ETH_RPC_URL: rpcUrl,
      MAINNET_RPC_URL: rpcUrl,
      PORT: String(WEB_PORT),
      BROWSER: 'none',
      CYPRESS_EDGE_STACK: edgeMode ? 'true' : 'false',
      CYPRESS_edgeStack: edgeMode ? 'true' : 'false',
    })

    const backendLog = openStepLog(run.logDir, 'backend')
    logStepNote('backend', 'RUNNING')
    const backend = spawnCypressWalletBackend(stackEnv, backendLog.logStream)
    children.push(backend)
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

    if (useStaticEdgeStack) {
      runCloudE2eProductionBuild(yarnCli, stackEnv, run.logDir, run.summaryTsv)
    }

    const frontendLog = openStepLog(run.logDir, 'frontend')
    logStepNote('frontend', 'RUNNING')
    let web
    if (useStaticEdgeStack) {
      web = spawnWithHarnessLog(
        process.execPath,
        [yarnCli, 'workspace', '@uniswap/interface', 'start:cloud:static:serve'],
        {
          cwd: repoRoot,
          env: { ...stackEnv, CI: 'false' },
          shell: false,
          windowsHide: true,
        },
        frontendLog.logStream,
      )
    } else if (edgeMode) {
      web = spawnWithHarnessLog(
        process.execPath,
        [yarnCli, 'workspace', '@uniswap/interface', 'start:cloud:wrangler'],
        {
          cwd: repoRoot,
          env: {
            ...stackEnv,
            CI: 'false',
            NODE_OPTIONS: process.env.NODE_OPTIONS ?? '--no-deprecation --max-old-space-size=12288',
          },
          shell: false,
          windowsHide: true,
        },
        frontendLog.logStream,
      )
    } else {
      web = spawnCypressWalletFrontendCra(stackEnv, frontendLog.logStream)
    }
    children.push(web)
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

    const frontendOrigin = `http://127.0.0.1:${WEB_PORT}`
    const frontendPortTimeoutMs = useStaticEdgeStack ? 300_000 : edgeMode ? 900_000 : 120_000
    await waitForTcp('127.0.0.1', WEB_PORT, frontendPortTimeoutMs, 'frontend port')
    await waitForFrontendHttpReady(frontendOrigin, useStaticEdgeStack ? 120_000 : 600_000)
    if (useStaticEdgeStack) {
      await waitForEdgeApiProxyReady(frontendOrigin, 120_000)
      await waitForEdgeGraphqlWebSocketProxyReady(frontendOrigin, stackEnv, 120_000)
    }
    appendSummaryStep(run.summaryTsv, 'frontend-ready', 'PASS', 0, frontendLog.logPath)
    logNote('    frontend ready PASS')

    const cypressLog = openStepLog(run.logDir, 'cypress')
    logStepNote('cypress', `RUNNING spec="${spec}"`)
    const cypressEnv = {
      ...stackEnv,
      CYPRESS_baseUrl: frontendOrigin,
      CYPRESS_HARNESS_RESULTS_DIR: run.runDir,
    }
    const cypress = spawnWithHarnessLog(
      process.execPath,
      [runCypressScript, 'run', '--spec', spec, ...cypressPassthrough],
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
    shutdownHarnessChildren(children, upstreamPid)
    cleanupAnvilPorts()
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

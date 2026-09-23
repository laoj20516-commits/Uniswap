#!/usr/bin/env node
/**
 * Official E2E stack orchestrator — replaces `concurrently` + shell `wait-on` chains.
 * Avoids Node DEP0060 (`util._extend`) from legacy concurrently dependencies on Windows.
 */
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ensurePlaywrightLoopbackBypassesProxy } from './e2e-local-proxy-bypass.mjs'
import {
  gracefulStopProcessTree,
  killProcessTree,
  mirrorE2eServiceOutput,
} from './e2e-process-utils.mjs'
import { probeHttpOk } from './resolve-e2e-urls.mjs'
import { resolveAnvilE2eReadyUrl } from './anvil-e2e-ready-server.mjs'

ensurePlaywrightLoopbackBypassesProxy()

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const cleanupScript = path.join(__dirname, 'cleanup-e2e-stack.mjs')
const anvilWaitMs = Number.parseInt(process.env.PLAYWRIGHT_E2E_ANVIL_TCP_WAIT_MS || '300000', 10)

/** @type {{ serviceName: string, child: import('node:child_process').ChildProcess }[]} */
const stackChildren = []
let shuttingDown = false

/**
 * @param {string} serviceName
 * @param {string} scriptName
 */
function spawnStackService(serviceName, scriptName) {
  const scriptPath = path.join(__dirname, scriptName)
  const child = spawn(process.execPath, [scriptPath], {
    cwd: webAppRoot,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
  })
  mirrorE2eServiceOutput(child, serviceName)
  stackChildren.push({ serviceName, child })

  child.on('exit', (code, signal) => {
    if (shuttingDown) {
      return
    }
    console.error(
      `[E2E stack] ${serviceName} exited (code=${code ?? 'null'} signal=${signal ?? 'null'}) — stopping stack`,
    )
    void shutdownStack(code ?? 1)
  })

  return child
}

/**
 * Foundry official: SIGINT Anvil first so Drop flushes `~/.foundry/.../storage.json`.
 * Force taskkill only after flush grace (matches integ-shards killAnvil).
 * @param {number} [exitCode]
 */
async function shutdownStack(exitCode = 0) {
  if (shuttingDown) {
    return
  }
  shuttingDown = true

  const anvilEntry = stackChildren.find((e) => e.serviceName === 'Anvil')
  if (anvilEntry?.child.pid) {
    console.log('[E2E stack] graceful Anvil stop (Foundry storage.json flush)…')
    await gracefulStopProcessTree(anvilEntry.child.pid, { label: 'Anvil' })
  }

  for (const { serviceName, child } of stackChildren) {
    if (!child.pid) {
      continue
    }
    if (serviceName === 'Anvil' && child.exitCode != null) {
      continue
    }
    killProcessTree(child.pid)
  }
  setTimeout(() => process.exit(exitCode), 500).unref?.()
}

process.once('SIGINT', () => {
  void shutdownStack(0)
})
process.once('SIGTERM', () => {
  void shutdownStack(0)
})

/** @param {string | undefined} raw */
function isTruthyEnv(raw) {
  return raw === '1' || raw === 'true'
}

/** Free :3000 / :4000 / :8545 … before orchestrating a fresh stack (opt out: PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP=1). */
function cleanupStaleStackListenersBeforeStart() {
  if (isTruthyEnv(process.env.PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP)) {
    console.log('[E2E stack] pre-start cleanup skipped (PLAYWRIGHT_SKIP_E2E_STACK_CLEANUP)')
    return
  }
  console.log('[E2E stack] pre-start cleanup of stale E2E listeners (:3000/:4000/:8545 …)')
  spawnSync(process.execPath, [cleanupScript], { cwd: webAppRoot, stdio: 'inherit', windowsHide: true })
}

async function main() {
  // Kill stale listeners first so diary init cannot treat the previous stack as "reuse" and
  // re-attach `.current-run-dir` to an old session.
  cleanupStaleStackListenersBeforeStart()

  // New stack session → new diary + pointer. Do not call ensurePlaywrightRunDiaryInitialized
  // (that path reuses warm/pointer diaries for Terminal 2).
  const { initializeFreshPlaywrightStackRunDiary } = createRequire(import.meta.url)('./run-diary.cjs')
  const diary = initializeFreshPlaywrightStackRunDiary()
  if (diary?.runDir) {
    console.log(`[E2E stack] Run diary (this session): ${diary.runDir}`)
  }

  console.log('[E2E stack] Starting Anvil → Backend + Frontend (native orchestrator)')
  spawnStackService('Anvil', 'start-anvil-e2e.mjs')
  const anvilReadyUrl = resolveAnvilE2eReadyUrl()
  const anvilReady = await probeHttpOk(anvilReadyUrl, anvilWaitMs)
  if (!anvilReady) {
    throw new Error(
      `[E2E stack] Anvil prepare not ready at ${anvilReadyUrl} within ${anvilWaitMs}ms. ` +
        'Check logs for `prepareAnvilTestWallets failed` / archive fork-url errors.',
    )
  }
  console.log(`[E2E stack] Anvil prepare ready (${anvilReadyUrl}) — starting Backend + Frontend`)
  spawnStackService('Backend', 'start-backend-e2e.mjs')
  spawnStackService('Frontend', 'start-frontend-e2e.mjs')
}

main().catch((err) => {
  console.error('[E2E stack]', err instanceof Error ? err.message : err)
  void shutdownStack(1)
})

import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { getRepoRootDir } from '../../utils/runtimePaths.js'
import { getLogger } from '../../utils/logger.js'
import { resetConnectRpcFixtureCachesForTests } from '../connectrpcFixtureDataSource.js'
import {
  beginPlaywrightExploreWarmup,
  failPlaywrightExploreWarmup,
  setPlaywrightExploreWarmupCurrentChain,
  setPlaywrightExploreWarmupReady,
  markPlaywrightExploreWarmupChainComplete,
} from '../../utils/playwrightExploreWarmupGate.js'
import { PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS } from './constants.js'
import { verifyPlaywrightExploreFixturesReady } from './fixtureReadiness.js'
import {
  resolvePlaywrightExploreWarmupMode,
  resolvePlaywrightExploreWarmupWorkerTimeoutMs,
} from './warmupMode.js'
import {
  clearPlaywrightExploreWarmupDone,
  readPlaywrightExploreWarmupDone,
  resolvePlaywrightExploreWarmupDonePath,
} from './workerDoneFile.js'
import {
  clearPlaywrightExploreWarmupProgress,
  readPlaywrightExploreWarmupProgress,
} from './workerProgressFile.js'

const POLL_MS = 500

let activeWorker: ChildProcess | null = null
let pollTimer: ReturnType<typeof setInterval> | null = null
let lastReportedCompletedCount = 0

function resolveWorkerScriptPath(): string {
  return path.join(getRepoRootDir(), 'backend', 'scripts', 'playwrightExploreStatsWarmupWorker.mjs')
}

function stopPolling(): void {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function killActiveWorker(): void {
  if (!activeWorker?.pid) {
    activeWorker = null
    return
  }
  try {
    activeWorker.kill('SIGTERM')
  } catch {
    /* ignore */
  }
  activeWorker = null
}

export function stopPlaywrightExploreWarmupWorker(): void {
  stopPolling()
  killActiveWorker()
  lastReportedCompletedCount = 0
}

function syncProgressFromWorkerFile(): void {
  const progress = readPlaywrightExploreWarmupProgress()
  if (!progress) {
    return
  }
  setPlaywrightExploreWarmupCurrentChain(progress.currentChainId)
  if (progress.completedChainIds.length > lastReportedCompletedCount) {
    for (let i = lastReportedCompletedCount; i < progress.completedChainIds.length; i++) {
      markPlaywrightExploreWarmupChainComplete(progress.completedChainIds[i])
    }
    lastReportedCompletedCount = progress.completedChainIds.length
  }
}

function onWarmupSuccess(done: NonNullable<ReturnType<typeof readPlaywrightExploreWarmupDone>>): void {
  if (done.source === 'computed') {
    resetConnectRpcFixtureCachesForTests()
  }
  // Worker warmed its own process heap — main HTTP process still pays ~1s first gzip of
  // ExploreStats.chain1 (~24MB). Prefill main-process wire+gzip caches before opening the gate.
  const mainWarmStartedMs = Date.now()
  const mainWarm = verifyPlaywrightExploreFixturesReady()
  getLogger().info('Playwright ExploreStats main-process wire/gzip cache warm', {
    ok: mainWarm.ok,
    missingChainIds: mainWarm.missingChainIds,
    durationMs: Date.now() - mainWarmStartedMs,
  })
  for (const chainId of done.chains) {
    markPlaywrightExploreWarmupChainComplete(chainId)
  }
  setPlaywrightExploreWarmupReady(true)
  stopPolling()
  killActiveWorker()
  getLogger().info('Playwright ExploreStats warmup completed via worker', {
    chains: done.chains,
    source: done.source,
    durationMs: done.durationMs,
    donePath: resolvePlaywrightExploreWarmupDonePath(),
  })
}

/**
 * Spawn isolated warmup worker after main server listen. Parent applies gate from done-file polling.
 */
export function startPlaywrightExploreWarmupWorker(): void {
  if (activeWorker) {
    return
  }

  const mode = resolvePlaywrightExploreWarmupMode()
  const workerTimeoutMs = resolvePlaywrightExploreWarmupWorkerTimeoutMs(mode)

  beginPlaywrightExploreWarmup()
  clearPlaywrightExploreWarmupDone()
  clearPlaywrightExploreWarmupProgress()
  lastReportedCompletedCount = 0

  const scriptPath = resolveWorkerScriptPath()
  if (!fs.existsSync(scriptPath)) {
    failPlaywrightExploreWarmup(`Warmup worker script not found: ${scriptPath}`)
    return
  }

  const workerEnv = {
    ...process.env,
    PLAYWRIGHT_E2E: '1',
    PLAYWRIGHT_EXPLORE_WARMUP_MODE: mode,
    // Fixture verify / auto fast path; compute mode disables reads inside worker.
    CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE: mode === 'compute' ? '0' : '1',
  }

  activeWorker = spawn(process.execPath, [scriptPath], {
    env: workerEnv,
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  })

  activeWorker.stderr?.on('data', (chunk) => {
    const text = chunk.toString().trim()
    if (text.length > 0) {
      getLogger().warn('PlaywrightExploreWarmupWorker stderr', { line: text.slice(0, 500) })
    }
  })

  const startedMs = Date.now()
  pollTimer = setInterval(() => {
    syncProgressFromWorkerFile()

    const done = readPlaywrightExploreWarmupDone()
    if (done?.ok) {
      onWarmupSuccess(done)
      return
    }
    if (done && !done.ok) {
      failPlaywrightExploreWarmup(done.error || 'Playwright ExploreStats warmup worker failed')
      stopPolling()
      killActiveWorker()
      return
    }
    if (Date.now() - startedMs > workerTimeoutMs) {
      failPlaywrightExploreWarmup(
        `Playwright ExploreStats warmup worker timed out after ${workerTimeoutMs}ms (mode=${mode})`,
      )
      stopPolling()
      killActiveWorker()
    }
  }, POLL_MS)

  pollTimer.unref?.()

  activeWorker.on('exit', (code, signal) => {
    if (code === 0) {
      return
    }
    const done = readPlaywrightExploreWarmupDone()
    if (done?.ok) {
      return
    }
    if (!done) {
      failPlaywrightExploreWarmup(
        `Playwright ExploreStats warmup worker exited (${signal || String(code ?? 'unknown')}) before writing done file`,
      )
    }
    stopPolling()
    activeWorker = null
  })

  getLogger().info('Playwright ExploreStats warmup worker spawned', {
    scriptPath,
    mode,
    workerTimeoutMs,
    donePath: resolvePlaywrightExploreWarmupDonePath(),
  })

  setPlaywrightExploreWarmupCurrentChain(PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS[0] ?? null)
}

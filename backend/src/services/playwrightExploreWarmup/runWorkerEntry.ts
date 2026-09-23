/**
 * Playwright ExploreStats warmup worker (separate Node process — does not block main backend event loop).
 */
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { getLogger } from '../../utils/logger.js'
import { PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS } from './constants.js'
import { coldComputePlaywrightExploreWarmup } from './computeAndWarmExploreStats.js'
import {
  formatPlaywrightExploreFixtureReadinessError,
  verifyPlaywrightExploreFixturesReady,
} from './fixtureReadiness.js'
import { resolvePlaywrightExploreWarmupMode } from './warmupMode.js'
import { writePlaywrightExploreWarmupDone } from './workerDoneFile.js'
import { clearPlaywrightExploreWarmupProgress } from './workerProgressFile.js'

function writeWorkerFailure(
  source: 'fixtures' | 'computed',
  startMs: number,
  error: string,
  chains: string[] = [],
): number {
  writePlaywrightExploreWarmupDone({
    ok: false,
    completedAt: new Date().toISOString(),
    chains,
    source,
    durationMs: getCurrentTimestamp() - startMs,
    error,
  })
  return 1
}

async function runFixturesWarmup(startMs: number): Promise<number> {
  getLogger().info('PlaywrightExploreWarmupWorker: starting fixture readiness check')
  const readiness = verifyPlaywrightExploreFixturesReady()
  if (!readiness.ok) {
    const message = formatPlaywrightExploreFixtureReadinessError(readiness)
    getLogger().error('PlaywrightExploreWarmupWorker: fixture check failed', {
      missingChainIds: readiness.missingChainIds,
      fixtureDir: readiness.fixtureDir,
    })
    return writeWorkerFailure('fixtures', startMs, message)
  }

  const durationMs = getCurrentTimestamp() - startMs
  getLogger().info('PlaywrightExploreWarmupWorker: ExploreStats fixtures ready', {
    chains: [...PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS],
    fixtureDir: readiness.fixtureDir,
    durationMs,
  })

  writePlaywrightExploreWarmupDone({
    ok: true,
    completedAt: new Date().toISOString(),
    chains: [...PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS],
    source: 'fixtures',
    durationMs,
  })
  return 0
}

async function runColdComputeWarmup(startMs: number, forceRegenerateFixtures: boolean): Promise<number> {
  getLogger().info('PlaywrightExploreWarmupWorker: starting cold getExploreStats compute')
  clearPlaywrightExploreWarmupProgress()

  const result = await coldComputePlaywrightExploreWarmup({
    forceRegenerateFixtures,
    reportProgress: true,
  })

  if (!result.ok) {
    return writeWorkerFailure('computed', startMs, result.error || 'cold compute failed', result.chains)
  }

  const durationMs = getCurrentTimestamp() - startMs
  getLogger().info('PlaywrightExploreWarmupWorker: cold compute completed', {
    chains: result.chains,
    writtenFixtures: result.writtenFixtures,
    durationMs,
  })

  writePlaywrightExploreWarmupDone({
    ok: true,
    completedAt: new Date().toISOString(),
    chains: [...PLAYWRIGHT_E2E_EXPLORE_WARMUP_CHAIN_IDS],
    source: 'computed',
    durationMs,
  })
  return 0
}

export async function runPlaywrightExploreWarmupWorkerEntry(): Promise<number> {
  const startMs = getCurrentTimestamp()
  const mode = resolvePlaywrightExploreWarmupMode()
  getLogger().info('PlaywrightExploreWarmupWorker: mode resolved', { mode })

  if (mode === 'fixtures') {
    return runFixturesWarmup(startMs)
  }

  if (mode === 'compute') {
    const force = process.env.PLAYWRIGHT_EXPLORE_FIXTURE_FORCE === '1'
    return runColdComputeWarmup(startMs, force)
  }

  // auto: fast path when fixtures exist; otherwise real cold compute + fixture write
  const readiness = verifyPlaywrightExploreFixturesReady()
  if (readiness.ok) {
    return runFixturesWarmup(startMs)
  }

  getLogger().info('PlaywrightExploreWarmupWorker: auto mode — fixtures incomplete, running cold compute', {
    missingChainIds: readiness.missingChainIds,
  })
  return runColdComputeWarmup(startMs, false)
}

runPlaywrightExploreWarmupWorkerEntry()
  .then((code) => {
    process.exit(code)
  })
  .catch((error) => {
    console.error('[playwrightExploreWarmupWorker]', error)
    process.exit(1)
  })

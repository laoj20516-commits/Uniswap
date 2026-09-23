export type PlaywrightExploreWarmupMode = 'fixtures' | 'compute' | 'auto'

const DEFAULT_FIXTURES_TIMEOUT_MS = 120_000
const DEFAULT_COMPUTE_TIMEOUT_MS = 30 * 60_000

/** How the isolated Playwright Explore warmup worker runs (never on the HTTP event loop). */
export function resolvePlaywrightExploreWarmupMode(): PlaywrightExploreWarmupMode {
  const raw = (process.env.PLAYWRIGHT_EXPLORE_WARMUP_MODE || 'auto').trim().toLowerCase()
  if (raw === 'fixtures' || raw === 'compute' || raw === 'auto') {
    return raw
  }
  return 'auto'
}

export function resolvePlaywrightExploreWarmupWorkerTimeoutMs(
  mode: PlaywrightExploreWarmupMode = resolvePlaywrightExploreWarmupMode(),
): number {
  const explicit = (process.env.PLAYWRIGHT_EXPLORE_WARMUP_WORKER_TIMEOUT_MS || '').trim()
  if (explicit) {
    const parsed = Number.parseInt(explicit, 10)
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed
    }
  }
  if (mode === 'compute') {
    return DEFAULT_COMPUTE_TIMEOUT_MS
  }
  return DEFAULT_FIXTURES_TIMEOUT_MS
}

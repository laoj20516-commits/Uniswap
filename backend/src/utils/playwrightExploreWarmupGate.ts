/**
 * Playwright E2E: `/health/explore` stays 503 until ExploreStats for explore specs is pre-warmed.
 * `/health` binds as soon as the main server listens (see index.ts).
 */

function isPlaywrightE2eEnv(): boolean {
  return (
    process.env.PLAYWRIGHT_E2E === '1' ||
    process.env.PLAYWRIGHT_E2E === 'true' ||
    process.env.IS_E2E_TEST === 'true'
  )
}

export type PlaywrightExploreWarmupPhase = 'idle' | 'running' | 'ready' | 'failed'

export interface PlaywrightExploreWarmupStatus {
  ready: boolean
  phase: PlaywrightExploreWarmupPhase
  startedAtMs: number | null
  currentChainId: string | null
  completedChainIds: readonly string[]
  error: string | null
  elapsedMs: number | null
}

let exploreWarmupReady = !isPlaywrightE2eEnv()
let exploreWarmupPhase: PlaywrightExploreWarmupPhase = isPlaywrightE2eEnv() ? 'idle' : 'ready'
let exploreWarmupStartedAtMs: number | null = null
let exploreWarmupCurrentChainId: string | null = null
const exploreWarmupCompletedChainIds: string[] = []
let exploreWarmupError: string | null = null

export function getPlaywrightExploreWarmupStatus(): PlaywrightExploreWarmupStatus {
  return {
    ready: exploreWarmupReady,
    phase: exploreWarmupPhase,
    startedAtMs: exploreWarmupStartedAtMs,
    currentChainId: exploreWarmupCurrentChainId,
    completedChainIds: [...exploreWarmupCompletedChainIds],
    error: exploreWarmupError,
    elapsedMs:
      exploreWarmupStartedAtMs != null ? Math.max(0, Date.now() - exploreWarmupStartedAtMs) : null,
  }
}

export function isPlaywrightExploreWarmupReady(): boolean {
  if (!isPlaywrightE2eEnv()) {
    return true
  }
  return exploreWarmupReady
}

export function beginPlaywrightExploreWarmup(): void {
  if (!isPlaywrightE2eEnv()) {
    return
  }
  exploreWarmupReady = false
  exploreWarmupPhase = 'running'
  exploreWarmupStartedAtMs = Date.now()
  exploreWarmupCurrentChainId = null
  exploreWarmupCompletedChainIds.length = 0
  exploreWarmupError = null
}

export function setPlaywrightExploreWarmupCurrentChain(chainId: string | null): void {
  exploreWarmupCurrentChainId = chainId
}

export function markPlaywrightExploreWarmupChainComplete(chainId: string): void {
  if (!exploreWarmupCompletedChainIds.includes(chainId)) {
    exploreWarmupCompletedChainIds.push(chainId)
  }
}

export function setPlaywrightExploreWarmupReady(ready: boolean): void {
  exploreWarmupReady = ready
  if (ready) {
    exploreWarmupPhase = exploreWarmupPhase === 'failed' ? 'failed' : 'ready'
    exploreWarmupCurrentChainId = null
  }
}

export function failPlaywrightExploreWarmup(error: string): void {
  exploreWarmupReady = true
  exploreWarmupPhase = 'failed'
  exploreWarmupError = error
  exploreWarmupCurrentChainId = null
}

/** Test-only reset */
export function resetPlaywrightExploreWarmupGateForTests(): void {
  exploreWarmupReady = true
  exploreWarmupPhase = 'ready'
  exploreWarmupStartedAtMs = null
  exploreWarmupCurrentChainId = null
  exploreWarmupCompletedChainIds.length = 0
  exploreWarmupError = null
}

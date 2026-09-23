import fs from 'node:fs'
import path from 'node:path'
import { getRepoRootDir } from '../../utils/runtimePaths.js'

export interface PlaywrightExploreWarmupProgressPayload {
  currentChainId: string | null
  completedChainIds: string[]
  startedAt: string
}

export function resolvePlaywrightExploreWarmupProgressPath(): string {
  const explicit = (process.env.PLAYWRIGHT_EXPLORE_WARMUP_PROGRESS_PATH || '').trim()
  if (explicit) {
    return path.resolve(explicit)
  }
  return path.join(getRepoRootDir(), 'backend', '.local', 'playwright-explore-warmup.progress.json')
}

export function writePlaywrightExploreWarmupProgress(payload: PlaywrightExploreWarmupProgressPayload): void {
  const filePath = resolvePlaywrightExploreWarmupProgressPath()
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
}

export function readPlaywrightExploreWarmupProgress(): PlaywrightExploreWarmupProgressPayload | null {
  const filePath = resolvePlaywrightExploreWarmupProgressPath()
  if (!fs.existsSync(filePath)) {
    return null
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as PlaywrightExploreWarmupProgressPayload
  } catch {
    return null
  }
}

export function clearPlaywrightExploreWarmupProgress(): void {
  try {
    fs.unlinkSync(resolvePlaywrightExploreWarmupProgressPath())
  } catch {
    /* fresh run */
  }
}

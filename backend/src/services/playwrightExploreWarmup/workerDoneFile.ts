import fs from 'node:fs'
import path from 'node:path'
import { getRepoRootDir } from '../../utils/runtimePaths.js'

export interface PlaywrightExploreWarmupDonePayload {
  ok: boolean
  completedAt: string
  chains: string[]
  source: 'fixtures' | 'computed'
  durationMs: number
  error?: string
}

export function resolvePlaywrightExploreWarmupDonePath(): string {
  const explicit = (process.env.PLAYWRIGHT_EXPLORE_WARMUP_DONE_PATH || '').trim()
  if (explicit) {
    return path.resolve(explicit)
  }
  return path.join(getRepoRootDir(), 'backend', '.local', 'playwright-explore-warmup.done.json')
}

export function writePlaywrightExploreWarmupDone(payload: PlaywrightExploreWarmupDonePayload): void {
  const filePath = resolvePlaywrightExploreWarmupDonePath()
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
}

export function readPlaywrightExploreWarmupDone(): PlaywrightExploreWarmupDonePayload | null {
  const filePath = resolvePlaywrightExploreWarmupDonePath()
  if (!fs.existsSync(filePath)) {
    return null
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as PlaywrightExploreWarmupDonePayload
  } catch {
    return null
  }
}

export function clearPlaywrightExploreWarmupDone(): void {
  try {
    fs.unlinkSync(resolvePlaywrightExploreWarmupDonePath())
  } catch {
    /* fresh run */
  }
}

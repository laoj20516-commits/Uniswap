import { afterEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import path from 'node:path'
import { getRepoRootDir } from '../../utils/runtimePaths.js'
import {
  clearPlaywrightExploreWarmupDone,
  readPlaywrightExploreWarmupDone,
  resolvePlaywrightExploreWarmupDonePath,
  writePlaywrightExploreWarmupDone,
} from './workerDoneFile.js'

describe('playwrightExploreWarmup workerDoneFile', () => {
  const originalDonePath = process.env.PLAYWRIGHT_EXPLORE_WARMUP_DONE_PATH

  afterEach(() => {
    if (originalDonePath === undefined) {
      delete process.env.PLAYWRIGHT_EXPLORE_WARMUP_DONE_PATH
    } else {
      process.env.PLAYWRIGHT_EXPLORE_WARMUP_DONE_PATH = originalDonePath
    }
    clearPlaywrightExploreWarmupDone()
  })

  it('should write and read done payload', () => {
    const donePath = path.join(getRepoRootDir(), 'backend', '.local', 'playwright-explore-warmup.test.done.json')
    process.env.PLAYWRIGHT_EXPLORE_WARMUP_DONE_PATH = donePath
    clearPlaywrightExploreWarmupDone()

    writePlaywrightExploreWarmupDone({
      ok: true,
      completedAt: '2026-01-01T00:00:00.000Z',
      chains: ['1', '10'],
      source: 'fixtures',
      durationMs: 12,
    })

    expect(fs.existsSync(resolvePlaywrightExploreWarmupDonePath())).toBe(true)
    expect(readPlaywrightExploreWarmupDone()?.ok).toBe(true)
    expect(readPlaywrightExploreWarmupDone()?.chains).toEqual(['1', '10'])
  })
})

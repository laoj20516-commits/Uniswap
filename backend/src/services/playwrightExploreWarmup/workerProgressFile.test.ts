import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {
  clearPlaywrightExploreWarmupProgress,
  readPlaywrightExploreWarmupProgress,
  resolvePlaywrightExploreWarmupProgressPath,
  writePlaywrightExploreWarmupProgress,
} from './workerProgressFile.js'

describe('playwrightExploreWarmup workerProgressFile', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playwright-explore-progress-'))
    process.env.PLAYWRIGHT_EXPLORE_WARMUP_PROGRESS_PATH = path.join(tempDir, 'progress.json')
    clearPlaywrightExploreWarmupProgress()
  })

  afterEach(() => {
    delete process.env.PLAYWRIGHT_EXPLORE_WARMUP_PROGRESS_PATH
    fs.rmSync(tempDir, { recursive: true, force: true })
  })

  it('should write and read chain progress payload', () => {
    const startedAt = new Date().toISOString()
    writePlaywrightExploreWarmupProgress({
      currentChainId: '10',
      completedChainIds: ['1'],
      startedAt,
    })

    const progress = readPlaywrightExploreWarmupProgress()
    expect(progress).toEqual({
      currentChainId: '10',
      completedChainIds: ['1'],
      startedAt,
    })
    expect(resolvePlaywrightExploreWarmupProgressPath()).toBe(path.join(tempDir, 'progress.json'))
  })

  it('should return null when progress file is missing', () => {
    clearPlaywrightExploreWarmupProgress()
    expect(readPlaywrightExploreWarmupProgress()).toBeNull()
  })
})

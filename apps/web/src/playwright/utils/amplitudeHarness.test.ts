import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import {
  AMPLITUDE_EVENTS_JSONL_NAME,
  appendAmplitudeEvents,
  listAmplitudeHarnessEventTypes,
  resetAmplitudeHarness,
  tryConsumeAmplitudeEvent,
} from 'playwright/utils/amplitudeHarness'
import {
  PLAYWRIGHT_DIARY_POINTER_REL,
  resolveRepoRootFromCwd,
} from 'utilities/src/e2e/runDiaryPath'

describe('amplitudeHarness diary', () => {
  let runDir: string
  let previousRunDir: string | undefined
  let pointerPath: string
  let previousPointer: string | undefined
  let pointerExisted: boolean

  beforeEach(() => {
    resetAmplitudeHarness()
    runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'amp-harness-'))
    previousRunDir = process.env.PLAYWRIGHT_RUN_DIR
    process.env.PLAYWRIGHT_RUN_DIR = runDir

    // Isolate from a live Terminal 1 `.current-run-dir` (pointer wins outside Jest preference).
    pointerPath = path.join(resolveRepoRootFromCwd(), PLAYWRIGHT_DIARY_POINTER_REL)
    pointerExisted = fs.existsSync(pointerPath)
    previousPointer = pointerExisted ? fs.readFileSync(pointerPath, 'utf8') : undefined
    if (pointerExisted) {
      fs.unlinkSync(pointerPath)
    }
  })

  afterEach(() => {
    resetAmplitudeHarness()
    if (previousRunDir === undefined) {
      delete process.env.PLAYWRIGHT_RUN_DIR
    } else {
      process.env.PLAYWRIGHT_RUN_DIR = previousRunDir
    }

    try {
      if (pointerExisted && previousPointer !== undefined) {
        fs.mkdirSync(path.dirname(pointerPath), { recursive: true })
        fs.writeFileSync(pointerPath, previousPointer, 'utf8')
      } else if (fs.existsSync(pointerPath)) {
        fs.unlinkSync(pointerPath)
      }
    } catch {
      // Best-effort restore; do not fail the suite on pointer cleanup.
    }

    fs.rmSync(runDir, { recursive: true, force: true })
  })

  it('should append events to traces/amplitude-events.jsonl without erase on consume', () => {
    appendAmplitudeEvents([
      { event_type: 'Swap First Action', event_properties: { time_to_first_swap_action: 1 } },
      {
        event_type: 'Swap Transaction Completed',
        event_properties: { hash: '0xabc', time_to_swap: 10 },
      },
    ])

    const jsonlPath = path.join(runDir, 'traces', AMPLITUDE_EVENTS_JSONL_NAME)
    expect(fs.existsSync(jsonlPath)).toBe(true)
    const lines = fs.readFileSync(jsonlPath, 'utf8').trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]!).event_type).toBe('Swap First Action')
    expect(JSON.parse(lines[1]!).event_properties.hash).toBe('0xabc')

    expect(listAmplitudeHarnessEventTypes()).toEqual([
      'Swap First Action',
      'Swap Transaction Completed',
    ])
    expect(tryConsumeAmplitudeEvent('Swap Transaction Completed')).not.toBeNull()
    expect(listAmplitudeHarnessEventTypes()).toEqual([])

    // Diary history remains after in-memory consume.
    const afterConsume = fs.readFileSync(jsonlPath, 'utf8').trim().split('\n')
    expect(afterConsume).toHaveLength(2)
  })
})

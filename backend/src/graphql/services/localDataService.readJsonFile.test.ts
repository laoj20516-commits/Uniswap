/**
 * readJsonFile observability + parse-failure negative cache (mtime-scoped).
 */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { getLogger } from '../../utils/logger.js'
import {
  readJsonFileForTests,
  resetLocalDataJsonParseFailureCacheForTests,
} from './localDataService.js'

describe('localDataService.readJsonFile', () => {
  const tmpDirs: string[] = []

  beforeEach(() => {
    resetLocalDataJsonParseFailureCacheForTests()
  })

  afterEach(async () => {
    jest.restoreAllMocks()
    await Promise.all(
      tmpDirs.splice(0).map(async (dir) => {
        await fsp.rm(dir, { recursive: true, force: true })
      }),
    )
  })

  async function makeTempDir(): Promise<string> {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'read-json-file-'))
    tmpDirs.push(dir)
    return dir
  }

  it('should warn once with filePath when JSON is corrupt and negative-cache until mtime changes', async () => {
    const dir = await makeTempDir()
    const filePath = path.join(dir, 'broken.json')
    await fsp.writeFile(filePath, '{"truncated":', 'utf-8')

    const warnSpy = jest.spyOn(getLogger(), 'warn')

    expect(readJsonFileForTests(filePath)).toBeNull()
    expect(readJsonFileForTests(filePath)).toBeNull()

    const parseWarns = warnSpy.mock.calls.filter((call) =>
      String(call[0] ?? '').includes('JSON parse failed'),
    )
    expect(parseWarns.length).toBe(1)
    expect(String(parseWarns[0]?.[0])).toContain(filePath)
    expect(String(parseWarns[0]?.[0])).toContain('reason=')

    // Touch mtime with valid JSON → cache miss, successful read, no further parse warn.
    const now = Date.now()
    await fsp.writeFile(filePath, '{"ok":true}\n', 'utf-8')
    fs.utimesSync(filePath, new Date(now + 2000), new Date(now + 2000))

    expect(readJsonFileForTests<{ ok: boolean }>(filePath)).toEqual({ ok: true })
    const parseWarnsAfterFix = warnSpy.mock.calls.filter((call) =>
      String(call[0] ?? '').includes('JSON parse failed'),
    )
    expect(parseWarnsAfterFix.length).toBe(1)
  })
})

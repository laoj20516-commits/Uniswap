import { afterEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  PLAYWRIGHT_DIARY_POINTER_REL,
  healStolenPlaywrightRunDiaryPointer,
  resolvePlaywrightRunDiaryBackendLogPath,
  resolvePlaywrightRunDiaryRunDir,
  resolvePlaywrightRunDiaryRunDirForReuse,
  resolveWarmStackPlaywrightRunDir,
  writePlaywrightRunDiaryPointer,
} from 'utilities/src/e2e/runDiaryPath'

describe('runDiaryPath', () => {
  const savedEnv = { ...process.env }
  let tmpRoot: string | undefined

  afterEach(() => {
    process.env = { ...savedEnv }
    if (tmpRoot) {
      fs.rmSync(tmpRoot, { recursive: true, force: true })
      tmpRoot = undefined
    }
  })

  it('should resolve backend.log under PLAYWRIGHT_RUN_DIR', () => {
    const tmpRunDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-'))
    tmpRoot = tmpRunDir
    process.env.PLAYWRIGHT_E2E = '1'
    process.env.PLAYWRIGHT_RUN_DIR = tmpRunDir
    const logPath = resolvePlaywrightRunDiaryBackendLogPath(process.env)
    expect(logPath).toBe(path.join(tmpRunDir, 'logs', 'backend.log'))
  })

  it('should prefer stack pointer over stale PLAYWRIGHT_RUN_DIR on warm resolve', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-root-'))
    const fakeRepo = tmpRoot
    const stackDir = path.join(fakeRepo, 'stack-session')
    const staleDir = path.join(fakeRepo, 'stale-shell')
    fs.mkdirSync(stackDir, { recursive: true })
    fs.mkdirSync(staleDir, { recursive: true })
    writePlaywrightRunDiaryPointer(stackDir, fakeRepo)

    const resolved = resolveWarmStackPlaywrightRunDir(
      {
        ...process.env,
        PLAYWRIGHT_RUN_DIR: staleDir,
        PLAYWRIGHT_REUSE_SERVERS: '1',
      },
      fakeRepo,
    )

    expect(resolved).toEqual({
      runDir: path.resolve(stackDir),
      source: 'pointer',
      ignoredStaleEnv: path.resolve(staleDir),
    })
    expect(fs.readFileSync(path.join(fakeRepo, PLAYWRIGHT_DIARY_POINTER_REL), 'utf8').trim()).toBe(stackDir)
  })

  it('should resolve from env alone when pointer is absent', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-root-'))
    const stackDir = path.join(tmpRoot, 'from-env')
    fs.mkdirSync(stackDir, { recursive: true })

    const resolved = resolveWarmStackPlaywrightRunDir(
      {
        ...process.env,
        PLAYWRIGHT_RUN_DIR: stackDir,
        PLAYWRIGHT_SKIP_BACKEND: '1',
      },
      tmpRoot,
    )

    expect(resolved).toEqual({
      runDir: path.resolve(stackDir),
      source: 'env',
    })
  })

  it('should return null when warm stack has neither env nor pointer', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-root-'))
    expect(
      resolveWarmStackPlaywrightRunDir({ ...process.env, PLAYWRIGHT_REUSE_SERVERS: '1', PLAYWRIGHT_RUN_DIR: '' }, tmpRoot),
    ).toBeNull()
  })

  it('should prefer pointer over stale PLAYWRIGHT_RUN_DIR for diary writers without warm flags', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-root-'))
    const fakeRepo = tmpRoot
    const liveDir = path.join(fakeRepo, 'live-pointer')
    const staleDir = path.join(fakeRepo, 'stale-backend-env')
    fs.mkdirSync(path.join(liveDir, 'traces'), { recursive: true })
    fs.mkdirSync(path.join(staleDir, 'traces'), { recursive: true })
    fs.writeFileSync(path.join(liveDir, 'traces', 'backend-request-live.json'), '{}\n')
    writePlaywrightRunDiaryPointer(liveDir, fakeRepo)

    // Simulate a non-Jest diary writer (backend / Playwright). Clear JEST_WORKER_ID inherited
    // from this unit-test process so the production pointer-wins path is exercised.
    const writerEnv: NodeJS.ProcessEnv = {
      ...process.env,
      PLAYWRIGHT_E2E: '1',
      PLAYWRIGHT_RUN_DIR: staleDir,
    }
    delete writerEnv.JEST_WORKER_ID

    const runDir = resolvePlaywrightRunDiaryRunDir(writerEnv, fakeRepo)

    expect(runDir).toBe(path.resolve(liveDir))
  })

  it('should prefer PLAYWRIGHT_RUN_DIR over stack pointer under Jest even if PLAYWRIGHT_E2E leaked', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-root-'))
    const fakeRepo = tmpRoot
    const stackDir = path.join(fakeRepo, 'live-stack-pointer')
    const jestDir = path.join(fakeRepo, 'jest-isolated')
    fs.mkdirSync(stackDir, { recursive: true })
    fs.mkdirSync(jestDir, { recursive: true })
    writePlaywrightRunDiaryPointer(stackDir, fakeRepo)

    const runDir = resolvePlaywrightRunDiaryRunDir(
      {
        ...process.env,
        JEST_WORKER_ID: '1',
        PLAYWRIGHT_RUN_DIR: jestDir,
        // Leaked from a prior E2E shell — must not defeat Jest isolation.
        PLAYWRIGHT_E2E: '1',
        IS_E2E_TEST: 'true',
      },
      fakeRepo,
    )

    expect(runDir).toBe(path.resolve(jestDir))
  })

  it('should heal stolen empty pointer back to sticky backend diary with artifacts', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-root-'))
    const fakeRepo = tmpRoot
    const emptyPointer = path.join(fakeRepo, 'apps', 'web', '.tmp', 'playwright', 'test', 'empty')
    const sticky = path.join(fakeRepo, 'apps', 'web', '.tmp', 'playwright', 'test', 'sticky')
    fs.mkdirSync(path.join(emptyPointer, 'traces'), { recursive: true })
    fs.mkdirSync(path.join(sticky, 'traces'), { recursive: true })
    fs.writeFileSync(path.join(sticky, 'traces', 'backend-request-1.json'), '{}\n')
    writePlaywrightRunDiaryPointer(emptyPointer, fakeRepo)

    const healed = healStolenPlaywrightRunDiaryPointer({
      runDir: path.resolve(emptyPointer),
      source: 'pointer',
      ignoredStaleEnv: path.resolve(sticky),
    })
    expect(healed.runDir).toBe(path.resolve(sticky))

    const forReuse = resolvePlaywrightRunDiaryRunDirForReuse(
      {
        ...process.env,
        PLAYWRIGHT_E2E: '1',
        PLAYWRIGHT_RUN_DIR: emptyPointer,
      },
      fakeRepo,
    )
    expect(forReuse?.runDir).toBe(path.resolve(sticky))
  })

  it('should keep fresh stack pointer with backend.log over older sticky traces', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-root-'))
    const fakeRepo = tmpRoot
    const freshPointer = path.join(fakeRepo, 'apps', 'web', '.tmp', 'playwright', 'test', '20260809-fresh')
    const stickyOld = path.join(fakeRepo, 'apps', 'web', '.tmp', 'playwright', 'test', '20260809-old')
    fs.mkdirSync(path.join(freshPointer, 'logs'), { recursive: true })
    fs.mkdirSync(path.join(stickyOld, 'traces'), { recursive: true })
    fs.writeFileSync(path.join(freshPointer, 'logs', 'backend.log'), 'stack boot\n')
    fs.writeFileSync(path.join(stickyOld, 'traces', 'backend-request-1.json'), '{}\n')
    // Make sticky look older than fresh backend.log
    const oldMs = Date.now() - 60_000
    fs.utimesSync(path.join(stickyOld, 'traces', 'backend-request-1.json'), new Date(oldMs), new Date(oldMs))
    writePlaywrightRunDiaryPointer(freshPointer, fakeRepo)

    const forReuse = resolvePlaywrightRunDiaryRunDirForReuse(
      {
        ...process.env,
        PLAYWRIGHT_E2E: '1',
        PLAYWRIGHT_REUSE_SERVERS: '1',
        PLAYWRIGHT_RUN_DIR: stickyOld,
      },
      fakeRepo,
    )
    expect(forReuse?.runDir).toBe(path.resolve(freshPointer))
  })
})

#!/usr/bin/env node
/**
 * Smoke: official warm-stack diary contract (Terminal 2).
 *
 * 1) Env injection (what `run-playwright-local` / `--reuse` does) → reuse, never create.
 * 2) Warm + no diary → fail-closed throw (must not steal/create `.tmp/playwright/test/…`).
 *
 * Run: node apps/web/playwright/run-diary.warmReuse.smoke.cjs
 */
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const appsWebRoot = path.resolve(__dirname, '..')
const monorepoRoot = path.resolve(appsWebRoot, '..', '..')
const pointerPath = path.join(monorepoRoot, 'apps', 'web', '.tmp', 'playwright', '.current-run-dir')
const testDiaryParent = path.join(appsWebRoot, '.tmp', 'playwright', 'test')

const saved = {
  PLAYWRIGHT_RUN_DIR: process.env.PLAYWRIGHT_RUN_DIR,
  PLAYWRIGHT_E2E: process.env.PLAYWRIGHT_E2E,
  PLAYWRIGHT_SKIP_BACKEND: process.env.PLAYWRIGHT_SKIP_BACKEND,
  PLAYWRIGHT_SKIP_WEB_SERVER: process.env.PLAYWRIGHT_SKIP_WEB_SERVER,
  PLAYWRIGHT_SKIP_ANVIL: process.env.PLAYWRIGHT_SKIP_ANVIL,
  PLAYWRIGHT_REUSE_SERVERS: process.env.PLAYWRIGHT_REUSE_SERVERS,
}

const previousPointer = fs.existsSync(pointerPath) ? fs.readFileSync(pointerPath, 'utf8') : null

function listTestDiaryChildren() {
  if (!fs.existsSync(testDiaryParent)) {
    return []
  }
  return fs.readdirSync(testDiaryParent)
}

function restoreEnvAndPointer() {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) {
      delete process.env[k]
    } else {
      process.env[k] = v
    }
  }
  if (previousPointer != null) {
    fs.mkdirSync(path.dirname(pointerPath), { recursive: true })
    fs.writeFileSync(pointerPath, previousPointer, 'utf8')
  } else if (fs.existsSync(pointerPath)) {
    fs.rmSync(pointerPath, { force: true })
  }
}

function loadEnsure() {
  const runDiaryPath = require.resolve('./run-diary.cjs')
  delete require.cache[runDiaryPath]
  return require('./run-diary.cjs').ensurePlaywrightRunDiaryInitialized
}

let failed = false

try {
  // --- 1) Official Terminal 2: PLAYWRIGHT_RUN_DIR injected (env authority when pointer absent) ---
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-reuse-'))
  const stackRunDir = path.join(tmpRoot, 'stack-run')
  fs.mkdirSync(path.join(stackRunDir, 'traces'), { recursive: true })
  fs.mkdirSync(path.join(stackRunDir, 'logs'), { recursive: true })

  // Case 1: Terminal 2 env+pointer on an isolated diary under the monorepo test tree
  // (temp dirs outside apps/web/.tmp are healed away by findNewest when a live stack exists).
  const isolatedReuseDir = path.join(testDiaryParent, `smoke-reuse-${process.pid}`)
  fs.mkdirSync(path.join(isolatedReuseDir, 'traces'), { recursive: true })
  fs.mkdirSync(path.join(isolatedReuseDir, 'logs'), { recursive: true })
  fs.writeFileSync(path.join(isolatedReuseDir, 'traces', 'backend-request-1.json'), '{}\n')
  writePointerForSmoke(isolatedReuseDir)

  process.env.PLAYWRIGHT_E2E = '1'
  process.env.PLAYWRIGHT_RUN_DIR = isolatedReuseDir
  process.env.PLAYWRIGHT_SKIP_BACKEND = '1'
  process.env.PLAYWRIGHT_SKIP_WEB_SERVER = '1'
  process.env.PLAYWRIGHT_SKIP_ANVIL = '1'
  process.env.PLAYWRIGHT_REUSE_SERVERS = '1'

  const beforeCreate = new Set(listTestDiaryChildren())
  const ensure1 = loadEnsure()
  const diary1 = ensure1()
  const afterCreate = listTestDiaryChildren().filter((name) => !beforeCreate.has(name))

  if (!diary1 || path.resolve(diary1.runDir) !== path.resolve(isolatedReuseDir)) {
    console.error('[run-diary.warmReuse.smoke] FAIL env-reuse expected', isolatedReuseDir, 'got', diary1?.runDir)
    failed = true
  } else if (afterCreate.length > 0) {
    console.error('[run-diary.warmReuse.smoke] FAIL env-reuse created new test diary dirs', afterCreate)
    failed = true
  } else {
    console.log('[run-diary.warmReuse.smoke] OK env-injection reuse', isolatedReuseDir)
  }

  fs.rmSync(isolatedReuseDir, { recursive: true, force: true })
  fs.rmSync(tmpRoot, { recursive: true, force: true })

  // --- 2) Fail-closed: warm flags, no env, no pointer → throw; must not create ---
  // Skip when the monorepo already has backend-artifact diaries (live stack): findNewest would
  // reattach instead of throwing — that heal is intentional for Terminal 2, not this smoke.
  delete process.env.PLAYWRIGHT_RUN_DIR
  clearPointerForSmoke()
  const hasLiveBackendDiary = listTestDiaryChildren().some((name) => {
    const dir = path.join(testDiaryParent, name)
    try {
      const traces = path.join(dir, 'traces')
      return (
        fs.existsSync(traces) &&
        fs.readdirSync(traces).some((f) => f.startsWith('backend-request-'))
      )
    } catch {
      return false
    }
  })
  if (hasLiveBackendDiary) {
    console.log('[run-diary.warmReuse.smoke] SKIP fail-closed (live backend diary present)')
  } else {
    process.env.PLAYWRIGHT_E2E = '1'
    process.env.PLAYWRIGHT_SKIP_BACKEND = '1'
    process.env.PLAYWRIGHT_SKIP_WEB_SERVER = '1'
    process.env.PLAYWRIGHT_SKIP_ANVIL = '1'
    process.env.PLAYWRIGHT_REUSE_SERVERS = '1'

    const beforeFail = new Set(listTestDiaryChildren())
    const ensure2 = loadEnsure()
    let threw = false
    try {
      ensure2()
    } catch {
      threw = true
    }
    const leaked = listTestDiaryChildren().filter((name) => !beforeFail.has(name))
    if (!threw) {
      console.error('[run-diary.warmReuse.smoke] FAIL expected throw when warm diary missing')
      failed = true
    } else if (leaked.length > 0) {
      console.error('[run-diary.warmReuse.smoke] FAIL fail-closed still created', leaked)
      failed = true
    } else if (fs.existsSync(pointerPath)) {
      console.error('[run-diary.warmReuse.smoke] FAIL fail-closed wrote pointer', fs.readFileSync(pointerPath, 'utf8'))
      failed = true
    } else {
      console.log('[run-diary.warmReuse.smoke] OK fail-closed without diary')
    }
  }

  // --- 3) Terminal 1 stack start: always mint a fresh diary (never re-attach stale pointer) ---
  const staleStackDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-diary-stale-stack-'))
  fs.mkdirSync(path.join(staleStackDir, 'traces'), { recursive: true })
  fs.mkdirSync(path.join(staleStackDir, 'logs'), { recursive: true })
  fs.writeFileSync(path.join(staleStackDir, 'traces', 'backend-request-1.json'), '{}\n')
  writePointerForSmoke(staleStackDir)
  process.env.PLAYWRIGHT_RUN_DIR = staleStackDir
  delete process.env.PLAYWRIGHT_SKIP_BACKEND
  delete process.env.PLAYWRIGHT_SKIP_WEB_SERVER
  delete process.env.PLAYWRIGHT_SKIP_ANVIL
  delete process.env.PLAYWRIGHT_REUSE_SERVERS
  process.env.PLAYWRIGHT_E2E = '1'

  const beforeFresh = new Set(listTestDiaryChildren())
  const runDiaryPath = require.resolve('./run-diary.cjs')
  delete require.cache[runDiaryPath]
  const { initializeFreshPlaywrightStackRunDiary } = require('./run-diary.cjs')
  const fresh = initializeFreshPlaywrightStackRunDiary()
  const afterFresh = listTestDiaryChildren().filter((name) => !beforeFresh.has(name))
  const pointerAfter = fs.existsSync(pointerPath) ? fs.readFileSync(pointerPath, 'utf8').trim() : ''

  if (!fresh?.runDir) {
    console.error('[run-diary.warmReuse.smoke] FAIL fresh stack diary missing')
    failed = true
  } else if (path.resolve(fresh.runDir) === path.resolve(staleStackDir)) {
    console.error('[run-diary.warmReuse.smoke] FAIL fresh stack reattached stale diary', fresh.runDir)
    failed = true
  } else if (afterFresh.length < 1) {
    console.error('[run-diary.warmReuse.smoke] FAIL fresh stack did not create test/<timestamp> dir')
    failed = true
  } else if (path.resolve(pointerAfter) !== path.resolve(fresh.runDir)) {
    console.error('[run-diary.warmReuse.smoke] FAIL pointer not updated to fresh diary', pointerAfter, fresh.runDir)
    failed = true
  } else {
    console.log('[run-diary.warmReuse.smoke] OK fresh stack diary', fresh.runDir)
  }
  fs.rmSync(staleStackDir, { recursive: true, force: true })
} finally {
  restoreEnvAndPointer()
}

process.exitCode = failed ? 1 : 0

function clearPointerForSmoke() {
  if (fs.existsSync(pointerPath)) {
    fs.rmSync(pointerPath, { force: true })
  }
}

/** @param {string} runDir */
function writePointerForSmoke(runDir) {
  fs.mkdirSync(path.dirname(pointerPath), { recursive: true })
  fs.writeFileSync(pointerPath, `${runDir}\n`, 'utf8')
}

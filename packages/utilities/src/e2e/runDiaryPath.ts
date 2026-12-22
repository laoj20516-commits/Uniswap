import fs from 'node:fs'
import path from 'node:path'

export const PLAYWRIGHT_DIARY_POINTER_REL = path.join(
  'apps',
  'web',
  '.tmp',
  'playwright',
  '.current-run-dir',
)

export function isPlaywrightE2eRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.PLAYWRIGHT_E2E === '1' || env.IS_E2E_TEST === 'true'
}

/**
 * Warm reuse: Terminal 2 inherits stack servers (`REUSE_SERVERS` / `SKIP_*=1`).
 * Must never create a second run diary (would split backend sticky RUN_DIR from the reporter).
 */
export function isPlaywrightWarmStackReuseEnv(env: NodeJS.ProcessEnv = process.env): boolean {
  return (
    env.PLAYWRIGHT_REUSE_SERVERS === '1' ||
    env.PLAYWRIGHT_SKIP_BACKEND === '1' ||
    env.PLAYWRIGHT_SKIP_WEB_SERVER === '1' ||
    env.PLAYWRIGHT_SKIP_ANVIL === '1'
  )
}

export function resolveRepoRootFromCwd(cwd: string = process.cwd()): string {
  const normalized = path.resolve(cwd)
  if (normalized.endsWith(`${path.sep}backend`)) {
    return path.dirname(normalized)
  }
  if (normalized.endsWith(`${path.sep}apps${path.sep}web`)) {
    return path.resolve(normalized, '..', '..')
  }
  return normalized
}

export function readPlaywrightRunDirFromPointer(repoRoot?: string): string | null {
  const root = repoRoot ?? resolveRepoRootFromCwd()
  const pointerPath = path.join(root, PLAYWRIGHT_DIARY_POINTER_REL)
  if (!fs.existsSync(pointerPath)) {
    return null
  }
  const runDir = fs.readFileSync(pointerPath, 'utf8').trim()
  return runDir && fs.existsSync(runDir) ? runDir : null
}

/**
 * True when a run diary already has evidence of a live/recent backend session.
 * Prefer `logs/backend.log` (written from stack boot) over traces alone — a fresh stack
 * pointer has a backend.log before any `backend-request-*` snapshots exist; healing to an
 * older sticky env that still has traces would steal `.current-run-dir` away from Terminal 1.
 */
export function hasPlaywrightBackendDiaryArtifacts(runDir: string): boolean {
  const backendLog = path.join(runDir, 'logs', 'backend.log')
  try {
    if (fs.existsSync(backendLog) && fs.statSync(backendLog).size > 0) {
      return true
    }
  } catch {
    // fall through to traces
  }
  const tracesDir = path.join(runDir, 'traces')
  if (!fs.existsSync(tracesDir)) {
    return false
  }
  try {
    return fs.readdirSync(tracesDir).some((name) => name.startsWith('backend-request-'))
  } catch {
    return false
  }
}

/** mtime of the freshest backend evidence in a diary (backend.log preferred). */
export function playwrightBackendDiaryArtifactMtimeMs(runDir: string): number {
  const backendLog = path.join(runDir, 'logs', 'backend.log')
  try {
    if (fs.existsSync(backendLog)) {
      return fs.statSync(backendLog).mtimeMs
    }
  } catch {
    // ignore
  }
  const tracesDir = path.join(runDir, 'traces')
  try {
    if (!fs.existsSync(tracesDir)) {
      return 0
    }
    let newest = 0
    for (const name of fs.readdirSync(tracesDir)) {
      if (!name.startsWith('backend-request-')) {
        continue
      }
      const mtimeMs = fs.statSync(path.join(tracesDir, name)).mtimeMs
      if (mtimeMs > newest) {
        newest = mtimeMs
      }
    }
    return newest
  } catch {
    return 0
  }
}

export type WarmStackPlaywrightRunDirResolution = {
  runDir: string
  source: 'env' | 'pointer' | 'env+pointer'
  ignoredStaleEnv?: string
}

/**
 * Resolve the stack session diary for warm reuse.
 *
 * Authority: Terminal 1 `playwright:e2e:stack` writes `PLAYWRIGHT_RUN_DIR` + `.current-run-dir`.
 * When env and pointer disagree, **pointer wins** (live stack) so a stale shell env cannot steal
 * the pointer away from the running backend.
 */
export function resolveWarmStackPlaywrightRunDir(
  env: NodeJS.ProcessEnv = process.env,
  repoRoot?: string,
): WarmStackPlaywrightRunDirResolution | null {
  const rawEnv = env.PLAYWRIGHT_RUN_DIR?.trim()
  const fromEnv = rawEnv && fs.existsSync(rawEnv) ? path.resolve(rawEnv) : null
  const fromPointerRaw = readPlaywrightRunDirFromPointer(repoRoot)
  const fromPointer = fromPointerRaw ? path.resolve(fromPointerRaw) : null

  if (fromEnv && fromPointer) {
    if (fromEnv !== fromPointer) {
      return { runDir: fromPointer, source: 'pointer', ignoredStaleEnv: fromEnv }
    }
    return { runDir: fromPointer, source: 'env+pointer' }
  }
  if (fromPointer) {
    return { runDir: fromPointer, source: 'pointer' }
  }
  if (fromEnv) {
    return { runDir: fromEnv, source: 'env' }
  }
  return null
}

/**
 * When pointer and sticky env disagree: if the pointer diary has no backend artifacts but the
 * env diary does, the pointer was stolen by a cold create while a reused backend kept writing
 * to its sticky RUN_DIR. Heal by reattaching to the sticky backend session.
 */
export function healStolenPlaywrightRunDiaryPointer(
  resolution: WarmStackPlaywrightRunDirResolution,
): WarmStackPlaywrightRunDirResolution {
  if (!resolution.ignoredStaleEnv) {
    return resolution
  }
  const pointerHas = hasPlaywrightBackendDiaryArtifacts(resolution.runDir)
  const stickyHas = hasPlaywrightBackendDiaryArtifacts(resolution.ignoredStaleEnv)
  // Only heal toward sticky when pointer has *no* backend evidence. If the pointer is a
  // freshly restarted stack (backend.log present, traces not yet), keep the pointer.
  if (!pointerHas && stickyHas) {
    return {
      runDir: resolution.ignoredStaleEnv,
      source: 'env',
      ignoredStaleEnv: resolution.runDir,
    }
  }
  // Both sides have evidence: prefer the diary with the newer backend.log / traces.
  if (pointerHas && stickyHas) {
    const pointerMtime = playwrightBackendDiaryArtifactMtimeMs(resolution.runDir)
    const stickyMtime = playwrightBackendDiaryArtifactMtimeMs(resolution.ignoredStaleEnv)
    if (stickyMtime > pointerMtime + 2_000) {
      return {
        runDir: resolution.ignoredStaleEnv,
        source: 'env',
        ignoredStaleEnv: resolution.runDir,
      }
    }
  }
  return resolution
}

/**
 * Newest `apps/web/.tmp/playwright/test/<ts>` that already has backend-request snapshots.
 * Used when the pointer/env diary is empty but a reused backend kept writing elsewhere.
 */
export function findNewestPlaywrightBackendDiaryRunDir(repoRoot?: string): string | null {
  const root = repoRoot ?? resolveRepoRootFromCwd()
  const testRoot = path.join(root, 'apps', 'web', '.tmp', 'playwright', 'test')
  if (!fs.existsSync(testRoot)) {
    return null
  }
  let newest: { dir: string; mtimeMs: number } | null = null
  for (const name of fs.readdirSync(testRoot)) {
    const dir = path.join(testRoot, name)
    let st: fs.Stats
    try {
      st = fs.statSync(dir)
    } catch {
      continue
    }
    if (!st.isDirectory() || !hasPlaywrightBackendDiaryArtifacts(dir)) {
      continue
    }
    const artifactMtimeMs = playwrightBackendDiaryArtifactMtimeMs(dir)
    const mtimeMs = artifactMtimeMs > 0 ? artifactMtimeMs : st.mtimeMs
    if (!newest || mtimeMs > newest.mtimeMs) {
      newest = { dir: path.resolve(dir), mtimeMs }
    }
  }
  return newest?.dir ?? null
}

/**
 * Resolve + heal stolen pointer; if the chosen diary still has no backend artifacts, reattach to
 * the newest diary that does (reused backend sticky session after a cold pointer steal).
 */
export function resolvePlaywrightRunDiaryRunDirForReuse(
  env: NodeJS.ProcessEnv = process.env,
  repoRoot?: string,
): WarmStackPlaywrightRunDirResolution | null {
  const resolved = resolveWarmStackPlaywrightRunDir(env, repoRoot)
  if (!resolved) {
    const newest = findNewestPlaywrightBackendDiaryRunDir(repoRoot)
    return newest ? { runDir: newest, source: 'env' } : null
  }
  const healed = healStolenPlaywrightRunDiaryPointer(resolved)
  if (hasPlaywrightBackendDiaryArtifacts(healed.runDir)) {
    return healed
  }
  const newest = findNewestPlaywrightBackendDiaryRunDir(repoRoot)
  if (newest && newest !== path.resolve(healed.runDir)) {
    return {
      runDir: newest,
      source: 'env',
      ignoredStaleEnv: healed.runDir,
    }
  }
  return healed
}

/**
 * Resolve the active Playwright run diary for writers (backend traces) and readers (asserts).
 *
 * Always uses the same env/pointer contract as warm reuse: when both exist and disagree,
 * **pointer wins** after {@link healStolenPlaywrightRunDiaryPointer}. A reused backend keeps a
 * sticky `PLAYWRIGHT_RUN_DIR` from boot; a cold create may steal `.current-run-dir` — heal keeps
 * Amplitude / trading diary emits on the sticky session until the pointer is corrected.
 *
 * **Jest exception:** when `JEST_WORKER_ID` is set, an explicit existing `PLAYWRIGHT_RUN_DIR`
 * wins over the warm-stack pointer. Jest unit workers are never the Playwright stack process;
 * preferring env keeps tests (e.g. amplitudeHarness diary) isolated from a live
 * `apps/web/.tmp/playwright/.current-run-dir` even if `PLAYWRIGHT_E2E` leaked into the shell.
 */
export function resolvePlaywrightRunDiaryRunDir(
  env: NodeJS.ProcessEnv = process.env,
  repoRoot?: string,
): string | null {
  if (env.JEST_WORKER_ID !== undefined) {
    const rawEnv = env.PLAYWRIGHT_RUN_DIR?.trim()
    if (rawEnv && fs.existsSync(rawEnv)) {
      return path.resolve(rawEnv)
    }
  }
  const resolved = resolveWarmStackPlaywrightRunDir(env, repoRoot)
  if (!resolved) {
    return null
  }
  return healStolenPlaywrightRunDiaryPointer(resolved).runDir
}

export function writePlaywrightRunDiaryPointer(runDir: string, repoRoot?: string): void {
  const root = repoRoot ?? resolveRepoRootFromCwd()
  const pointerPath = path.join(root, PLAYWRIGHT_DIARY_POINTER_REL)
  const dir = path.dirname(pointerPath)
  fs.mkdirSync(dir, { recursive: true })
  const tmpPath = path.join(dir, `.current-run-dir.${process.pid}.${Date.now()}.tmp`)
  fs.writeFileSync(tmpPath, `${runDir}\n`, 'utf8')
  try {
    fs.renameSync(tmpPath, pointerPath)
  } catch {
    // Windows: rename cannot replace an existing file.
    try {
      fs.unlinkSync(pointerPath)
    } catch {
      // ignore missing
    }
    fs.renameSync(tmpPath, pointerPath)
  }
}

export function resolvePlaywrightRunDiaryBackendLogPath(
  env: NodeJS.ProcessEnv = process.env,
  repoRoot?: string,
): string | null {
  if (!isPlaywrightE2eRuntime(env)) {
    return null
  }
  const runDir = resolvePlaywrightRunDiaryRunDir(env, repoRoot)
  if (!runDir) {
    return null
  }
  const logPath = path.join(runDir, 'logs', 'backend.log')
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true })
  } catch {
    return null
  }
  return logPath
}

export function resolvePlaywrightRunDiaryTracesDir(
  env: NodeJS.ProcessEnv = process.env,
  repoRoot?: string,
): string | null {
  const runDir = resolvePlaywrightRunDiaryRunDir(env, repoRoot)
  return runDir ? path.join(runDir, 'traces') : null
}

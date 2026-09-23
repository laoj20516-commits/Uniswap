/**
 * Windows-safe long-running process spawn for Playwright webServer wrappers.
 * Avoids nested `shell: true` + `cross-env` chains that can exit early under piped stdio.
 * Uses `node path/to/cli.mjs` instead of `.cmd` shims (spawn EINVAL on Windows without shell).
 *
 * Playwright 1.49 prefixes piped webServer output as `[WebServer]` (the `name` field in config is
 * metadata only). Each start-* script passes `serviceName` (`Anvil` / `Backend` / `Frontend`) so
 * lines read `[WebServer] [Backend] …` and map to the real process.
 *
 * Child stdout/stderr are piped once and line-mirrored to the wrapper **stdout only** — no `inherit`
 * (avoids Windows double-echo when Playwright reads both pipes). Pair with `stderr: 'ignore'` on
 * webServer entries in `playwright.config.ts`.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { resolvePlaywrightRunDiaryRunDirFromPointer } from './run-diary.cjs'

/** Grace period before SIGTERM escalates to process-tree kill (Playwright webServer teardown). */
const E2E_SHUTDOWN_GRACE_MS = Number.parseInt(process.env.PLAYWRIGHT_E2E_SHUTDOWN_GRACE_MS || '8000', 10)

/** Foundry Drop flush wait — align with run-anvil-fork / integ-shards (storage.json on clean exit). */
const ANVIL_SHUTDOWN_FLUSH_MS = Number.parseInt(
  process.env.ANVIL_SHUTDOWN_FLUSH_TIMEOUT_MS || process.env.PLAYWRIGHT_E2E_ANVIL_FLUSH_MS || '20000',
  10,
)

/**
 * @param {number | undefined} pid
 * @returns {boolean}
 */
export function isProcessAlive(pid) {
  if (!pid || pid <= 0) {
    return false
  }
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * Soft-stop a Node wrapper (SIGINT → SIGTERM). Foundry anvil flushes storage.json on Drop;
 * force `taskkill /F` skips Drop (integ-shards uses SIGINT first).
 * @param {number | undefined} pid
 * @param {{ graceMs?: number, label?: string }} [options]
 * @returns {Promise<boolean>} true if process exited before force-kill
 */
export async function gracefulStopProcessTree(pid, options = {}) {
  if (!pid || pid <= 0) {
    return true
  }
  const graceMs =
    Number.isFinite(options.graceMs) && options.graceMs > 0
      ? options.graceMs
      : Number.isFinite(ANVIL_SHUTDOWN_FLUSH_MS) && ANVIL_SHUTDOWN_FLUSH_MS >= 1000
        ? ANVIL_SHUTDOWN_FLUSH_MS
        : 20_000
  const label = options.label ?? `pid=${pid}`

  for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM'])) {
    if (!isProcessAlive(pid)) {
      return true
    }
    try {
      process.kill(pid, signal)
      if (options.label) {
        console.log(`[e2e-process] ${label}: sent ${signal}, waiting up to ${graceMs}ms for Foundry flush…`)
      }
    } catch {
      return true
    }
    const deadline = Date.now() + graceMs
    while (Date.now() < deadline) {
      if (!isProcessAlive(pid)) {
        return true
      }
      await new Promise((r) => setTimeout(r, 200))
    }
  }

  console.warn(`[e2e-process] ${label}: flush wait exceeded; force-killing process tree`)
  killProcessTree(pid)
  return !isProcessAlive(pid)
}

/**
 * Kill a process and its descendants. SIGTERM on the wrapper alone leaves tsx/craco/anvil on Windows.
 * Prefer {@link gracefulStopProcessTree} for Anvil so Foundry can flush `~/.foundry/.../storage.json`.
 * @param {number | undefined} pid
 */
export function killProcessTree(pid) {
  if (!pid || pid <= 0) {
    return
  }
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      shell: true,
      windowsHide: true,
    })
    return
  }
  try {
    process.kill(-pid, 'SIGTERM')
  } catch {
    try {
      process.kill(pid, 'SIGTERM')
    } catch {
      /* ignore */
    }
  }
}

/**
 * @param {import('node:child_process').ChildProcess} child
 * @param {string} serviceName
 */
export function mirrorE2eServiceOutput(child, serviceName) {
  let pending = ''
  /** Skip Express "Request aborted" + following stack frames (client cancel / readiness poll). */
  let suppressAbortedStack = 0
  const prefix = `[${serviceName}] `
  /** Stable filename: Anvil → anvil.log (warm-reuse diaries resolve pointer per line). */
  const logFileBase = String(serviceName).toLowerCase().replace(/\s+/g, '-')

  /**
   * Re-resolve on every line so a later `playwright:test` diary pointer still receives
   * live stack output (manual `playwright:e2e:stack` + warm reuse closed loop).
   */
  const appendDiaryLine = (line) => {
    const runDir = process.env.PLAYWRIGHT_RUN_DIR?.trim() || resolvePlaywrightRunDiaryRunDirFromPointer()
    if (!runDir || !logFileBase) {
      return
    }
    const logPath = path.join(runDir, 'logs', `${logFileBase}.log`)
    try {
      fs.mkdirSync(path.dirname(logPath), { recursive: true })
      fs.appendFileSync(logPath, `${line}\n`, 'utf8')
    } catch {
      // best-effort — never block stack stdout mirroring
    }
  }

  const shouldSuppressLine = (line) => {
    if (/^Error: Request aborted\s*$/.test(line)) {
      suppressAbortedStack = 8
      return true
    }
    if (suppressAbortedStack > 0) {
      suppressAbortedStack -= 1
      if (
        /^\s+at\s/.test(line) ||
        /node_modules[/\\]express[/\\]lib[/\\]response\.js/.test(line) ||
        /process\.processImmediate/.test(line)
      ) {
        return true
      }
      suppressAbortedStack = 0
    }
    return false
  }

  const emitLine = (line) => {
    if (line.length > 0 && !shouldSuppressLine(line)) {
      process.stdout.write(`${prefix}${line}\n`)
      appendDiaryLine(line)
    }
  }

  const writeLines = (chunk) => {
    pending += chunk.toString()
    const lines = pending.split(/\r?\n/)
    pending = lines.pop() ?? ''
    for (const line of lines) {
      emitLine(line)
    }
  }

  child.stdout.on('data', writeLines)
  child.stderr.on('data', writeLines)

  child.on('close', () => {
    if (pending.length > 0) {
      emitLine(pending)
      pending = ''
    }
  })
}

/**
 * @param {string} cwd
 * @param {string} packageName
 * @param {string} scriptRelativePath
 * @returns {{ command: string; args: string[] }}
 */
export function resolveNodePackageScript(cwd, packageName, scriptRelativePath) {
  const searchRoots = [cwd, path.join(cwd, '..'), path.join(cwd, '..', '..')]
  for (const root of searchRoots) {
    const scriptPath = path.join(root, 'node_modules', packageName, scriptRelativePath)
    if (fs.existsSync(scriptPath)) {
      return { command: process.execPath, args: [scriptPath] }
    }
  }
  throw new Error(`[e2e-process-utils] Could not resolve ${packageName}/${scriptRelativePath} from ${cwd}`)
}

/**
 * Playwright test runner sets NODE_OPTIONS=--require=.../register-module-aliases.cjs.
 * That hook must not reach backend tsx / craco children or startup exits early (exit 1).
 * @param {NodeJS.ProcessEnv} env
 * @returns {NodeJS.ProcessEnv}
 */
export function stripPlaywrightNodeOptions(env) {
  const next = { ...env }
  const raw = String(next.NODE_OPTIONS || '').trim()
  if (!raw) {
    return next
  }
  const filtered = raw
    .split(/\s+/)
    .filter((token) => !token.includes('register-module-aliases.cjs'))
    .join(' ')
    .trim()
  if (filtered) {
    next.NODE_OPTIONS = filtered
  } else {
    delete next.NODE_OPTIONS
  }
  return next
}

/**
 * @param {string} extra
 * @returns {string | undefined}
 */
export function mergeNodeOptions(extra) {
  const existing = String(process.env.NODE_OPTIONS || '').trim()
  const add = String(extra || '').trim()
  if (!add) {
    return existing || undefined
  }
  if (!existing) {
    return add
  }
  return `${existing} ${add}`.trim()
}

/**
 * @param {{
 *   label: string
 *   serviceName: string
 *   cwd: string
 *   command: string
 *   args?: string[]
 *   env?: NodeJS.ProcessEnv
 *   mirrorOutput?: boolean — when false, child stdio is ignored. Backend uses winston File transport
 *   into `PLAYWRIGHT_RUN_DIR/logs/backend.log` (see backend/src/utils/logger.ts); piping tsx stdout
 *   would duplicate logs and risk EPIPE when Console transport writes to a closed Playwright pipe.
 * }} options
 * @returns {import('node:child_process').ChildProcess}
 */
export function spawnLongRunningProcess({
  label,
  serviceName,
  cwd,
  command,
  args = [],
  env = process.env,
  mirrorOutput = true,
}) {
  // When not mirroring, ignore child stdout/stderr instead of piping + resume().
  // Piped stdout + winston Console transport → EPIPE uncaughtException on Windows Playwright webServer.
  const child = spawn(command, args, {
    cwd,
    env,
    stdio: mirrorOutput ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'ignore', 'ignore'],
    shell: false,
    windowsHide: true,
  })

  if (mirrorOutput) {
    mirrorE2eServiceOutput(child, serviceName)
  }

  let shuttingDown = false
  /** @type {NodeJS.Timeout | undefined} */
  let shutdownTimer

  const finishShutdown = (exitCode = 0) => {
    if (shutdownTimer) {
      clearTimeout(shutdownTimer)
      shutdownTimer = undefined
    }
    process.exit(exitCode)
  }

  child.on('error', (err) => {
    console.error(`[${serviceName}] [${label}] failed to spawn:`, err.message)
    finishShutdown(1)
  })

  child.on('exit', (code, signal) => {
    if (shuttingDown) {
      finishShutdown(0)
      return
    }
    if (signal) {
      console.error(`[${serviceName}] [${label}] process killed:`, signal)
      finishShutdown(1)
      return
    }
    finishShutdown(code ?? 1)
  })

  const gracefulShutdown = () => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    const pid = child.pid
    if (!pid) {
      finishShutdown(0)
      return
    }
    const isAnvil = String(serviceName).toLowerCase() === 'anvil'
    const firstSignal = isAnvil ? 'SIGINT' : 'SIGTERM'
    const graceMs = isAnvil
      ? Number.isFinite(ANVIL_SHUTDOWN_FLUSH_MS) && ANVIL_SHUTDOWN_FLUSH_MS >= 1000
        ? ANVIL_SHUTDOWN_FLUSH_MS
        : 20_000
      : E2E_SHUTDOWN_GRACE_MS
    try {
      // Anvil/Foundry: SIGINT → run-anvil-fork Drop flushes ~/.foundry/.../storage.json (integ parity).
      child.kill(firstSignal)
    } catch {
      /* child may already be gone */
    }
    shutdownTimer = setTimeout(() => {
      killProcessTree(pid)
      finishShutdown(0)
    }, graceMs)
    shutdownTimer.unref?.()
  }

  process.once('SIGINT', gracefulShutdown)
  process.once('SIGTERM', gracefulShutdown)

  return child
}

/**
 * @param {string} label
 * @param {string} serviceName
 * @param {string} cwd
 * @param {string} scriptPath
 * @param {NodeJS.ProcessEnv} env
 */
export function runNodeScriptOrExit(label, serviceName, cwd, scriptPath, env) {
  const result = spawnSync(process.execPath, [scriptPath], {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
  })
  const prefix = `[${serviceName}] `
  if (result.stdout) {
    for (const line of result.stdout.toString().split(/\r?\n/)) {
      if (line.length > 0) {
        process.stdout.write(`${prefix}${line}\n`)
      }
    }
  }
  if (result.stderr) {
    for (const line of result.stderr.toString().split(/\r?\n/)) {
      if (line.length > 0) {
        process.stdout.write(`${prefix}${line}\n`)
      }
    }
  }
  if (result.error) {
    console.error(`[${serviceName}] [${label}] failed to run ${scriptPath}:`, result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

/**
 * Shared Cypress harness helpers: Windows-safe process-tree teardown + per-step log tee.
 */
import { spawn, spawnSync } from 'node:child_process'
import { logNote } from './harness-results.mjs'

/**
 * Kill a process and its descendants. SIGTERM alone often leaves tsx/craco/anvil on Windows.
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
 * Mirror child stdout/stderr to the terminal and a step log file.
 * @param {import('node:child_process').ChildProcess} child
 * @param {import('node:fs').WriteStream} logStream
 */
export function mirrorChildOutput(child, logStream) {
  const mirror = (chunk, writer) => {
    writer.write(chunk)
    logStream.write(chunk)
  }
  child.stdout?.on('data', (chunk) => mirror(chunk, process.stdout))
  child.stderr?.on('data', (chunk) => mirror(chunk, process.stderr))
}

/**
 * @param {string} command
 * @param {string[]} args
 * @param {import('node:child_process').SpawnOptionsWithoutStdio} options
 * @param {import('node:fs').WriteStream} logStream
 * @returns {import('node:child_process').ChildProcess}
 */
export function spawnWithHarnessLog(command, args, options, logStream) {
  const child = spawn(command, args, {
    ...options,
    stdio: ['inherit', 'pipe', 'pipe'],
  })
  mirrorChildOutput(child, logStream)
  return child
}

/**
 * @param {string} stepName
 * @param {string} message
 */
export function logStepNote(stepName, message) {
  logNote(`>>> [${stepName}] ${message}`)
}

/**
 * @param {Array<{ pid?: number } | null | undefined>} children
 * @param {number | undefined} upstreamPid
 */
export function shutdownHarnessChildren(children, upstreamPid) {
  for (const child of children) {
    killProcessTree(child?.pid)
  }
  killProcessTree(upstreamPid)
}

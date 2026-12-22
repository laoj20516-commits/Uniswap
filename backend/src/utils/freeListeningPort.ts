/**
 * Free a TCP listen port held by a stale Node process (dev / local only by default).
 * Used before every httpServer.listen so nodemon restarts and duplicate `yarn dev` do not EADDRINUSE.
 */
import { execSync } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'

import { getLogger } from './logger.js'

const LOG_PREFIX = 'freeListeningPort'

function parseAutoFreeEnv(): boolean {
  const raw = process.env.BACKEND_AUTO_FREE_PORT?.trim().toLowerCase()
  if (raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on') {
    return true
  }
  if (raw === '0' || raw === 'false' || raw === 'no' || raw === 'off') {
    return false
  }
  return process.env.NODE_ENV !== 'production'
}

/** Whether this process should attempt to stop stale node listeners before bind. */
export function shouldAutoFreeStaleNodeOnPort(): boolean {
  return parseAutoFreeEnv()
}

function listListeningPids(targetPort: number): number[] {
  if (process.platform === 'win32') {
    try {
      const out = execSync(`netstat -ano | findstr ":${targetPort}"`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      })
      const pids = new Set<number>()
      for (const line of out.split(/\r?\n/)) {
        if (!line.includes('LISTENING')) {
          continue
        }
        const parts = line.trim().split(/\s+/)
        const pid = Number(parts[parts.length - 1])
        if (Number.isFinite(pid) && pid > 0) {
          pids.add(pid)
        }
      }
      return [...pids]
    } catch {
      return []
    }
  }

  try {
    const out = execSync(`lsof -nP -iTCP:${targetPort} -sTCP:LISTEN -t 2>/dev/null || true`, {
      encoding: 'utf8',
      shell: '/bin/sh',
    })
    return out
      .split(/\r?\n/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
  } catch {
    return []
  }
}

function isNodeProcess(pid: number): boolean {
  if (process.platform === 'win32') {
    try {
      const out = execSync(`tasklist /FI "PID eq ${pid}" /NH`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      })
      return /node\.exe/i.test(out)
    } catch {
      return false
    }
  }
  try {
    const out = execSync(`ps -p ${pid} -o comm= 2>/dev/null || true`, { encoding: 'utf8', shell: '/bin/sh' })
    return /node/i.test(out)
  } catch {
    return false
  }
}

function killPid(pid: number): void {
  if (process.platform === 'win32') {
    execSync(`taskkill /PID ${pid} /F`, { stdio: 'ignore' })
    return
  }
  execSync(`kill -9 ${pid}`, { stdio: 'ignore' })
}

export type FreeStaleNodeListeningPortResult = {
  port: number
  attempted: boolean
  killedPids: number[]
  skippedNonNodePids: number[]
}

/**
 * Stop stale node processes listening on `port` (never kills `excludePid`, usually own pid).
 * Production: no-op unless BACKEND_AUTO_FREE_PORT=true.
 */
export async function freeStaleNodeListeningPort(
  port: number,
  options?: { excludePid?: number; maxRounds?: number },
): Promise<FreeStaleNodeListeningPortResult> {
  const excludePid = options?.excludePid ?? process.pid
  const maxRounds = options?.maxRounds ?? 3
  const result: FreeStaleNodeListeningPortResult = {
    port,
    attempted: false,
    killedPids: [],
    skippedNonNodePids: [],
  }

  if (!shouldAutoFreeStaleNodeOnPort()) {
    return result
  }

  result.attempted = true

  for (let round = 0; round < maxRounds; round += 1) {
    const pids = listListeningPids(port).filter((pid) => pid !== excludePid)
    if (pids.length === 0) {
      break
    }

    for (const pid of pids) {
      if (!isNodeProcess(pid)) {
        result.skippedNonNodePids.push(pid)
        getLogger().warn(`${LOG_PREFIX}: port ${port} held by pid ${pid} (not node); skip auto-kill`, {
          port,
          pid,
          hint: 'Set BACKEND_PORT to another port or stop the process manually.',
        })
        continue
      }
      getLogger().info(`${LOG_PREFIX}: stopping stale node on port ${port}`, { port, pid })
      try {
        killPid(pid)
        result.killedPids.push(pid)
      } catch (err) {
        getLogger().warn(`${LOG_PREFIX}: failed to kill pid ${pid}`, {
          port,
          pid,
          error: err instanceof Error ? err.message : String(err),
        })
      }
    }

    await sleep(150)
  }

  return result
}

/** Resolve backend listen port from env (BACKEND_PORT). */
export function resolveBackendListenPort(): number {
  const n = Number(process.env.BACKEND_PORT || 4000)
  return Number.isFinite(n) && n > 0 ? n : 4000
}

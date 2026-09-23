#!/usr/bin/env node
/**
 * Tear down Playwright E2E stack listeners (Anvil / backend / frontend / rpc-stub).
 *
 * Foundry official closed loop: soft-stop Anvil (:8545 / :8546) with SIGINT first so
 * `~/.foundry/cache/rpc/<chain>/<block>/storage.json` can flush (Rust Drop). Force
 * process-tree kill only after flush grace — matches integ-shards `killAnvil`.
 *
 *   node playwright/cleanup-e2e-stack.mjs
 *   node playwright/cleanup-e2e-stack.mjs --dry-run
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gracefulStopProcessTree, killProcessTree } from './e2e-process-utils.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dryRun = process.argv.includes('--dry-run')

/** Ports that host Anvil / prepare-ready — prefer Foundry flush before force-kill. */
const ANVIL_PORTS = new Set([8545, 8546, 18_545])

function parsePortsArg() {
  const raw = process.argv.find((a) => a.startsWith('--ports='))
  const frontendPort = Number.parseInt(process.env.PLAYWRIGHT_WEB_PORT || process.env.PORT || '3000', 10)
  const backendPort = Number.parseInt(process.env.BACKEND_PORT || '4000', 10)
  const defaults = [8545, 8546, 18_545, backendPort, 4001, frontendPort].filter(
    (n) => Number.isFinite(n) && n > 0 && n <= 65535,
  )
  if (!raw) {
    return [...new Set(defaults)]
  }
  const list = raw
    .slice('--ports='.length)
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 65535)
  return list.length > 0 ? [...new Set(list)] : [...new Set(defaults)]
}

/**
 * @param {number[]} ports
 * @returns {{ pid: number, ports: number[] }[]}
 */
function listenersByPid(ports) {
  const scriptPath = path.resolve(__dirname, '../scripts/freeAnvilPorts.mjs')
  /** @type {Map<number, number[]>} */
  const byPid = new Map()
  for (const port of ports) {
    const result = spawnSync(
      process.execPath,
      [scriptPath, '--dry-run', `--ports=${port}`],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      },
    )
    const combined = `${result.stdout || ''}\n${result.stderr || ''}`
    const match = combined.match(/将结束 PID:\s*([\d,\s]+)/) || combined.match(/PID:\s*([\d,\s]+)/)
    if (!match) {
      continue
    }
    for (const part of match[1].split(',')) {
      const pid = Number(part.trim())
      if (!Number.isFinite(pid) || pid <= 0) {
        continue
      }
      const list = byPid.get(pid) ?? []
      list.push(port)
      byPid.set(pid, list)
    }
  }
  return [...byPid.entries()].map(([pid, portList]) => ({ pid, ports: portList }))
}

async function main() {
  const ports = parsePortsArg()
  console.log('[playwright/cleanup-e2e-stack] ports:', ports.join(', '), dryRun ? '(dry-run)' : '')

  const listeners = listenersByPid(ports).sort((a, b) => a.pid - b.pid)
  if (listeners.length === 0) {
    console.log('[playwright/cleanup-e2e-stack] no listeners; stack already clean.')
    return
  }

  console.log(
    '[playwright/cleanup-e2e-stack] PIDs:',
    listeners.map((l) => `${l.pid}[${l.ports.join(',')}]`).join(', '),
  )
  if (dryRun) {
    return
  }

  const anvilListeners = listeners.filter((l) => l.ports.some((p) => ANVIL_PORTS.has(p)))
  const otherListeners = listeners.filter((l) => !l.ports.some((p) => ANVIL_PORTS.has(p)))

  for (const { pid } of anvilListeners) {
    console.log(`[playwright/cleanup-e2e-stack] graceful Anvil stop PID ${pid} (Foundry storage.json flush)`)
    await gracefulStopProcessTree(pid, { label: `anvil-pid=${pid}` })
  }

  for (const { pid } of otherListeners) {
    killProcessTree(pid)
    console.log('[playwright/cleanup-e2e-stack] killed tree for PID', pid)
  }
}

main().catch((err) => {
  console.error('[playwright/cleanup-e2e-stack]', err instanceof Error ? err.message : err)
  process.exit(1)
})

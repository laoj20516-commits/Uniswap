#!/usr/bin/env node
/**
 * 结束监听本机 Anvil / rpc-stub 常用端口上的进程（默认 8545、8546、4000、4001）。
 * 用于一键栈启动前清端口，或卡死进程残留。
 *
 * 用法（仓库根或任意目录）：
 *   node apps/web/scripts/freeAnvilPorts.mjs
 *   node apps/web/scripts/freeAnvilPorts.mjs --dry-run          # 只打印 PID，不杀
 *   node apps/web/scripts/freeAnvilPorts.mjs --ports=8545,4000  # 自定义端口列表
 *
 * Windows：用 cmd + chcp 437 + netstat -ano 解析 PID，避免 Windows PowerShell 5.1 的
 * stderr 编码（GBK/UTF-8 混用）与 Get-NetTCPConnection 偶发问题；无需额外安装依赖。
 */

import { execFileSync, execSync } from 'node:child_process'
import process from 'node:process'

const dryRun = process.argv.includes('--dry-run')

function parsePortsArg() {
  const raw = process.argv.find((a) => a.startsWith('--ports='))
  if (!raw) return [8545, 8546, 4000, 4001]
  const list = raw
    .slice('--ports='.length)
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 65535)
  return list.length > 0 ? list : [8545, 8546, 4000, 4001]
}

function resolveCmdExePath() {
  if (process.env.SystemRoot) {
    return `${process.env.SystemRoot}\\System32\\cmd.exe`
  }
  if (process.env.windir) {
    return `${process.env.windir}\\System32\\cmd.exe`
  }
  return 'C:\\Windows\\System32\\cmd.exe'
}

/** @param {string} localAddr e.g. 0.0.0.0:8545 or [::]:8545 */
function localPortFromNetstatAddress(localAddr) {
  if (localAddr.includes(']:')) {
    const m = localAddr.match(/\]:(\d+)\s*$/)
    return m ? Number(m[1]) : NaN
  }
  const m = localAddr.match(/:(\d+)\s*$/)
  return m ? Number(m[1]) : NaN
}

/** TCP LISTEN / 正在监听 等状态（chcp 437 下多为 LISTENING） */
function isTcpListeningState(state) {
  if (!state) return false
  if (state === 'LISTENING') return true
  return /监听/i.test(state)
}

/**
 * Windows：一次 netstat，避免 PowerShell；stdio 丢弃 stderr，终端不再混入乱码。
 * @returns {number[]}
 */
function pidsListeningOnPortsWin(ports) {
  const want = new Set([...new Set(ports)].filter((n) => n > 0 && n <= 65535))
  if (want.size === 0) {
    return []
  }
  let out = ''
  try {
    out = execFileSync(resolveCmdExePath(), ['/d', '/s', '/c', 'chcp 437 >nul && netstat -ano'], {
      encoding: 'utf8',
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch {
    return []
  }
  const pids = new Set()
  for (const line of out.split(/\r?\n/)) {
    const t = line.trim()
    if (!/^tcp\s+/i.test(t)) {
      continue
    }
    const parts = t.split(/\s+/).filter(Boolean)
    if (parts.length < 5) {
      continue
    }
    const localAddr = parts[1]
    const state = parts[parts.length - 2]
    const pid = Number(parts[parts.length - 1])
    if (!Number.isFinite(pid) || pid <= 0) {
      continue
    }
    if (!isTcpListeningState(state)) {
      continue
    }
    const localPort = localPortFromNetstatAddress(localAddr)
    if (!want.has(localPort)) {
      continue
    }
    pids.add(pid)
  }
  return [...pids].sort((a, b) => a - b)
}

/** @returns {number[]} */
function pidsListeningOnPortUnix(port) {
  try {
    const out = execSync(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t 2>/dev/null || true`, {
      encoding: 'utf8',
      shell: true,
    })
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s))
      .map((s) => Number(s))
  } catch {
    return []
  }
}

function resolveTaskkillPath() {
  if (process.env.SystemRoot) {
    return `${process.env.SystemRoot}\\System32\\taskkill.exe`
  }
  if (process.env.windir) {
    return `${process.env.windir}\\System32\\taskkill.exe`
  }
  return 'C:\\Windows\\System32\\taskkill.exe'
}

function killPidWin(pid) {
  execFileSync(resolveTaskkillPath(), ['/PID', String(pid), '/T', '/F'], {
    stdio: 'inherit',
    windowsHide: true,
  })
}

function killPidUnix(pid) {
  try {
    execSync(`kill -9 ${pid}`, { stdio: 'ignore', shell: true })
  } catch {
    /* ignore */
  }
}

function main() {
  const ports = parsePortsArg()
  console.log('[free-anvil-ports] 端口:', ports.join(', '), dryRun ? '(dry-run)' : '')

  let pids =
    process.platform === 'win32'
      ? pidsListeningOnPortsWin(ports)
      : [...new Set(ports.flatMap((p) => pidsListeningOnPortUnix(p)))]

  pids = [...new Set(pids)].sort((a, b) => a - b)

  if (pids.length === 0) {
    console.log('[free-anvil-ports] 无监听进程，无需结束。')
    return
  }

  console.log('[free-anvil-ports] 将结束 PID:', pids.join(', '))

  if (dryRun) {
    return
  }

  for (const pid of pids) {
    try {
      if (process.platform === 'win32') {
        killPidWin(pid)
        console.log('[free-anvil-ports] 已结束', pid)
      } else {
        killPidUnix(pid)
        console.log('[free-anvil-ports] 已发送信号', pid)
      }
    } catch (e) {
      console.error('[free-anvil-ports] 无法结束', pid, e instanceof Error ? e.message : e)
    }
  }
}

main()

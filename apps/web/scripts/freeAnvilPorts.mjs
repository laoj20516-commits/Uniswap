#!/usr/bin/env node
/**
 * 结束监听本机 Anvil / rpc-stub 常用端口上的进程（默认 8545、8546、4000、4001）。
 * 用于一键栈启动前清端口，或卡死进程残留。
 *
 * 用法（仓库根或任意目录）：
 *   node apps/web/scripts/freeAnvilPorts.mjs
 *   node apps/web/scripts/freeAnvilPorts.mjs --dry-run          # 只打印 PID，不杀
 *   node apps/web/scripts/freeAnvilPorts.mjs --ports=8545,4000  # 自定义端口列表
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

/** @returns {number[]} */
function pidsListeningOnPortsWin(ports) {
  const uniq = [...new Set(ports)].sort((a, b) => a - b)
  const portCsv = uniq.join(',')
  const script = [
    `$p = @(${portCsv})`,
    `$ids = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique`,
    `$ids | ForEach-Object { if ($_ -and $_ -gt 0) { [Console]::Out.WriteLine($_) } }`,
  ].join('; ')
  try {
    const out = execFileSync(
      process.env.SystemRoot
        ? `${process.env.SystemRoot}\\System32\\WindowsPowerShell\\v1.0\\powershell.exe`
        : 'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { encoding: 'utf8', windowsHide: true },
    )
    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => /^\d+$/.test(s))
      .map((s) => Number(s))
      .filter((n) => n > 0)
  } catch {
    return []
  }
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
  execFileSync(resolveTaskkillPath(), ['/PID', String(pid), '/F'], {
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

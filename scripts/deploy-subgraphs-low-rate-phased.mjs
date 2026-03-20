#!/usr/bin/env node
/**
 * 低限流分阶段部署编排器。
 *
 * 目标：避免 4 组子图任务同时追历史导致 RPC 峰值过高，
 * 将部署拆成阶段串行执行，并在阶段间等待（固定或自适应）。
 *
 * 默认阶段：
 *   1) V3      -> yarn subgraph:deploy:low-rate
 *   2) V2      -> yarn subgraph:deploy:low-rate:v2
 *   3) V4      -> yarn subgraph:deploy:low-rate:v4
 *   4) Volume  -> yarn subgraph:deploy:low-rate:volume
 *
 * 用法：
 *   node scripts/deploy-subgraphs-low-rate-phased.mjs
 *   node scripts/deploy-subgraphs-low-rate-phased.mjs --delay-minutes=10
 *   node scripts/deploy-subgraphs-low-rate-phased.mjs --adaptive
 *   node scripts/deploy-subgraphs-low-rate-phased.mjs --adaptive --delay-minutes=20
 *   node scripts/deploy-subgraphs-low-rate-phased.mjs --from-phase=3
 *   node scripts/deploy-subgraphs-low-rate-phased.mjs --dry-run
 *   node scripts/deploy-subgraphs-low-rate-phased.mjs --no-wait
 *
 * 参数：
 *   --delay-minutes=N   阶段间等待分钟数，默认 15（建议范围 10-30）；adaptive 时作基准/上限
 *   --adaptive          根据 graph-node 日志同步压力自动延长/缩短等待（需可执行 docker logs）
 *   --from-phase=N      从第 N 阶段开始（1-4）
 *   --dry-run           仅打印计划，不执行
 *   --no-wait           阶段间不等待
 *
 * 自适应逻辑：采样 graph-node 最近日志，统计 "Scanning blocks" 频率与 429/413/limit 等错误；
 * 压力大或见限流则延长等待（上限 --delay-minutes），压力小则缩短（下限 5 分钟）。
 * 容器名可通过环境变量 GRAPH_NODE_CONTAINER_NAME 覆盖（默认尝试 graph-node 或含 graph-node 的容器）。
 */

import path from 'node:path'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

const ADAPTIVE_MIN_MINUTES = 5
const ADAPTIVE_MAX_MINUTES = 45
const LOG_TAIL_LINES = 800

function parseArgv(argv) {
  let delayMinutes = 15
  let fromPhase = 1
  let dryRun = false
  let noWait = false
  let adaptive = false

  for (const arg of argv) {
    if (arg.startsWith('--delay-minutes=')) {
      const value = parseInt(arg.slice('--delay-minutes='.length), 10)
      if (!Number.isInteger(value) || value < 0) {
        throw new Error('--delay-minutes 需为 >= 0 的整数')
      }
      delayMinutes = value
    } else if (arg.startsWith('--from-phase=')) {
      const value = parseInt(arg.slice('--from-phase='.length), 10)
      if (!Number.isInteger(value) || value < 1 || value > 4) {
        throw new Error('--from-phase 需为 1-4')
      }
      fromPhase = value
    } else if (arg === '--dry-run') {
      dryRun = true
    } else if (arg === '--no-wait') {
      noWait = true
    } else if (arg === '--adaptive') {
      adaptive = true
    }
  }

  return { delayMinutes, fromPhase, dryRun, noWait, adaptive }
}

/** 解析 graph-node 最近日志，返回 { scanLines, rateLimitLike, errorLike } */
function parseGraphNodeLogs(text) {
  const lines = (text || '').split(/\r?\n/).filter(Boolean)
  let scanLines = 0
  let rateLimitLike = 0
  let errorLike = 0
  const ratePattern = /\b(429|413|block\s*range\s*limit|rate\s*limit|too\s*many|limit\s*exceeded)\b/i
  const errPattern = /\b(403|502|503|timeout|connection\s*refused)\b/i
  for (const line of lines) {
    if (/Scanning blocks|Scanned blocks|Done processing trigger/i.test(line)) scanLines++
    if (ratePattern.test(line)) rateLimitLike++
    if (errPattern.test(line)) errorLike++
  }
  return { scanLines, rateLimitLike, errorLike, totalLines: lines.length }
}

/** 根据压力计算等待分钟数（在 ADAPTIVE_MIN_MINUTES ~ cap 之间），并返回说明 */
function computeAdaptiveWaitMinutes(metrics, capMinutes) {
  const cap = Math.min(ADAPTIVE_MAX_MINUTES, Math.max(ADAPTIVE_MIN_MINUTES, capMinutes || 15))
  const { scanLines, rateLimitLike, errorLike } = metrics
  let minutes = Math.max(ADAPTIVE_MIN_MINUTES, Math.min(cap, 10))
  let reason = 'baseline'

  if (rateLimitLike > 0 || errorLike >= 2) {
    minutes = Math.min(cap, Math.max(minutes, 15 + rateLimitLike * 5 + errorLike * 3))
    reason = `backoff: rate/limit-like=${rateLimitLike} error-like=${errorLike}`
  } else if (scanLines > 300) {
    minutes = Math.min(cap, Math.max(minutes, 12 + Math.floor(scanLines / 100)))
    reason = `high activity: ~${scanLines} scan/trigger lines in tail`
  } else if (scanLines > 100) {
    minutes = Math.min(cap, Math.max(minutes, 10))
    reason = `moderate activity: ~${scanLines} scan/trigger lines`
  } else if (scanLines < 20 && rateLimitLike === 0 && errorLike === 0) {
    minutes = Math.max(ADAPTIVE_MIN_MINUTES, Math.min(10, cap))
    reason = 'low activity, shortening wait'
  }

  minutes = Math.round(Math.max(ADAPTIVE_MIN_MINUTES, Math.min(cap, minutes)))
  return { minutes, reason }
}

/** 获取 graph-node 容器名：环境变量 > 含 graph-node 的运行中容器 */
function getGraphNodeContainerName() {
  const fromEnv = process.env.GRAPH_NODE_CONTAINER_NAME
  if (fromEnv && fromEnv.trim()) return fromEnv.trim()
  try {
    const out = execSync('docker ps --format "{{.Names}}"', { encoding: 'utf8', maxBuffer: 1024 * 1024 })
    const name = out.split(/\r?\n/).map((s) => s.trim()).find((s) => s && s.includes('graph-node'))
    if (name) return name
  } catch (_) {}
  return 'graph-node'
}

/** 拉取 graph-node 最近日志（无则返回空字符串） */
function fetchGraphNodeLogs(containerName, tail = LOG_TAIL_LINES) {
  try {
    const out = execSync(`docker logs --tail ${tail} "${containerName}" 2>&1`, {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
    })
    return out || ''
  } catch (_) {
    return ''
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function run(cmd, cwd = ROOT) {
  execSync(cmd, { cwd, stdio: 'inherit', shell: true })
}

async function main() {
  const { delayMinutes, fromPhase, dryRun, noWait, adaptive } = parseArgv(process.argv.slice(2))

  if (!noWait && !adaptive && (delayMinutes < 10 || delayMinutes > 30)) {
    console.warn('[WARN] 建议将 --delay-minutes 设置在 10-30 之间；当前值：', delayMinutes)
  }

  const phases = [
    { id: 1, name: 'V3 (core)', cmd: 'yarn subgraph:deploy:low-rate' },
    { id: 2, name: 'V2', cmd: 'yarn subgraph:deploy:low-rate:v2' },
    { id: 3, name: 'V4 (base)', cmd: 'yarn subgraph:deploy:low-rate:v4' },
    { id: 4, name: 'Volume + crvUSD', cmd: 'yarn subgraph:deploy:low-rate:volume' },
  ].filter((p) => p.id >= fromPhase)

  console.log('')
  console.log('=== Low-rate phased deploy plan ===')
  console.log('Start from phase:', fromPhase)
  if (noWait) {
    console.log('Delay between phases: disabled (--no-wait)')
  } else if (adaptive) {
    console.log('Delay between phases: adaptive (--adaptive), cap', delayMinutes, 'min')
  } else {
    console.log('Delay between phases:', delayMinutes, 'minutes')
  }
  for (const p of phases) {
    console.log(`- Phase ${p.id}: ${p.name} -> ${p.cmd}`)
  }
  console.log('')

  if (dryRun) {
    console.log('[--dry-run] No commands executed.')
    return
  }

  let graphNodeContainer = null
  if (adaptive) {
    graphNodeContainer = getGraphNodeContainerName()
    console.log('[adaptive] Graph Node container:', graphNodeContainer)
  }

  for (let i = 0; i < phases.length; i++) {
    const phase = phases[i]
    const isLast = i === phases.length - 1
    console.log(`\n=== Phase ${phase.id}/4: ${phase.name} ===`)
    run(phase.cmd, ROOT)

    if (!isLast && !noWait) {
      const next = phases[i + 1]
      let waitMinutes = delayMinutes
      let reason = `${delayMinutes} min (fixed)`

      if (adaptive && graphNodeContainer) {
        const rawLogs = fetchGraphNodeLogs(graphNodeContainer)
        const metrics = parseGraphNodeLogs(rawLogs)
        const result = computeAdaptiveWaitMinutes(metrics, delayMinutes)
        waitMinutes = result.minutes
        reason = result.reason
        console.log(
          `\n[adaptive] Log sample: scan/trigger lines=${metrics.scanLines} rateLimit-like=${metrics.rateLimitLike} error-like=${metrics.errorLike} -> wait ${waitMinutes} min (${reason})`
        )
      }

      console.log(
        `\nPhase ${phase.id} done. Waiting ${waitMinutes} minutes before Phase ${next.id} (${next.name})...`
      )
      await sleep(waitMinutes * 60 * 1000)
    }
  }

  console.log('\nAll phases completed.')
}

main().catch((err) => {
  console.error('\nFailed:', err.message)
  process.exitCode = 1
})

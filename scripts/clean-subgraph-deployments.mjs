#!/usr/bin/env node
/**
 * 清理本地 Graph Node 上的旧子图部署（生产友好：仅移除本仓库约定的 5 个子图名称）。
 * 适用于：更换 startBlock 后希望重新从头同步、或释放磁盘前清理旧版本数据。
 *
 * 使用方式：
 *   node scripts/clean-subgraph-deployments.mjs              # 交互确认后执行
 *   node scripts/clean-subgraph-deployments.mjs --yes        # 跳过确认（CI/脚本用）
 *   node scripts/clean-subgraph-deployments.mjs --dry-run    # 仅列出将移除的子图，不执行
 *   node scripts/clean-subgraph-deployments.mjs --graph-node-url=http://localhost:8000
 *
 * 完全重置（清空所有数据）：docker compose down → 删除 postgres_data 卷 → docker compose up -d → 再部署。
 */

import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { getDeployUrls } from './load-deploy-env.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')

/** 仅移除这些子图名称，避免误删其他部署（生产安全） */
const SUBGRAPH_NAMES = [
  'uniswap/uniswap-v3',
  'uniswap/uniswap-v2',
  'uniswap/uniswap-v4',
  'volume/volume-mainnet',
  'volume/crvusd-mainnet',
]

async function removeViaAdminApi(adminUrl, name) {
  const body = JSON.stringify({
    jsonrpc: '2.0',
    method: 'subgraph_remove',
    params: [name],
    id: 1,
  })
  const url = adminUrl.startsWith('http') ? adminUrl : `http://${adminUrl}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  }).catch(() => null)
  if (!res) return { ok: false, error: 'Connection failed' }
  const data = await res.json().catch(() => ({}))
  if (data.error) return { ok: false, error: data.error.message || JSON.stringify(data.error) }
  return { ok: true }
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      resolve((answer || '').trim().toLowerCase())
    })
  })
}

async function main() {
  const argv = process.argv.slice(2)
  const dryRun = argv.includes('--dry-run')
  const skipConfirm = argv.includes('--yes') || argv.includes('-y')
  const { adminUrl } = getDeployUrls(REPO_ROOT, argv)

  console.log('Graph Node admin URL:', adminUrl)
  console.log('Subgraphs to remove (whitelist):')
  SUBGRAPH_NAMES.forEach((name) => console.log('  -', name))
  console.log('')

  if (dryRun) {
    console.log('[--dry-run] No changes made. Run without --dry-run to remove, or use --yes to skip confirmation.')
    process.exitCode = 0
    return
  }

  if (!skipConfirm) {
    const answer = await ask(`Remove ${SUBGRAPH_NAMES.length} subgraph(s) above? [y/N] `)
    if (answer !== 'y' && answer !== 'yes') {
      console.log('Aborted.')
      process.exitCode = 0
      return
    }
  }

  console.log('Removing...\n')
  let removed = 0
  let failed = 0
  for (const name of SUBGRAPH_NAMES) {
    const result = await removeViaAdminApi(adminUrl, name)
    if (result.ok) {
      console.log('  [OK] Removed (or not present):', name)
      removed++
    } else {
      console.log('  [--]', name, ':', result.error || 'skip')
      failed++
    }
  }

  if (failed === SUBGRAPH_NAMES.length) {
    console.log('\nAll attempts failed (admin API unreachable or not supported).')
    console.log('  - Ensure Graph Node is up and port 8020 is open.')
    console.log('  - Full reset: docker compose down → remove postgres_data volume → docker compose up -d → deploy.')
    console.log('')
    process.exitCode = 1
    return
  }

  console.log('\nDone. Redeploy with: node scripts/deploy-all-subgraphs-local.mjs')
  if (failed > 0) {
    console.log('Some removals failed; use full reset if you need to clear all data.')
  }
}

main()

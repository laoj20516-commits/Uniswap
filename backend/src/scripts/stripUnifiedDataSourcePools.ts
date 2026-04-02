/**
 * 从 unifiedDataSource.json 中移除 pools 数组内容（置为 []），减小体积并避免与 localPools.json 重复。
 * getLocalPools() 在 unified.pools 为空时使用 localPools.json。
 * 日常请用 `yarn consolidate:unified-data-source`（默认不再写入 pools）；若需把池子合并进 unified，用 `yarn consolidate:unified-data-source:with-pools`。
 *
 * Usage: yarn exec tsx src/scripts/stripUnifiedDataSourcePools.ts
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'

const WEB = getBackendWebDir()
const UNIFIED = path.join(WEB, 'unifiedDataSource.json')

async function main(): Promise<void> {
  if (!fs.existsSync(UNIFIED)) {
    console.error('File not found:', UNIFIED)
    process.exit(1)
  }
  const raw = fs.readFileSync(UNIFIED, 'utf-8')
  const data = JSON.parse(raw) as {
    metadata?: { generatedAt?: string; description?: string; [k: string]: unknown }
    pools?: unknown[]
    [k: string]: unknown
  }

  const before = Array.isArray(data.pools) ? data.pools.length : 0
  data.pools = []
  if (!data.metadata || typeof data.metadata !== 'object') {
    data.metadata = { version: { major: 1, minor: 0, patch: 0 }, generatedAt: '', description: '' }
  }
  data.metadata.generatedAt = new Date().toISOString()
  const prevDesc = typeof data.metadata.description === 'string' ? data.metadata.description : ''
  data.metadata.description =
    prevDesc +
    (prevDesc && !prevDesc.endsWith('.') ? '. ' : ' ') +
    'Pools array cleared; use backend/src/web/localPools.json for pool data.'

  fs.writeFileSync(UNIFIED, JSON.stringify(data, null, 2), 'utf-8')
  const bytes = fs.statSync(UNIFIED).size
  console.log(`Stripped pools from unifiedDataSource.json (removed ${before} pool entries).`)
  console.log(`New file size: ${(bytes / 1024 / 1024).toFixed(2)} MB`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

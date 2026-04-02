/**
 * 扫描 backend/src/web/unifiedDataSource.json，按 chainId 修正 `chain`（与 chainAddresses 映射一致），
 * 可选备份后写回。
 *
 *   tsx src/scripts/fixUnifiedDataSourceChainFromChainId.ts
 *   tsx src/scripts/fixUnifiedDataSourceChainFromChainId.ts --dry-run
 *
 * 合并进统一流程：consolidate 写入前也会调用同一对齐逻辑（见 unifiedDataSourceChainAlignment.ts）。
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { alignChainFieldsFromChainIdInPlace } from './unifiedDataSourceChainAlignment.js'

const dryRun = process.argv.includes('--dry-run')

const webDir = getBackendWebDir()
const unifiedPath = path.join(webDir, 'unifiedDataSource.json')
const backupPath = path.join(webDir, 'unifiedDataSource.json.bak')

function main(): void {
  if (!fs.existsSync(unifiedPath)) {
    console.error(`找不到文件: ${unifiedPath}`)
    process.exit(1)
  }

  console.log(`读取 ${unifiedPath} …`)
  const raw = fs.readFileSync(unifiedPath, 'utf-8')
  let data: unknown
  try {
    data = JSON.parse(raw) as unknown
  } catch (e) {
    console.error('JSON 解析失败:', e instanceof Error ? e.message : e)
    process.exit(1)
  }

  const stats = alignChainFieldsFromChainIdInPlace(data, dryRun)
  console.log(
    `${dryRun ? '[dry-run] ' : ''}对齐 chain 字段: ${stats.chainFieldFixes} 处；非 Universe chainId 节点: ${stats.unknownChainIdNodes}`,
  )

  if (dryRun) {
    console.log('dry-run：未写入文件')
    return
  }

  if (stats.chainFieldFixes > 0) {
    try {
      fs.copyFileSync(unifiedPath, backupPath)
      console.log(`已备份 -> ${backupPath}`)
    } catch (e) {
      console.warn('备份失败（仍尝试写入）:', e instanceof Error ? e.message : e)
    }
  }

  const out = `${JSON.stringify(data, null, 2)}\n`
  fs.writeFileSync(unifiedPath, out, 'utf-8')
  console.log(`已写回 ${unifiedPath}`)
}

main()

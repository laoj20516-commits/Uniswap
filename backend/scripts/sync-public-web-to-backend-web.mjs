#!/usr/bin/env node
/**
 * 将 apps/web/public/web（你从线上拷下来的 /web 镜像）合并进 backend/src/web，
 * 使读盘逻辑（localDataService、imageProxy、token 列表路径等）与线上一致。
 *
 * - 递归复制：源有则覆盖目标；**不删除**目标里源没有的文件（保留 localPools.json、localTokens.json 等后端生成物）。
 * - 符号链接按 copy-web-build 方式尽量解析为实体。
 *
 * Usage（在 backend 目录）:
 *   yarn sync:public-web-to-backend-web
 *   node scripts/sync-public-web-to-backend-web.mjs --dry-run
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const repoRoot = path.resolve(backendRoot, '..')
const sourceRoot = path.join(repoRoot, 'apps', 'web', 'public', 'web')
const targetRoot = path.join(backendRoot, 'src', 'web')

function log(msg, level = 'info') {
  const p = level === 'error' ? '❌' : level === 'warn' ? '⚠️' : 'ℹ️'
  console.log(`${p} ${msg}`)
}

function safeDestName(name) {
  let s = String(name)
  while (s.length > 1 && s.endsWith('.')) s = s.slice(0, -1)
  return s || name
}

/**
 * 合并复制：仅添加/覆盖，不删目标侧多余文件
 * @returns {{ files: number }}
 */
function copyMerge(srcDir, destDir, dryRun, stats) {
  if (!fs.existsSync(srcDir)) {
    return stats
  }
  let entries
  try {
    entries = fs.readdirSync(srcDir, { withFileTypes: true })
  } catch {
    return stats
  }

  if (!dryRun && !fs.existsSync(destDir)) {
    fs.mkdirSync(destDir, { recursive: true })
  }

  for (const entry of entries) {
    const name = safeDestName(entry.name)
    const from = path.join(srcDir, entry.name)
    const to = path.join(destDir, name)

    if (entry.isSymbolicLink()) {
      try {
        const resolved = path.resolve(path.dirname(from), fs.readlinkSync(from))
        if (fs.existsSync(resolved)) {
          const st = fs.statSync(resolved)
          if (st.isDirectory()) {
            if (!dryRun && !fs.existsSync(to)) fs.mkdirSync(to, { recursive: true })
            copyMerge(resolved, to, dryRun, stats)
          } else {
            stats.files++
            if (dryRun) continue
            fs.mkdirSync(path.dirname(to), { recursive: true })
            fs.copyFileSync(resolved, to)
          }
        }
      } catch {
        /* skip bad symlink */
      }
      continue
    }

    if (entry.isDirectory()) {
      if (!dryRun && !fs.existsSync(to)) {
        fs.mkdirSync(to, { recursive: true })
      }
      copyMerge(from, to, dryRun, stats)
    } else {
      stats.files++
      if (dryRun) continue
      fs.mkdirSync(path.dirname(to), { recursive: true })
      fs.copyFileSync(from, to)
    }
  }
  return stats
}

function main() {
  const dryRun = process.argv.includes('--dry-run')

  if (!fs.existsSync(sourceRoot)) {
    log(`Source not found: ${sourceRoot}`, 'error')
    log('Ensure apps/web/public/web exists (线上镜像目录).', 'warn')
    process.exit(1)
  }

  if (!dryRun && !fs.existsSync(targetRoot)) {
    fs.mkdirSync(targetRoot, { recursive: true })
  }

  log(`Source: ${sourceRoot}`)
  log(`Target: ${targetRoot}`)
  if (dryRun) log('Dry run — no files written.')

  const stats = copyMerge(sourceRoot, targetRoot, dryRun, { files: 0 })
  log(`Done. ${dryRun ? 'Would copy' : 'Copied'} ${stats.files} files.`)
}

main()

#!/usr/bin/env node
/**
 * 清理构建与缓存目录（跨平台，仅用 Node 内置 fs）
 * 覆盖根目录 + workspaces（apps/*, packages/*, config/*, backend）
 */
const fs = require('fs')
const path = require('path')

const root = path.resolve(__dirname, '..')

// 根目录及固定路径（含 packages/uniswap，该包用 tsc -b 可能无 dist，但统一尝试清理）
const dirs = [
  'node_modules/.turbo',
  'apps/web/build',
  'apps/web/.wrangler',
  'apps/web/.tamagui',
  'backend/dist',
  '.cache',
  'apps/web/node_modules/.cache',
  'server/node_modules/.cache',
  'packages/uniswap/dist',
  'packages/uniswap/build',
  'packages/uniswap/.cache',
  'packages/uniswap/node_modules/.cache',
  'packages/uniswap/node_modules/.turbo',
]

// workspaces 下各子包内常见构建/缓存目录名（含 Turbo 缓存）
const workspaceRelDirs = ['dist', 'build', '.cache', '.wrangler', '.tamagui', 'node_modules/.cache', 'node_modules/.turbo']

function removeIfExists(relPath) {
  const full = path.join(root, relPath)
  try {
    if (fs.existsSync(full)) {
      fs.rmSync(full, { recursive: true, force: true })
      console.log('Removed:', relPath)
    }
  } catch (e) {
    console.warn('Skip:', relPath, e.message)
  }
}

dirs.forEach(removeIfExists)

// 遍历 workspaces 目录（与 package.json workspaces 一致）
;['apps', 'packages', 'config'].forEach((workspaceDir) => {
  const base = path.join(root, workspaceDir)
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) return
  const subdirs = fs.readdirSync(base, { withFileTypes: true })
  subdirs.forEach((d) => {
    if (!d.isDirectory()) return
    const pkgRoot = path.join(workspaceDir, d.name)
    workspaceRelDirs.forEach((rel) => removeIfExists(path.join(pkgRoot, rel)))
  })
})

// backend 单独列出，其 dist 已在 dirs 中，这里只补 node_modules/.cache 等
workspaceRelDirs.forEach((rel) => removeIfExists(path.join('backend', rel)))

console.log('clean:caches done.')

/**
 * Monorepo 根目录 `.env.defaults` 解析（自 startDir 向上查找含该文件的目录）。
 */
const path = require('path')
const fs = require('fs')

function findRepoRootWithEnvDefaults(startDir) {
  let dir = path.resolve(startDir)
  for (;;) {
    if (fs.existsSync(path.join(dir, '.env.defaults'))) return dir
    const parent = path.dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}

function envDefaultsPathFrom(startDir) {
  const root = findRepoRootWithEnvDefaults(startDir)
  if (!root) {
    throw new Error(`[env] .env.defaults not found in parents of: ${path.resolve(startDir)}`)
  }
  return path.join(root, '.env.defaults')
}

module.exports = { findRepoRootWithEnvDefaults, envDefaultsPathFrom }

#!/usr/bin/env node
/**
 * 一键：Hardhat compile → sync-artifacts-to-build → 校验 build/*.json，
 * 并将 build/IUniswapV2Pair.json 的 abi 同步到 abis/IUniswapV2Pair.json（供未提交 build/ 时的解析与前端 import）。
 *
 * Usage（在 packages/v2-core 目录）:
 *   yarn full-compile
 *   node scripts/full-compile-build.mjs
 */

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(__dirname, '..')

function runYarnCompile() {
  const r = spawnSync('yarn', ['compile'], {
    cwd: pkgRoot,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env },
  })
  if (r.status !== 0 && r.status != null) {
    process.exit(r.status)
  }
  if (r.error) {
    console.error('[v2-core] spawn error:', r.error)
    process.exit(1)
  }
}

function listBuildJson() {
  const buildDir = join(pkgRoot, 'build')
  if (!existsSync(buildDir)) {
    return []
  }
  return readdirSync(buildDir).filter((f) => f.endsWith('.json'))
}

function verifyCriticalArtifacts(files) {
  const required = ['UniswapV2Pair.json']
  const missing = required.filter((name) => !files.includes(name))
  if (missing.length > 0) {
    console.error('[v2-core] build 缺少必要产物:', missing.join(', '))
    console.error('[v2-core] 当前 build/*.json:', files.length ? files.join(', ') : '(空)')
    process.exit(1)
  }
}

function syncIUniswapV2PairAbi() {
  const buildPath = join(pkgRoot, 'build', 'IUniswapV2Pair.json')
  const abisDir = join(pkgRoot, 'abis')
  const abisPath = join(abisDir, 'IUniswapV2Pair.json')

  if (!existsSync(buildPath)) {
    console.warn(
      '[v2-core] 未找到 build/IUniswapV2Pair.json（接口可能未参与编译输出），保留现有 abis/IUniswapV2Pair.json',
    )
    return
  }

  let raw
  try {
    raw = JSON.parse(readFileSync(buildPath, 'utf8'))
  } catch (e) {
    console.error('[v2-core] 无法解析 build/IUniswapV2Pair.json:', e)
    process.exit(1)
  }

  const abi = raw.abi
  if (!Array.isArray(abi)) {
    console.error('[v2-core] build/IUniswapV2Pair.json 缺少 abi 数组')
    process.exit(1)
  }

  mkdirSync(abisDir, { recursive: true })
  const payload = { abi }
  writeFileSync(abisPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log('[v2-core] 已同步 abis/IUniswapV2Pair.json（abi 条目数:', abi.length, '）')
}

console.log('[v2-core] full-compile-build: yarn compile（Hardhat + sync-artifacts，含 precompile clean）…')
runYarnCompile()

const jsonFiles = listBuildJson()
console.log('[v2-core] build 目录 JSON 文件数:', jsonFiles.length)
verifyCriticalArtifacts(jsonFiles)

syncIUniswapV2PairAbi()

console.log('[v2-core] full-compile-build 完成。')

#!/usr/bin/env node
/**
 * 一键：hardhat compile → 生成 artifacts/**，
 * 校验关键产物，并将 IUniswapV3PoolState 的 abi 同步到 abis/IUniswapV3PoolState.json
 * （与 apps/web 对 @uniswap/v3-core/artifacts/.../IUniswapV3PoolState.json 的 import 及 package exports 对齐）。
 *
 * Usage（在 packages/v3-core 目录）:
 *   yarn full-compile
 *   node scripts/full-compile-build.mjs
 */

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(__dirname, '..')

const REQUIRED_ARTIFACTS = [
  'artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json',
  'artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json',
  'artifacts/contracts/interfaces/pool/IUniswapV3PoolState.sol/IUniswapV3PoolState.json',
]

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
    console.error('[v3-core] spawn error:', r.error)
    process.exit(1)
  }
}

function verifyArtifacts() {
  const missing = REQUIRED_ARTIFACTS.filter((rel) => !existsSync(join(pkgRoot, rel)))
  if (missing.length > 0) {
    console.error('[v3-core] 缺少 artifact:', missing.join(', '))
    process.exit(1)
  }
}

function syncIUniswapV3PoolStateAbi() {
  const artPath = join(
    pkgRoot,
    'artifacts/contracts/interfaces/pool/IUniswapV3PoolState.sol/IUniswapV3PoolState.json',
  )
  const abisDir = join(pkgRoot, 'abis')
  const abisPath = join(abisDir, 'IUniswapV3PoolState.json')

  if (!existsSync(artPath)) {
    console.warn('[v3-core] 未找到 IUniswapV3PoolState artifact，跳过同步 abis')
    return
  }

  let raw
  try {
    raw = JSON.parse(readFileSync(artPath, 'utf8'))
  } catch (e) {
    console.error('[v3-core] 无法解析 IUniswapV3PoolState artifact:', e)
    process.exit(1)
  }

  if (!Array.isArray(raw.abi)) {
    console.error('[v3-core] artifact 缺少 abi 数组')
    process.exit(1)
  }

  mkdirSync(abisDir, { recursive: true })
  writeFileSync(abisPath, `${JSON.stringify({ abi: raw.abi }, null, 2)}\n`, 'utf8')
  console.log('[v3-core] 已同步 abis/IUniswapV3PoolState.json（abi 条目数:', raw.abi.length, '）')
}

console.log('[v3-core] full-compile-build: yarn compile（hardhat）…')
runYarnCompile()
verifyArtifacts()
syncIUniswapV3PoolStateAbi()
console.log('[v3-core] full-compile-build 完成。')

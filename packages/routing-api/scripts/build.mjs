#!/usr/bin/env node
/**
 * @uniswap/routing-api 独立构建入口。
 * 并行：外部 ABI typechain、v3-core typechain、v3-periphery typechain → 再 tsc。
 * 通过 node 直接执行 typechain/tsc CLI，避免 Windows shell 对 glob 的误解析。
 * v3 分两次写入同一 out-dir（等价于原 `?(v3-core|v3-periphery)` 单条 glob）。
 */
import { spawn } from 'child_process'
import { existsSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.resolve(pkgRoot, '../..')

/** 绝对 glob（POSIX 斜杠）；typechain 在 Windows 上对相对 ** glob 匹配不稳定 */
function absGlob(...segments) {
  return path.join(pkgRoot, ...segments).split(path.sep).join('/')
}

/** workspace 常把依赖提到仓库根 node_modules，需在「包内 → 根」两处查找 */
function resolvePackageDir(pkg) {
  const local = path.join(pkgRoot, 'node_modules', pkg)
  if (existsSync(local)) return local
  const hoisted = path.join(repoRoot, 'node_modules', pkg)
  if (existsSync(hoisted)) return hoisted
  throw new Error(`routing-api build: cannot find dependency "${pkg}" under package or repo node_modules`)
}

/** @param {string} pkg e.g. @uniswap/v3-core */
function absArtifactsContractsGlob(pkg) {
  return path.join(resolvePackageDir(pkg), 'artifacts', 'contracts', '**', '*.json').split(path.sep).join('/')
}

function resolveBinUnderNodeModules(rel) {
  const atRepo = path.join(repoRoot, 'node_modules', rel)
  const atPkg = path.join(pkgRoot, 'node_modules', rel)
  if (existsSync(atRepo)) return atRepo
  if (existsSync(atPkg)) return atPkg
  throw new Error(`routing-api build: missing ${rel} (tried repo and package node_modules)`)
}

const typechainCli = resolveBinUnderNodeModules(path.join('typechain', 'dist', 'cli', 'cli.js'))
const tscCli = resolveBinUnderNodeModules(path.join('typescript', 'lib', 'tsc.js'))

/** @param {string[]} args */
function runNode(script, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: pkgRoot,
      stdio: 'inherit',
      shell: false,
      env: process.env,
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`node ${path.basename(script)} exited with ${code}`))
    })
  })
}

const tc = (outDir, pattern) => [
  '--target',
  'ethers-v5',
  '--out-dir',
  outDir,
  pattern,
]

console.log('[routing-api build] TypeChain: generating typings (ext + v3-core + v3-periphery, parallel)…')
await Promise.all([
  runNode(typechainCli, tc('lib/types/ext', absGlob('lib', 'abis', '**', '*.json'))),
  runNode(typechainCli, tc('lib/types/v3', absArtifactsContractsGlob('@uniswap/v3-core'))),
  runNode(typechainCli, tc('lib/types/v3', absArtifactsContractsGlob('@uniswap/v3-periphery'))),
])
console.log('[routing-api build] TypeChain done. Running tsc (no further progress until complete; can take several minutes)…')
await runNode(tscCli, [])
console.log('[routing-api build] Done.')

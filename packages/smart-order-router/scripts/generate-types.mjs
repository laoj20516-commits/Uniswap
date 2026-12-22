#!/usr/bin/env node
/**
 * Cross-platform TypeChain for smart-order-router (hoisted deps at repo root; Windows-safe).
 */
import { spawn } from 'child_process'
import { existsSync } from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.resolve(pkgRoot, '../..')

function resolvePackageDir(pkg) {
  const local = path.join(pkgRoot, 'node_modules', pkg)
  if (existsSync(local)) return local
  const hoisted = path.join(repoRoot, 'node_modules', pkg)
  if (existsSync(hoisted)) return hoisted
  throw new Error(`smart-order-router: cannot find "${pkg}" in node_modules`)
}

function resolveBinUnderNodeModules(rel) {
  const atRepo = path.join(repoRoot, 'node_modules', rel)
  const atPkg = path.join(pkgRoot, 'node_modules', rel)
  if (existsSync(atRepo)) return atRepo
  if (existsSync(atPkg)) return atPkg
  throw new Error(`smart-order-router: missing ${rel}`)
}

const typechainCli = resolveBinUnderNodeModules(path.join('typechain', 'dist', 'cli', 'cli.js'))

function absGlob(...segments) {
  return path.join(pkgRoot, ...segments).split(path.sep).join('/')
}

function absArtifactsContractsGlob(pkg) {
  // Exclude Hardhat debug artifacts (*.dbg.json), which are not valid ABI inputs for TypeChain.
  return path.join(resolvePackageDir(pkg), 'artifacts', 'contracts', '**', '!(*.dbg).json').split(path.sep).join('/')
}

function absSwapRouterGlob() {
  return path
    .join(resolvePackageDir('@uniswap/swap-router-contracts'), 'artifacts', 'contracts', '**', '!(*.dbg).json')
    .split(path.sep)
    .join('/')
}

/** @param {string[]} args */
function runNode(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [typechainCli, ...args], {
      cwd: pkgRoot,
      stdio: 'inherit',
      shell: false,
      env: process.env,
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`typechain exited with ${code}`))
    })
  })
}

const tc = (outDir, pattern) => ['--target', 'ethers-v5', '--out-dir', outDir, pattern]

console.log('[smart-order-router] TypeChain: v2 / v3 / v4 / swap-router / abis…')
const v2core = path.join(resolvePackageDir('@uniswap/v2-core'), 'build', '*UniswapV2*.json').split(path.sep).join('/')
const v2peri = path.join(resolvePackageDir('@uniswap/v2-periphery'), 'build', '*UniswapV2*.json').split(path.sep).join('/')
await runNode(tc('src/types/v2', v2core))
await runNode(tc('src/types/v2', v2peri))
await Promise.all([
  runNode(tc('src/types/v3', absArtifactsContractsGlob('@uniswap/v3-core'))),
  runNode(tc('src/types/v3', absArtifactsContractsGlob('@uniswap/v3-periphery'))),
  runNode(tc('src/types/other', absSwapRouterGlob())),
  runNode(tc('src/types/other', absGlob('src', 'abis', '**', '*.json'))),
])
console.log('[smart-order-router] TypeChain done.')

/**
 * 在 Windows 上可靠地运行 typechain 生成 typings。
 * 因 @typechain/hardhat 的 glob 在 Windows 上可能得到空列表，导致 "Successfully generated 0 typings!"。
 * 本脚本用 fs 递归收集 artifacts 下所有合约 JSON（排除 build-info、*.dbg.json），再调用 typechain。
 *
 * 使用：在 packages/universal-router 下执行 node scripts/run-typechain.cjs
 * 或在 compile 中配合 hardhat compile --no-typechain 使用。
 */

const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const ARTIFACTS_DIR = path.join(ROOT, 'artifacts')
const OUT_DIR = path.join(ROOT, 'typechain')
const TARGET = 'ethers-v5'

/** 递归收集 artifacts 下所有合约 JSON，排除 build-info 与 .dbg.json */
function collectArtifactPaths(dir, list = []) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return list
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'build-info') continue
      collectArtifactPaths(full, list)
    } else if (e.name.endsWith('.json') && !e.name.endsWith('.dbg.json')) {
      list.push(path.resolve(full))
    }
  }
  return list
}

async function main() {
  const stubPath = path.join(OUT_DIR, 'index.d.ts')
  if (fs.existsSync(stubPath)) fs.unlinkSync(stubPath)
  const allFiles = collectArtifactPaths(ARTIFACTS_DIR)
  const withAbi = allFiles.filter((p) => {
    try {
      const raw = fs.readFileSync(p, 'utf8')
      const data = JSON.parse(raw)
      const abi = Array.isArray(data) ? data : data?.abi
      return Array.isArray(abi) && abi.length > 0
    } catch {
      return false
    }
  })

  if (withAbi.length === 0) {
    console.log('run-typechain: no artifact with ABI found under artifacts/, skipping.')
    return
  }

  const { runTypeChain } = require('typechain')
  const result = await runTypeChain({
    cwd: ROOT,
    allFiles: withAbi,
    filesToProcess: withAbi,
    outDir: OUT_DIR,
    target: TARGET,
    flags: {
      alwaysGenerateOverloads: false,
      discriminateTypes: false,
      tsNocheck: false,
      environment: 'hardhat',
      node16Modules: false,
    },
  })
  console.log(`run-typechain: successfully generated ${result.filesGenerated} typings in ${path.relative(ROOT, OUT_DIR)}`)
}

main().catch((err) => {
  console.error('run-typechain:', err)
  process.exit(1)
})

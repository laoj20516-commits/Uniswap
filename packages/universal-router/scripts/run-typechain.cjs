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

/** Drop identical ABI fragments (e.g. duplicate SliceOutOfBounds from BytesLib + CalldataDecoder). */
function dedupeAbiFragments(abi) {
  const seen = new Set()
  const out = []
  for (const fragment of abi) {
    const key = JSON.stringify({
      type: fragment.type,
      name: fragment.name,
      inputs: fragment.inputs,
      outputs: fragment.outputs,
      stateMutability: fragment.stateMutability,
      anonymous: fragment.anonymous,
    })
    if (seen.has(key)) continue
    seen.add(key)
    out.push(fragment)
  }
  return out
}

/** Rewrite artifact ABIs in place when Hardhat left duplicate custom errors (ethers Interface logs them). */
function dedupeArtifactAbis(paths) {
  let rewritten = 0
  for (const p of paths) {
    try {
      const raw = fs.readFileSync(p, 'utf8')
      const data = JSON.parse(raw)
      if (!Array.isArray(data?.abi) || data.abi.length === 0) continue
      const deduped = dedupeAbiFragments(data.abi)
      if (deduped.length === data.abi.length) continue
      data.abi = deduped
      fs.writeFileSync(p, `${JSON.stringify(data, null, 2)}\n`)
      rewritten += 1
    } catch {
      // skip unreadable/non-JSON
    }
  }
  if (rewritten > 0) {
    console.log(`run-typechain: deduped ABI in ${rewritten} artifact(s)`)
  }
}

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

  dedupeArtifactAbis(withAbi)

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

  // Gate Hardhat tests that load factories via absolute path (test/typechain.ts).
  const requiredFactories = [
    'factories/contracts/UniversalRouter.sol/UniversalRouter__factory.ts',
    'factories/lib/solmate/src/tokens/ERC20.sol/ERC20__factory.ts',
    'factories/lib/permit2/src/interfaces/IPermit2.sol/IPermit2__factory.ts',
    'factories/lib/v3-periphery/contracts/interfaces/INonfungiblePositionManager.sol/INonfungiblePositionManager__factory.ts',
    'factories/lib/v4-periphery/src/PositionManager.sol/PositionManager__factory.ts',
    'factories/lib/v4-periphery/lib/v4-core/src/interfaces/IPoolManager.sol/IPoolManager__factory.ts',
    'factories/lib/v4-periphery/lib/v4-core/src/PoolManager.sol/PoolManager__factory.ts',
    'factories/lib/v4-periphery/src/interfaces/external/IWETH9.sol/IWETH9__factory.ts',
  ]
  const missing = requiredFactories.filter((rel) => !fs.existsSync(path.join(OUT_DIR, rel)))
  if (missing.length > 0) {
    console.error('run-typechain: required factory files missing after generate:')
    for (const rel of missing) {
      console.error(`  - typechain/${rel}`)
    }
    process.exit(1)
  }
}

main().catch((err) => {
  console.error('run-typechain:', err)
  process.exit(1)
})

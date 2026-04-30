#!/usr/bin/env node
/**
 * 将 Hardhat `artifacts/` 转为旧 waffle `build/*.json` 形状，便于现有测试 `import ../build/*.json`。
 * 保留 `evm.bytecode.object`（无 0x 前缀）等与 Factory 用例一致的字段。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = join(__dirname, '..')
const artifactsRoot = join(root, 'artifacts', 'contracts')

/** contractName -> 输出文件名（与历史 build 一致）；路径相对于 artifacts/contracts/ */
const MAP = [
  ['test/ERC20.sol:ERC20', 'ERC20.json'],
  ['UniswapV2Factory.sol:UniswapV2Factory', 'UniswapV2Factory.json'],
  ['UniswapV2Pair.sol:UniswapV2Pair', 'UniswapV2Pair.json'],
  ['interfaces/IUniswapV2Pair.sol:IUniswapV2Pair', 'IUniswapV2Pair.json'],
]

function findArtifact(relPath) {
  const parts = relPath.split(':')
  const filePath = parts[0]
  const contractName = parts[1]
  const full = join(artifactsRoot, filePath, `${contractName}.json`)
  if (!existsSync(full)) {
    throw new Error(`[v2-core] 找不到 artifact: ${full}`)
  }
  return JSON.parse(readFileSync(full, 'utf8'))
}

function toWaffleLike(artifact) {
  const bytecode = artifact.bytecode || '0x'
  const deployedBytecode = artifact.deployedBytecode || '0x'
  const hexBody = bytecode.startsWith('0x') ? bytecode.slice(2) : bytecode
  return {
    abi: artifact.abi,
    bytecode,
    deployedBytecode,
    evm: {
      bytecode: {
        object: hexBody,
        sourceMap: artifact.sourceMap,
      },
      deployedBytecode: {
        object: deployedBytecode.startsWith('0x') ? deployedBytecode.slice(2) : deployedBytecode,
        sourceMap: artifact.deployedLinkReferences ? undefined : artifact.sourceMap,
      },
    },
  }
}

function main() {
  if (!existsSync(artifactsRoot)) {
    console.error('[v2-core] 请先执行: hardhat compile')
    process.exit(1)
  }
  const outDir = join(root, 'build')
  mkdirSync(outDir, { recursive: true })

  for (const [key, outName] of MAP) {
    const artifact = findArtifact(key)
    const payload = toWaffleLike(artifact)
    writeFileSync(join(outDir, outName), `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    console.log('[v2-core] wrote build/', outName)
  }
}

main()

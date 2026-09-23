#!/usr/bin/env node
/**
 * Sync mainnet bytecode snapshots for Anvil pinned-fork seeding (production parity).
 *
 * - multicall3: monorepo package artifact (immutable singleton; no chain fetch)
 * - permit2 / Universal Router: eth_getCode @ pinned block via archive RPC + cast
 *   (same stack as run-anvil-fork upstream + universal-router compare-mainnet-bytecode)
 *
 * Usage:
 *   yarn sync:anvil-mainnet-bytecode
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import {
  MAINNET_BYTECODE_CONTRACTS,
  readPinnedMainnetBlock,
  resolveRepoPath,
} from './anvilMainnetBytecodeManifest.mjs'
import {
  getCodeAtPinnedBlock,
  maskRpcUrl,
  resolveBytecodeSyncRpcCandidates,
  selectArchiveRpc,
} from './anvilBytecodeRpc.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const require = createRequire(import.meta.url)
require(path.join(repoRoot, 'scripts/load-env-defaults.cjs'))()
require('dotenv').config({ path: path.join(repoRoot, '.env.local'), override: true })

function readArtifactBytecode(artifactPath, bytecodeField = 'deployedBytecode') {
  const abs = resolveRepoPath(artifactPath)
  if (!fs.existsSync(abs)) {
    return null
  }
  const json = JSON.parse(fs.readFileSync(abs, 'utf8'))
  return json[bytecodeField] ?? json.deployedBytecode ?? null
}

function readExistingArtifact(artifactPath) {
  const abs = resolveRepoPath(artifactPath)
  if (!fs.existsSync(abs)) {
    return null
  }
  return JSON.parse(fs.readFileSync(abs, 'utf8'))
}

function writeDeployedArtifact(artifactPath, payload) {
  const abs = resolveRepoPath(artifactPath)
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log(`[sync-anvil-mainnet-bytecode] wrote ${artifactPath}`)
}

function writeFromPackage(contract, pinnedBlock) {
  const packagePath = contract.packageSourcePath
  if (!packagePath) {
    throw new Error(`${contract.id}: missing packageSourcePath`)
  }
  const deployedBytecode = readArtifactBytecode(packagePath, contract.bytecodeField)
  if (!deployedBytecode || deployedBytecode === '0x') {
    throw new Error(`Missing package bytecode for ${contract.id} (${packagePath})`)
  }
  writeDeployedArtifact(contract.artifactPath, {
    address: contract.address,
    deployedBytecode,
    pinnedBlock,
    source: 'package',
    packageSourcePath: packagePath,
    id: contract.id,
    note: contract.note,
  })
}

function writeFromChain(contract, pinnedBlock, rpcUrl, deployedBytecode, extra = {}) {
  writeDeployedArtifact(contract.artifactPath, {
    address: contract.address,
    deployedBytecode,
    pinnedBlock,
    source: 'mainnet-eth_getCode',
    rpcUrl: maskRpcUrl(rpcUrl),
    id: contract.id,
    note: contract.note,
    ...extra,
  })
}

async function main() {
  const pinnedBlock = readPinnedMainnetBlock()
  const candidates = resolveBytecodeSyncRpcCandidates(process.env)
  const archiveRpc = selectArchiveRpc(candidates)

  console.log(`[sync-anvil-mainnet-bytecode] pinned mainnet block ${pinnedBlock}`)
  if (archiveRpc) {
    console.log(`[sync-anvil-mainnet-bytecode] archive RPC ${maskRpcUrl(archiveRpc)}`)
  } else {
    console.log(
      '[sync-anvil-mainnet-bytecode] archive RPC unavailable — package-only + keep committed rpc snapshots',
    )
  }

  for (const contract of MAINNET_BYTECODE_CONTRACTS) {
    if (contract.source === 'package') {
      writeFromPackage(contract, pinnedBlock)
      continue
    }

    if (contract.source === 'rpc') {
      if (archiveRpc) {
        const deployedBytecode = getCodeAtPinnedBlock(archiveRpc, contract.address, pinnedBlock)
        writeFromChain(contract, pinnedBlock, archiveRpc, deployedBytecode, {
          ...(contract.packageSourcePath
            ? { packageSourcePath: contract.packageSourcePath }
            : {}),
        })
        continue
      }

      const packageBytecode = contract.packageSourcePath
        ? readArtifactBytecode(contract.packageSourcePath, contract.bytecodeField)
        : null
      if (packageBytecode && packageBytecode !== '0x') {
        writeDeployedArtifact(contract.artifactPath, {
          address: contract.address,
          deployedBytecode: packageBytecode,
          pinnedBlock,
          source: 'package-fallback',
          packageSourcePath: contract.packageSourcePath,
          id: contract.id,
          note: contract.note,
        })
        continue
      }

      const existing = readExistingArtifact(contract.artifactPath)
      if (existing?.deployedBytecode && existing.deployedBytecode !== '0x') {
        console.log(`[sync-anvil-mainnet-bytecode] kept ${contract.id} (committed snapshot, no archive RPC)`)
        continue
      }

      throw new Error(
        `${contract.id}: no archive RPC and no fallback artifact — set MAINNET_RPC_URL in .env.local or run when network is up`,
      )
    }

    throw new Error(`Unknown contract source: ${contract.source}`)
  }

  console.log('[sync-anvil-mainnet-bytecode] done')
}

main().catch((err) => {
  console.error(err.message ?? err)
  process.exit(1)
})

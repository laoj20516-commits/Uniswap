#!/usr/bin/env node
/** Fetch rpc-snapshot bytecode via cast (helper when sync needs a single contract refresh). */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { readPinnedMainnetBlock, resolveRepoPath } from './anvilMainnetBytecodeManifest.mjs'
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

const contracts = [
  {
    id: 'universal-router-v1-2-v2support',
    address: '0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD',
    artifactPath: 'apps/web/src/test-fixtures/anvil/bytecode/universal-router-v1-2-v2support.deployed.json',
    note: 'UniversalRouterV1_2_V2Support — deploy-addresses/mainnet.json',
  },
]

async function main() {
  const pinnedBlock = readPinnedMainnetBlock()
  const archiveRpc = selectArchiveRpc(resolveBytecodeSyncRpcCandidates(process.env))
  if (!archiveRpc) {
    throw new Error('No archive RPC available (set MAINNET_RPC_URL in .env.local)')
  }
  console.log(`[fetch-missing-anvil-bytecode] RPC ${maskRpcUrl(archiveRpc)} @ ${pinnedBlock}`)

  for (const contract of contracts) {
    const deployedBytecode = getCodeAtPinnedBlock(archiveRpc, contract.address, pinnedBlock)
    const abs = resolveRepoPath(contract.artifactPath)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(
      abs,
      `${JSON.stringify(
        {
          address: contract.address,
          deployedBytecode,
          pinnedBlock,
          source: 'mainnet-eth_getCode',
          rpcUrl: maskRpcUrl(archiveRpc),
          id: contract.id,
          note: contract.note,
        },
        null,
        2,
      )}\n`,
    )
    console.log(`wrote ${contract.artifactPath}`)
  }
}

main().catch((err) => {
  console.error(err.message ?? err)
  process.exit(1)
})

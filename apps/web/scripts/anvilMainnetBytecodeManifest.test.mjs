import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveBytecodeSyncRpcCandidates } from './anvilBytecodeRpc.mjs'
import {
  MAINNET_BYTECODE_CONTRACTS,
  REQUIRED_MAINNET_BYTECODE_IDS,
  resolveRepoPath,
} from './anvilMainnetBytecodeManifest.mjs'
import fs from 'node:fs'

test('bytecode sync RPC candidates follow anvil fork mainnet order', () => {
  const urls = resolveBytecodeSyncRpcCandidates({
    ANVIL_FORK_URL: 'https://explicit.example/rpc',
    MAINNET_RPC_URL: 'https://mainnet.infura.io/v3/key',
  })
  assert.deepEqual(urls, ['https://explicit.example/rpc'])
})

test('bytecode sync RPC prefers env archive when ANVIL_PREFER_ENV_RPC_FOR_FORK=true', () => {
  const infura = 'https://mainnet.infura.io/v3/archive'
  const urls = resolveBytecodeSyncRpcCandidates({
    ANVIL_PREFER_ENV_RPC_FOR_FORK: 'true',
    MAINNET_RPC_URL: infura,
    REACT_APP_ALCHEMY_ETHEREUM_RPC: 'https://eth-mainnet.g.alchemy.com/v2/key',
  })
  assert.equal(urls[0], infura)
})

test('mainnet bytecode manifest lists production singletons', () => {
  assert.equal(MAINNET_BYTECODE_CONTRACTS.length, 14)
  const ids = MAINNET_BYTECODE_CONTRACTS.map((c) => c.id)
  assert.ok(ids.includes('v4-pool-manager'))
  assert.ok(ids.includes('v4-quoter'))
  assert.ok(ids.includes('quoter-v2'))
  assert.equal(MAINNET_BYTECODE_CONTRACTS.find((c) => c.id === 'multicall3')?.source, 'package')
  assert.equal(MAINNET_BYTECODE_CONTRACTS.find((c) => c.id === 'permit2')?.source, 'rpc')
  assert.deepEqual(REQUIRED_MAINNET_BYTECODE_IDS.sort(), [
    'multicall3',
    'permit2',
    'universal-router-v1-2-v2support',
    'universal-router-v2',
  ].sort())
})

test('required bytecode artifacts exist after sync:anvil-mainnet-bytecode', () => {
  for (const contract of MAINNET_BYTECODE_CONTRACTS) {
    if (!contract.required) {
      continue
    }
    const abs = resolveRepoPath(contract.artifactPath)
    assert.ok(fs.existsSync(abs), `missing required artifact: ${contract.artifactPath}`)
    const json = JSON.parse(fs.readFileSync(abs, 'utf8'))
    assert.ok(json.deployedBytecode && json.deployedBytecode !== '0x', `${contract.id} has empty deployedBytecode`)
  }
})

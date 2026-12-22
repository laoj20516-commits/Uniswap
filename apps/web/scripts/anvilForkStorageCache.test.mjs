/**
 * Unit coverage for Foundry fork storage.json paths (mirrors run-anvil-fork.mjs /
 * packages/smart-order-router/scripts/run-integ-shards.mjs).
 * Foundry hardcodes fork RPC cache under `~/.foundry/cache/rpc` (FOUNDRY_DIR does not relocate it).
 * Run: node --test scripts/anvilForkStorageCache.test.mjs  (cwd: apps/web)
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, rmSync, writeFileSync, lstatSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'

function resolveFoundryRpcBlockDir(foundryHome, chain, blockNum) {
  return join(foundryHome, 'cache', 'rpc', chain, String(blockNum))
}

function resolveAnvilForkRpcCacheRoot(foundryHome) {
  return join(foundryHome, 'cache', 'rpc')
}

function resolveForkBlockStorageJsonPath(mode, blockNum, foundryHome) {
  const block = String(blockNum ?? '').trim()
  if ((mode !== 'mainnet' && mode !== 'base') || !/^\d+$/.test(block)) {
    return null
  }
  return join(resolveFoundryRpcBlockDir(foundryHome, mode, block), 'storage.json')
}

/**
 * @returns {'ready' | 'created' | 'forge-file-conflict'}
 */
function ensureAnvilRpcBlockDir(foundryHome, chain, blockNum) {
  const blockDir = resolveFoundryRpcBlockDir(foundryHome, chain, blockNum)
  const parent = join(foundryHome, 'cache', 'rpc', chain)
  mkdirSync(parent, { recursive: true })
  if (existsSync(blockDir)) {
    const st = lstatSync(blockDir)
    if (st.isFile()) {
      return 'forge-file-conflict'
    }
    return 'ready'
  }
  mkdirSync(blockDir, { recursive: true })
  return 'created'
}

function ensureAnvilForkCacheRoot(mode, blockNum, foundryHome) {
  const rpcRoot = resolveAnvilForkRpcCacheRoot(foundryHome)
  mkdirSync(rpcRoot, { recursive: true })
  const block = String(blockNum ?? '').trim()
  if ((mode !== 'mainnet' && mode !== 'base') || !/^\d+$/.test(block)) {
    return { rpcRoot, blockNum: undefined, layout: 'skipped' }
  }
  let layout = ensureAnvilRpcBlockDir(foundryHome, mode, block)
  let effectiveBlock = block
  if (layout === 'forge-file-conflict') {
    effectiveBlock = String(Math.max(0, Number.parseInt(block, 10) - 1))
    layout = ensureAnvilRpcBlockDir(foundryHome, mode, effectiveBlock)
  }
  return { rpcRoot, blockNum: effectiveBlock, layout }
}

test('resolveForkBlockStorageJsonPath returns null for invalid mode/block', () => {
  const foundryHome = join(tmpdir(), 'foundry-home')
  assert.equal(resolveForkBlockStorageJsonPath('polygon', '1', foundryHome), null)
  assert.equal(resolveForkBlockStorageJsonPath('mainnet', 'abc', foundryHome), null)
})

test('resolveForkBlockStorageJsonPath builds path under ~/.foundry-shaped home', () => {
  const foundryHome = join(tmpdir(), 'foundry-home-test')
  const path = resolveForkBlockStorageJsonPath('base', '48740873', foundryHome)
  assert.equal(path, join(foundryHome, 'cache', 'rpc', 'base', '48740873', 'storage.json'))
})

test('ensureAnvilForkCacheRoot creates block dir for anvil storage.json layout', () => {
  const base = join(tmpdir(), `anvil-foundry-${process.pid}-${Date.now()}`)
  const foundryHome = join(base, '.foundry')
  try {
    const { rpcRoot, layout } = ensureAnvilForkCacheRoot('mainnet', '24661102', foundryHome)
    assert.equal(rpcRoot, join(foundryHome, 'cache', 'rpc'))
    assert.equal(layout, 'created')
    const blockDir = join(rpcRoot, 'mainnet', '24661102')
    assert.ok(existsSync(blockDir))
    assert.ok(lstatSync(blockDir).isDirectory())
    writeFileSync(join(blockDir, 'storage.json'), '{"meta":{}}')
    assert.ok(
      existsSync(resolveForkBlockStorageJsonPath('mainnet', '24661102', foundryHome)),
    )
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('forge file-shaped cache at same block yields conflict then pin-1 dir', () => {
  const base = join(tmpdir(), `anvil-forge-conflict-${process.pid}-${Date.now()}`)
  const foundryHome = join(base, '.foundry')
  const forgeFile = join(foundryHome, 'cache', 'rpc', 'mainnet', '24661102')
  try {
    mkdirSync(join(foundryHome, 'cache', 'rpc', 'mainnet'), { recursive: true })
    writeFileSync(forgeFile, '{"meta":{},"accounts":{}}')
    const { blockNum, layout } = ensureAnvilForkCacheRoot('mainnet', '24661102', foundryHome)
    assert.equal(blockNum, '24661101')
    assert.ok(layout === 'created' || layout === 'ready')
    assert.ok(existsSync(join(foundryHome, 'cache', 'rpc', 'mainnet', '24661101')))
    assert.ok(lstatSync(forgeFile).isFile())
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { homedir } from 'node:os'
import { join } from 'node:path'

import {
  DEFAULT_ANVIL_RUST_LOG_COLD,
  DEFAULT_ANVIL_RUST_LOG_WARM,
  DEFAULT_PINNED_REFRESH_IF_BEHIND,
  parsePinnedRefreshIfBehind,
  resolveAnvilChildRustLog,
  resolveFoundryRpcStorageJsonPath,
  shouldAutoRefreshPinnedLocal,
} from './anvilForkCachePolicy.mjs'
import { shouldKeepExistingPinnedBlock } from './refreshPinnedBlocksLocal.mjs'

describe('resolveAnvilChildRustLog (integ-shards parity)', () => {
  it('should use error on cold cache and ignore monorepo RUST_LOG=info', () => {
    assert.equal(
      resolveAnvilChildRustLog({ warm: false, rustLog: 'info', anvilRustLog: null }),
      DEFAULT_ANVIL_RUST_LOG_COLD,
    )
    assert.equal(resolveAnvilChildRustLog({ warm: false, rustLog: 'info' }), 'error')
  })

  it('should honor ANVIL_RUST_LOG on cold cache', () => {
    assert.equal(
      resolveAnvilChildRustLog({ warm: false, rustLog: 'info', anvilRustLog: 'warn' }),
      'warn',
    )
  })

  it('should use warn/RUST_LOG on warm cache', () => {
    assert.equal(resolveAnvilChildRustLog({ warm: true }), DEFAULT_ANVIL_RUST_LOG_WARM)
    assert.equal(resolveAnvilChildRustLog({ warm: true, rustLog: 'info' }), 'info')
    assert.equal(
      resolveAnvilChildRustLog({ warm: true, rustLog: 'info', anvilRustLog: 'debug' }),
      'debug',
    )
  })
})

describe('parsePinnedRefreshIfBehind', () => {
  it('should default to production hysteresis 4096', () => {
    assert.equal(DEFAULT_PINNED_REFRESH_IF_BEHIND, 4096)
    assert.equal(parsePinnedRefreshIfBehind(undefined), 4096)
    assert.equal(parsePinnedRefreshIfBehind(''), 4096)
    assert.equal(parsePinnedRefreshIfBehind('nope'), 4096)
  })

  it('should parse explicit positive integers', () => {
    assert.equal(parsePinnedRefreshIfBehind('2048'), 2048)
    assert.equal(parsePinnedRefreshIfBehind('8192'), 8192)
  })
})

describe('pin hysteresis vs Foundry storage.json reuse', () => {
  it('should keep pin for tip-pin=2224 under default 4096 (production yarn-dev case)', () => {
    const tip = 25_628_577
    const pin = 25_626_353
    assert.equal(tip - pin, 2224)
    assert.equal(
      shouldKeepExistingPinnedBlock(tip, pin, {
        lag: 64,
        refreshIfBehind: DEFAULT_PINNED_REFRESH_IF_BEHIND,
      }),
      true,
    )
  })

  it('should refresh when tip-pin exceeds default hysteresis', () => {
    assert.equal(
      shouldKeepExistingPinnedBlock(10_000, 10_000 - 5000, {
        lag: 64,
        refreshIfBehind: DEFAULT_PINNED_REFRESH_IF_BEHIND,
      }),
      false,
    )
  })
})

describe('resolveFoundryRpcStorageJsonPath', () => {
  it('should match Foundry hardcoded ~/.foundry/cache/rpc layout', () => {
    const home = homedir()
    assert.equal(
      resolveFoundryRpcStorageJsonPath(home, 'mainnet', 25628513),
      join(home, '.foundry', 'cache', 'rpc', 'mainnet', '25628513', 'storage.json'),
    )
    assert.equal(
      resolveFoundryRpcStorageJsonPath(home, 'base', '49066143'),
      join(home, '.foundry', 'cache', 'rpc', 'base', '49066143', 'storage.json'),
    )
  })
})

describe('shouldAutoRefreshPinnedLocal (Playwright vs local)', () => {
  it('should ignore .env.defaults=true under Playwright unless process.env opts in', () => {
    assert.equal(
      shouldAutoRefreshPinnedLocal({
        playwrightE2e: true,
        processEnvValue: undefined,
        fileEnvValue: 'true',
      }),
      false,
    )
    assert.equal(
      shouldAutoRefreshPinnedLocal({
        playwrightE2e: true,
        processEnvValue: 'true',
        fileEnvValue: 'false',
      }),
      true,
    )
  })

  it('should default auto-refresh on for non-Playwright local when unset', () => {
    assert.equal(
      shouldAutoRefreshPinnedLocal({
        playwrightE2e: false,
        processEnvValue: undefined,
        fileEnvValue: undefined,
      }),
      true,
    )
  })
})

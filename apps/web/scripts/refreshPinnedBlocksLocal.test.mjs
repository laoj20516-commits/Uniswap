import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  computeNearRetainedPinCandidates,
  mergePinnedBlocksLocalDocument,
  shouldKeepExistingPinnedBlock,
  shouldKeepPinViaFoundryDiskCache,
} from './refreshPinnedBlocksLocal.mjs'

describe('computeNearRetainedPinCandidates', () => {
  it('should return tip-lag first among recent retained heights', () => {
    const tip = 25_000_000
    const candidates = computeNearRetainedPinCandidates(tip, { lag: 64 })
    assert.ok(candidates.includes(tip - 64))
    assert.ok(candidates.includes(tip - 32))
    assert.ok(candidates.every((n) => n > 0 && n < tip))
    // tip-lag preferred for finality; closer tips are fallbacks
    assert.equal(candidates[0], tip - 64)
  })

  it('should return empty when tip is invalid', () => {
    assert.deepEqual(computeNearRetainedPinCandidates(0, { lag: 64 }), [])
    assert.deepEqual(computeNearRetainedPinCandidates(-1, { lag: 64 }), [])
  })
})

describe('shouldKeepExistingPinnedBlock', () => {
  it('should keep pin when tip-pin is within refreshIfBehind', () => {
    assert.equal(shouldKeepExistingPinnedBlock(10_000, 9_500, { lag: 64, refreshIfBehind: 2048 }), true)
    assert.equal(shouldKeepExistingPinnedBlock(10_000, 9_000, { lag: 64, refreshIfBehind: 2048 }), true)
  })

  it('should refresh when tip-pin exceeds refreshIfBehind', () => {
    assert.equal(shouldKeepExistingPinnedBlock(10_000, 7_000, { lag: 64, refreshIfBehind: 2048 }), false)
  })

  it('should use production default hysteresis (4096) when refreshIfBehind omitted', () => {
    // tip−pin = 2224 < 4096 → keep (same class of yarn-dev auto-refresh miss)
    assert.equal(shouldKeepExistingPinnedBlock(25_628_577, 25_626_353, { lag: 64 }), true)
    assert.equal(shouldKeepExistingPinnedBlock(10_000, 10_000 - 5000, { lag: 64 }), false)
  })

  it('should not keep invalid or future pins', () => {
    assert.equal(shouldKeepExistingPinnedBlock(10_000, null, { refreshIfBehind: 2048 }), false)
    assert.equal(shouldKeepExistingPinnedBlock(10_000, 10_000, { refreshIfBehind: 2048 }), false)
    assert.equal(shouldKeepExistingPinnedBlock(10_000, 10_100, { refreshIfBehind: 2048 }), false)
  })
})

describe('shouldKeepPinViaFoundryDiskCache', () => {
  it('should keep when hysteresis matches and Foundry storage.json exists', () => {
    assert.equal(
      shouldKeepPinViaFoundryDiskCache({
        tip: 49_902_200,
        currentPin: 49_902_088,
        lag: 64,
        refreshIfBehind: 4096,
        storageJsonExists: true,
      }),
      true,
    )
  })

  it('should not keep when storage.json is missing even if hysteresis matches', () => {
    assert.equal(
      shouldKeepPinViaFoundryDiskCache({
        tip: 49_902_200,
        currentPin: 49_902_088,
        lag: 64,
        refreshIfBehind: 4096,
        storageJsonExists: false,
      }),
      false,
    )
  })

  it('should not keep when pin is too far behind tip', () => {
    assert.equal(
      shouldKeepPinViaFoundryDiskCache({
        tip: 49_910_000,
        currentPin: 49_902_088,
        lag: 64,
        refreshIfBehind: 4096,
        storageJsonExists: true,
      }),
      false,
    )
  })
})

describe('mergePinnedBlocksLocalDocument', () => {
  it('should overlay mainnet/base without dropping other chain keys', () => {
    const merged = mergePinnedBlocksLocalDocument(
      {
        mainnet: { forkBlockNumber: '1', note: 'old' },
        arbitrum: { forkBlockNumber: '99' },
      },
      {
        mainnet: { forkBlockNumber: '24670000', note: 'auto' },
        base: { forkBlockNumber: '45000000', note: 'auto-base' },
      },
    )
    assert.equal(merged.mainnet.forkBlockNumber, '24670000')
    assert.equal(merged.base.forkBlockNumber, '45000000')
    assert.equal(merged.arbitrum.forkBlockNumber, '99')
    assert.equal(merged.$schema, './pinned-blocks.schema.json')
  })
})

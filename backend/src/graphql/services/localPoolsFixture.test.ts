import { afterEach, describe, expect, it } from '@jest/globals'

import { ALL_NETWORKS_ARG } from '../../constants/enabledChains.js'

import { clearLocalPoolsFixtureCache, loadLocalPoolsFixture } from './localPoolsFixture.js'

describe('localPoolsFixture', () => {
  afterEach(() => {
    clearLocalPoolsFixtureCache()
  })

  it('loads committed JSON and filters by chainId', () => {
    const for1 = loadLocalPoolsFixture(1)
    expect(for1.length).toBeGreaterThan(0)
    expect(for1.every((p) => p.chainId === 1)).toBe(true)
    expect(for1[0]?.protocolVersion).toBe('V3')
  })

  it('returns all pools for ALL_NETWORKS', () => {
    const all = loadLocalPoolsFixture(ALL_NETWORKS_ARG)
    expect(all.length).toBeGreaterThan(0)
  })

  it('returns empty for unknown chain when fixture has no such chain', () => {
    expect(loadLocalPoolsFixture(999999)).toEqual([])
  })
})

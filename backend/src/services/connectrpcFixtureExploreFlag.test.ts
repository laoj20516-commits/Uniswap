import { afterEach, describe, expect, it } from '@jest/globals'
import {
  canUseGeneratedConnectRpcFixtures,
  canUseGeneratedExploreConnectRpcFixtures,
  readChainScopedFixture,
} from './connectrpcFixtureDataSource.js'

const ENV_KEYS = [
  'CONNECT_RPC_USE_GENERATED_FIXTURES',
  'CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE',
] as const

function saveEnv(): Record<string, string | undefined> {
  const saved: Record<string, string | undefined> = {}
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key]
  }
  return saved
}

function restoreEnv(saved: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = saved[key]
    }
  }
}

describe('connectrpcFixture explore-only flag', () => {
  let savedEnv: Record<string, string | undefined>

  beforeEach(() => {
    savedEnv = saveEnv()
  })

  afterEach(() => {
    restoreEnv(savedEnv)
  })

  it('should enable Explore fixtures when EXPLORE=1 and global=0', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = '0'
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE = '1'
    expect(canUseGeneratedConnectRpcFixtures()).toBe(false)
    expect(canUseGeneratedExploreConnectRpcFixtures()).toBe(true)
    expect(readChainScopedFixture('ExploreStats', 'ALL_NETWORKS')).toBeTruthy()
    expect(readChainScopedFixture('TokenRankings', 'ALL_NETWORKS')).toBeNull()
  })

  it('should enable all fixtures when global=1', () => {
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES = '1'
    delete process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE
    expect(canUseGeneratedConnectRpcFixtures()).toBe(true)
    expect(canUseGeneratedExploreConnectRpcFixtures()).toBe(true)
    expect(readChainScopedFixture('TokenRankings', '1')).toBeTruthy()
  })
})

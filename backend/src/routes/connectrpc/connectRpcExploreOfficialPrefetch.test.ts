import { afterEach, describe, expect, it } from '@jest/globals'
import { shouldConnectRpcExplorePrefetchOfficialGateway } from './connectRpcExploreOfficialPrefetch.js'

describe('shouldConnectRpcExplorePrefetchOfficialGateway', () => {
  const saved = {
    NODE_ENV: process.env.NODE_ENV,
    CONNECT_RPC_EXPLORE_FORCE_OFFICIAL: process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL,
    USE_LOCAL_ONLY: process.env.USE_LOCAL_ONLY,
  }

  afterEach(() => {
    process.env.NODE_ENV = saved.NODE_ENV
    if (saved.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL === undefined) {
      delete process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL
    } else {
      process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL = saved.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL
    }
    if (saved.USE_LOCAL_ONLY === undefined) {
      delete process.env.USE_LOCAL_ONLY
    } else {
      process.env.USE_LOCAL_ONLY = saved.USE_LOCAL_ONLY
    }
  })

  it('returns false in test environment', () => {
    process.env.NODE_ENV = 'test'
    delete process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL
    process.env.USE_LOCAL_ONLY = 'false'
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(false)
  })

  it('returns false when CONNECT_RPC_EXPLORE_FORCE_OFFICIAL is 0 or false', () => {
    process.env.NODE_ENV = 'development'
    process.env.USE_LOCAL_ONLY = 'false'
    process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL = '0'
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(false)
    process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL = 'false'
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(false)
  })

  it('returns true when explicitly 1 or true even with USE_LOCAL_ONLY', () => {
    process.env.NODE_ENV = 'development'
    process.env.USE_LOCAL_ONLY = 'true'
    process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL = '1'
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(true)
    process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL = 'true'
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(true)
  })

  it('returns false when USE_LOCAL_ONLY=true and env unset (local tier default)', () => {
    process.env.NODE_ENV = 'development'
    process.env.USE_LOCAL_ONLY = 'true'
    delete process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(false)
  })

  it('returns false when USE_LOCAL_ONLY unset/false and env unset (local closed loop default)', () => {
    process.env.NODE_ENV = 'development'
    delete process.env.USE_LOCAL_ONLY
    delete process.env.CONNECT_RPC_EXPLORE_FORCE_OFFICIAL
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(false)
    process.env.USE_LOCAL_ONLY = 'false'
    expect(shouldConnectRpcExplorePrefetchOfficialGateway()).toBe(false)
  })
})

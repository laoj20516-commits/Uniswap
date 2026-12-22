import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { loadRepoEnvDefaultsOnce } from '../../config/loadRepoEnvDefaults.js'
import {
  ensureNativeV4ClassicIntegrationTestEnv,
  getMainnetRpcUrlForNativeV4Tests,
  isAcceptableNativeV4IntegrationRpcUrl,
  probeMainnetRpcForNativeV4Integration,
  restoreNativeV4ClassicIntegrationTestEnv,
} from './nativeV4ClassicIntegrationGate.js'
import { getUnifiedRoutingQuoteProvider } from '../../services/unifiedRoutingQuoteMode.js'

loadRepoEnvDefaultsOnce()

jest.setTimeout(60_000)

describe('nativeV4ClassicIntegrationGate', () => {
  afterEach(() => {
    restoreNativeV4ClassicIntegrationTestEnv()
  })

  it('should prefer dedicated mainnet RPC and alpha-router stack for integration', () => {
    ensureNativeV4ClassicIntegrationTestEnv()
    const url = getMainnetRpcUrlForNativeV4Tests() ?? ''
    // Prefer dedicated; allowlisted public is OK when paid RPC is 403/401 in this environment.
    expect(isAcceptableNativeV4IntegrationRpcUrl(url)).toBe(true)
    expect(url.includes('publicnode.com')).toBe(false)
    expect(getUnifiedRoutingQuoteProvider()).toBe('alpha-router')
    expect(process.env.USE_LOCAL_ONLY).toBe('false')
    expect(process.env.LOCAL_DATA_TIER).toBe('C')
  })

  it('should reject publicnode and accept dedicated / allowlisted public RPCs', async () => {
    const {
      isDedicatedMainnetRpcUrl,
      isAllowlistedPublicMainnetRpcUrl,
      isAcceptableNativeV4IntegrationRpcUrl,
    } = await import('./nativeV4ClassicIntegrationGate.js')
    expect(isDedicatedMainnetRpcUrl('https://ethereum.publicnode.com')).toBe(false)
    expect(isAllowlistedPublicMainnetRpcUrl('https://ethereum.publicnode.com')).toBe(false)
    expect(isAcceptableNativeV4IntegrationRpcUrl('https://ethereum.publicnode.com')).toBe(false)
    expect(isDedicatedMainnetRpcUrl('https://eth-mainnet.g.alchemy.com/v2/key')).toBe(true)
    expect(isAllowlistedPublicMainnetRpcUrl('https://rpc.flashbots.net')).toBe(true)
    expect(isAcceptableNativeV4IntegrationRpcUrl('https://rpc.flashbots.net')).toBe(true)
  })

  it('should probe live mainnet RPC via ethers when a candidate responds', async () => {
    ensureNativeV4ClassicIntegrationTestEnv()
    const ready = await probeMainnetRpcForNativeV4Integration(8_000)
    expect(ready).toBe(true)
  })

  it('should keep pinned live RPC sticky across ensureNativeV4ClassicIntegrationTestEnv', async () => {
    const { pinLiveMainnetRpcForNativeV4Integration, getMainnetRpcUrlForNativeV4Tests } = await import(
      './nativeV4ClassicIntegrationGate.js'
    )
    const pinned = await pinLiveMainnetRpcForNativeV4Integration(8_000)
    expect(pinned).toBe(true)
    const afterPin = getMainnetRpcUrlForNativeV4Tests()
    expect(afterPin).toBeTruthy()
    ensureNativeV4ClassicIntegrationTestEnv()
    expect(getMainnetRpcUrlForNativeV4Tests()).toBe(afterPin)
  })
})

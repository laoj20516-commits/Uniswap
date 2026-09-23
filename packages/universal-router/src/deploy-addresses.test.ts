import { describe, expect, it } from '@jest/globals'
import { UniversalRouterVersion as SdkVersion, UNIVERSAL_ROUTER_ADDRESS } from '@uniswap/universal-router-sdk'
import { ADDRESSES_FROM_DEPLOY_JSON } from './deploy-addresses.generated.js'
import { getUniversalRouterAddress } from './deploy-addresses.js'

describe('getUniversalRouterAddress', () => {
  it('matches @uniswap/universal-router-sdk for mainnet and Arbitrum v1.2 / v2.0', () => {
    for (const chainId of [1, 42161] as const) {
      expect(getUniversalRouterAddress(chainId, '1.2')).toBe(UNIVERSAL_ROUTER_ADDRESS(SdkVersion.V1_2, chainId))
      expect(getUniversalRouterAddress(chainId, '2.0')).toBe(UNIVERSAL_ROUTER_ADDRESS(SdkVersion.V2_0, chainId))
    }
  })

  it('matches SDK for Avalanche and BSC v2.0 (chains missing from the old handwritten table)', () => {
    expect(getUniversalRouterAddress(43114, '2.0')).toBe(UNIVERSAL_ROUTER_ADDRESS(SdkVersion.V2_0, 43114))
    expect(getUniversalRouterAddress(56, '2.0')).toBe(UNIVERSAL_ROUTER_ADDRESS(SdkVersion.V2_0, 56))
  })

  it('matches SDK for mainnet 2.2.0', () => {
    expect(getUniversalRouterAddress(1, '2.2.0')).toBe(UNIVERSAL_ROUTER_ADDRESS(SdkVersion.V2_2_0, 1))
  })

  it('keeps deploy-addresses JSON snapshot for Arbitrum as generator health check', () => {
    expect(ADDRESSES_FROM_DEPLOY_JSON[42161]?.['2.0']).toBe('0xa51afafe0263b40edaef0df8781ea9aa03e381a3')
  })

  it('returns null for unknown chainId when SDK and JSON both miss', () => {
    expect(getUniversalRouterAddress(999999, '2.0')).toBeNull()
  })
})

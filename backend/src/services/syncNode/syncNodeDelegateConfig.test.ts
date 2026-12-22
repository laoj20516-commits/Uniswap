import { describe, expect, it } from '@jest/globals'
import { readSyncNodeDelegateProxyConfig } from './syncNodeDelegateConfig.js'

const COMPLETE = {
  SYNCNODE_API_URL: 'https://syncnode.example/',
  SYNCNODE_INTERNAL_API_KEY: 'internal-key-0123456789abcdef',
  SYNCNODE_DELEGATE_TOKEN: '0x801a52e09193e533770075fe4e1f15065ea39016',
  SYNCNODE_DELEGATE_REQUIRED_AMOUNT: '1000000',
}

describe('readSyncNodeDelegateProxyConfig', () => {
  it('should leave the flow disabled when nothing is configured', () => {
    expect(readSyncNodeDelegateProxyConfig({})).toBeNull()
  })

  it('should parse a complete configuration with Sepolia and default limits', () => {
    expect(readSyncNodeDelegateProxyConfig(COMPLETE)).toEqual({
      apiUrl: 'https://syncnode.example',
      internalApiKey: COMPLETE.SYNCNODE_INTERNAL_API_KEY,
      chainId: 11155111,
      token: '0x801a52e09193e533770075fe4e1F15065EA39016',
      requiredAmount: 1_000_000n,
      bootstrapTimeoutMs: 180_000,
      limits: { windowMs: 3_600_000, perIp: 10, perOwner: 3, global: 100 },
    })
  })

  it('should not half-enable the flow when a value is missing or malformed', () => {
    const broken = [
      { ...COMPLETE, SYNCNODE_INTERNAL_API_KEY: undefined },
      { ...COMPLETE, SYNCNODE_INTERNAL_API_KEY: 'short' },
      { ...COMPLETE, SYNCNODE_API_URL: 'ftp://syncnode.example' },
      { ...COMPLETE, SYNCNODE_DELEGATE_TOKEN: '0x1234' },
      { ...COMPLETE, SYNCNODE_DELEGATE_REQUIRED_AMOUNT: '0' },
      { ...COMPLETE, SYNCNODE_DELEGATE_REQUIRED_AMOUNT: '1.5' },
      { ...COMPLETE, SYNCNODE_CHAIN_ID: 'sepolia' },
      { ...COMPLETE, SYNCNODE_RELAY_LIMIT_GLOBAL: '-1' },
    ]
    for (const env of broken) {
      expect(readSyncNodeDelegateProxyConfig(env)).toBeNull()
    }
  })
})

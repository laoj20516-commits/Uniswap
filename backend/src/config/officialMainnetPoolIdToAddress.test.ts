import { describe, expect, it } from '@jest/globals'
import { MAINNET_CHAIN_ID } from '../constants/chainAddresses.js'
import {
  OFFICIAL_MAINNET_PRODUCTION_ROUTING_POOLS,
  OFFICIAL_MAINNET_WBTC_WETH_POOLS,
  OFFICIAL_MAINNET_WETH_USDC_POOLS,
  addressToBytes32PoolId,
  getOfficialMainnetPoolIdToAddressMap,
  getOfficialPoolIdToAddressForChain,
} from './officialMainnetPoolIdToAddress.js'

describe('officialMainnetPoolIdToAddress', () => {
  it('should map bytes32(left-padded address) to WBTC/WETH official pool contracts', () => {
    const map = getOfficialMainnetPoolIdToAddressMap()
    for (const pool of OFFICIAL_MAINNET_WBTC_WETH_POOLS) {
      const bytes32 = addressToBytes32PoolId(pool.address)
      expect(bytes32).not.toBeNull()
      expect(map[bytes32!]).toBe(pool.address.toLowerCase())
      expect(map[pool.address.toLowerCase()]).toBe(pool.address.toLowerCase())
    }
  })

  it('should include WETH/USDC routing pools used with WBTC on mainnet', () => {
    const map = getOfficialMainnetPoolIdToAddressMap()
    for (const pool of OFFICIAL_MAINNET_WETH_USDC_POOLS) {
      const bytes32 = addressToBytes32PoolId(pool.address)
      expect(bytes32).not.toBeNull()
      expect(map[bytes32!]).toBe(pool.address.toLowerCase())
    }
  })

  it('should include all production hub pools (USDT/DAI multihop)', () => {
    const map = getOfficialMainnetPoolIdToAddressMap()
    expect(OFFICIAL_MAINNET_PRODUCTION_ROUTING_POOLS.length).toBe(21)
    for (const pool of OFFICIAL_MAINNET_PRODUCTION_ROUTING_POOLS) {
      const bytes32 = addressToBytes32PoolId(pool.address)
      expect(bytes32).not.toBeNull()
      expect(map[bytes32!]).toBe(pool.address.toLowerCase())
    }
  })

  it('should only apply official overlay on mainnet chain id', () => {
    expect(getOfficialPoolIdToAddressForChain(MAINNET_CHAIN_ID)).not.toEqual({})
    expect(getOfficialPoolIdToAddressForChain(8453)).toEqual({})
  })

  it('should cover the Uniswap V2 WBTC/WETH pair used in legacy liquidity routes', () => {
    const v2 = OFFICIAL_MAINNET_WBTC_WETH_POOLS.find((p) => p.protocolVersion === 'V2')
    expect(v2?.address.toLowerCase()).toBe('0xbb2b8038a1640196fbe3e38816f3e67cba72d940')
  })
})

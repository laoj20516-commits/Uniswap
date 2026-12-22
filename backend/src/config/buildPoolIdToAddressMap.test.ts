import { describe, expect, it } from '@jest/globals'
import { Chain } from '../types/chain.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import {
  buildPoolIdToAddressMapAllChains,
  buildPoolIdToAddressMapForChain,
  normalizePoolId64ForMap,
} from './buildPoolIdToAddressMap.js'
import {
  addressToBytes32PoolId,
  getOfficialMainnetPoolIdToAddressMap,
} from './officialMainnetPoolIdToAddress.js'

describe('buildPoolIdToAddressMap', () => {
  it('should normalize 62-char pool ids to 66-char keys', () => {
    const shortId = '0x' + 'a'.repeat(62)
    expect(normalizePoolId64ForMap(shortId)).toBe(`0x00${shortId.slice(2)}`)
  })

  it('should derive id64 and bytes32 aliases from V3 pool rows', () => {
    const addr = '0xcbcdf9626bc03e24f779434178a73a0b4bad62ed'
    const id64 = '0x' + 'b'.repeat(64)
    const pools = [
      {
        protocolVersion: 'V3',
        chainId: 1,
        chain: Chain.Ethereum,
        id: id64,
        address: addr,
      },
    ] as LocalPoolDataSource[]

    const map = buildPoolIdToAddressMapForChain(pools, 1)
    expect(map[id64]).toBe(addr.toLowerCase())
    expect(map[addr.toLowerCase()]).toBe(addr.toLowerCase())
    const bytes32 = addressToBytes32PoolId(addr)
    expect(bytes32).not.toBeNull()
    expect(map[bytes32!]).toBe(addr.toLowerCase())
  })

  it('should preserve manual base entries and let pool derivation override', () => {
    const addr = '0xcbcdf9626bc03e24f779434178a73a0b4bad62ed'
    const id64 = '0x' + 'c'.repeat(64)
    const pools = [
      {
        protocolVersion: 'V3',
        chainId: 1,
        chain: Chain.Ethereum,
        id: id64,
        address: addr,
      },
    ] as LocalPoolDataSource[]

    const map = buildPoolIdToAddressMapForChain(pools, 1, {
      baseMap: {
        [id64]: '0x0000000000000000000000000000000000000001',
        '0xmanual': '0x0000000000000000000000000000000000000002',
      },
    })
    expect(map[id64]).toBe(addr.toLowerCase())
    expect(map['0xmanual']).toBe('0x0000000000000000000000000000000000000002')
  })

  it('should merge official mainnet hub pools on chain 1', () => {
    const official = getOfficialMainnetPoolIdToAddressMap()
    const map = buildPoolIdToAddressMapForChain([], 1)
    for (const [poolId, address] of Object.entries(official)) {
      expect(map[poolId]).toBe(address)
    }
  })

  it('should build per-chain maps for consolidate output', () => {
    const pools = [
      {
        protocolVersion: 'V2',
        chainId: 8453,
        chain: Chain.Base,
        id: '0x' + 'd'.repeat(40),
        address: '0x' + 'e'.repeat(40),
      },
    ] as LocalPoolDataSource[]
    const all = buildPoolIdToAddressMapAllChains(pools)
    expect(all['8453']).toBeDefined()
    expect(all['1']).toBeDefined()
    expect(Object.keys(all['1']!).length).toBeGreaterThan(0)
  })
})

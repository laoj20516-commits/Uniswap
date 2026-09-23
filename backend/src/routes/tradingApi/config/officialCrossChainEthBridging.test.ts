/**
 * Official 11-chain cross-network ETH matrix + Polygon canonical WETH.
 */

import { describe, expect, it } from '@jest/globals'
import {
  getOfficialCrossChainEthCoverageRows,
  OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS,
  POLYGON_CANONICAL_WETH_ADDRESS,
  resolveCrossChainBridgingLookupAddress,
  resolveCrossChainBridgingResponse,
} from './officialCrossChainEthBridging.js'
import {
  getMainnetNativeBridgingDisplayChainOrder,
  OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS,
} from './swappableTokensConfig.js'

describe('officialCrossChainEthBridging coverage matrix', () => {
  it('should cover all 11 official display chains in backend', () => {
    const rows = getOfficialCrossChainEthCoverageRows()
    expect(rows).toHaveLength(11)
    expect(rows.every((r) => r.backendDisplay)).toBe(true)
    expect(getMainnetNativeBridgingDisplayChainOrder()).toHaveLength(11)
  })

  it('should document bridgeInfo vs display-only chains', () => {
    const rows = getOfficialCrossChainEthCoverageRows()
    const withBridge = rows.filter((r) => r.hasTokenListBridgeInfo).map((r) => r.chainId)
    const displayOnly = rows.filter((r) => !r.hasTokenListBridgeInfo).map((r) => r.chainId)

    expect(withBridge.sort((a, b) => a - b)).toEqual(
      [10, 130, 137, 8453, 1868, 42161].sort((a, b) => a - b),
    )
    expect(displayOnly.sort((a, b) => a - b)).toEqual(
      [324, 480, 59144, 7777777, 81457].sort((a, b) => a - b),
    )
    expect(OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS).toContain(137)
    expect(OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS).toHaveLength(11)
  })

  it('should use canonical Polygon WETH for response and lookup (not PoS-bridge 0xae74… or WPOL)', () => {
    const legacyBridgeInfo = '0xae740d42e4ff0c5086b2b5b5d149eb2f9e1a754f'
    const response = resolveCrossChainBridgingResponse(137)
    const lookup = resolveCrossChainBridgingLookupAddress(137, legacyBridgeInfo)

    expect(response.address).toBe(POLYGON_CANONICAL_WETH_ADDRESS)
    expect(response.symbol).toBe('WETH')
    expect(lookup).toBe(POLYGON_CANONICAL_WETH_ADDRESS)
    expect(lookup).not.toBe(legacyBridgeInfo)
    expect(lookup).not.toBe('0x0d500b1d8e8ef31e21c99d1db9a6444d3adf1270')
  })

  it('should use native 0x0 for ETH-gas L2 rows', () => {
    for (const chainId of [42161, 10, 8453, 324, 59144]) {
      const row = resolveCrossChainBridgingResponse(chainId)
      expect(row.symbol).toBe('ETH')
      expect(row.address).toBe('0x0000000000000000000000000000000000000000')
      expect(row.useNativeRow).toBe(true)
    }
  })
})

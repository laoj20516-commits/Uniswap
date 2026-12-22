/**
 * Locks mainnet native swappable_tokens to official Trading API semantics (not fork CHAINIFY extensions).
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'
import { SUPPORTED_MAINNET_CHAIN_IDS_ORDER } from '@laotl5342/sdk-core'
import {
  getOfficialMainnetNativeBridgeChainOrder,
  resolveOfficialSwappableTokenAddress,
} from './officialMainnetNativeSwappable.js'
import {
  getChainOrderForBridgedToken,
  getExpectedMainnetNativeSwappableChainOrder,
  getMainnetNativeBridgingDisplayChainOrder,
  getNativeTokenInfoForSwappableTokens,
  OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS,
} from './swappableTokensConfig.js'
import { Chain } from '../../../types/chain.js'
import {
  MAINNET_WETH_BRIDGE_VARIANTS,
  NATIVE_TRADING_API_ADDRESS,
  OFFICIAL_MAINNET_NATIVE_BRIDGE_CHAIN_ORDER,
  OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS,
} from '../services/swappableTokensNativeMainnet.fixtures.js'

const mockGetBridgedChainIdsForToken = jest.fn<
  (tokenAddress: string, sourceChainId: number) => Promise<number[]>
>()

jest.mock('../../../utils/bridgeInfo.js', () => ({
  getBridgedChainIdsForToken: (tokenAddress: string, sourceChainId: number) =>
    mockGetBridgedChainIdsForToken(tokenAddress, sourceChainId),
  getBridgedVariantsFromBridgeInfo: jest.fn(),
  getBridgeInfo: jest.fn(),
}))

describe('official mainnet native swappable_tokens', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetBridgedChainIdsForToken.mockResolvedValue([
      ...OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS,
    ])
  })

  it('should order bridged chains by SUPPORTED_MAINNET intersect WETH bridgeInfo only', async () => {
    const order = await getOfficialMainnetNativeBridgeChainOrder()
    expect(order).toEqual([...OFFICIAL_MAINNET_NATIVE_BRIDGE_CHAIN_ORDER])
    expect(order.length).toBe(OFFICIAL_MAINNET_NATIVE_BRIDGE_CHAIN_ORDER.length)
    for (const id of order) {
      expect(SUPPORTED_MAINNET_CHAIN_IDS_ORDER.includes(id)).toBe(true)
      expect(OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS).toContain(id)
    }
    expect(order).not.toContain(81457)
    expect(order).not.toContain(7777777)
    expect(order).not.toContain(324)
  })

  it('should resolve response addresses like official API (native 0x0, BNB peg WETH)', () => {
    expect(resolveOfficialSwappableTokenAddress(10, '0x4200000000000000000000000000000000000006')).toBe(
      NATIVE_TRADING_API_ADDRESS,
    )
    expect(
      resolveOfficialSwappableTokenAddress(56, '0x2170ed0880ac9a755fd29b2688956bd959f933f8'),
    ).toBe('0x2170ed0880ac9a755fd29b2688956bd959f933f8')
  })

  it('should use official order in getChainOrderForBridgedToken for mainnet native ETH', async () => {
    const order = await getChainOrderForBridgedToken(NATIVE_TRADING_API_ADDRESS, 1)
    expect(order).toEqual(MAINNET_WETH_BRIDGE_VARIANTS.map((v) => v.chainId))
  })

  it('should define swappable_tokens chain order as mainnet + display list', () => {
    const expected = getExpectedMainnetNativeSwappableChainOrder()
    expect(expected[0]).toBe(1)
    expect(expected.slice(1)).toEqual(getMainnetNativeBridgingDisplayChainOrder())
    expect(expected.length).toBe(1 + OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS.length)
  })

  it('should use official cross-chain display order (not bridgeInfo-only subset)', () => {
    const display = getMainnetNativeBridgingDisplayChainOrder()
    expect(display.length).toBeGreaterThanOrEqual(9)
    expect(display[0]).toBe(42161)
    expect(display).not.toContain(42220)
    expect(display).not.toContain(43114)
    expect(display).not.toContain(56)
    expect(display).not.toContain(143)
    expect(display).toContain(137)
    expect(display).toContain(324)
    expect(display).toContain(81457)
    expect(display).toContain(42161)
    for (const id of display) {
      expect(OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS).toContain(id)
    }
  })

  it('should not label Polygon native as ETH in getNativeTokenInfoForSwappableTokens', () => {
    const info = getNativeTokenInfoForSwappableTokens(137, Chain.Polygon)
    expect(info.symbol).toBe('POL')
  })
})

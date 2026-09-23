/**
 * Official Trading API: GET /v1/swappable_tokens?tokenIn=0x0000&tokenInChainId=1
 * Membership = mainnet WETH bridgeInfo chainIds; order = SUPPORTED_MAINNET_CHAIN_IDS_ORDER.
 * @see backend/src/routes/tradingApi/config/officialMainnetNativeSwappable.ts
 */
import { SUPPORTED_MAINNET_CHAIN_IDS_ORDER } from '@laotl5342/sdk-core'
import { getMainnetNativeBridgingDisplayChainOrder } from '../config/swappableTokensConfig.js'
import {
  OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS,
  POLYGON_CANONICAL_WETH_ADDRESS,
} from '../config/officialCrossChainEthBridging.js'

export { OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS } from '../config/officialCrossChainEthBridging.js'

export const NATIVE_TRADING_API_ADDRESS = '0x0000000000000000000000000000000000000000'

const BNB_PEG_WETH = '0x2170ed0880ac9a755fd29b2688956bd959f933f8'
const POLYGON_WETH = POLYGON_CANONICAL_WETH_ADDRESS
const OPTIMISM_WETH = '0x4200000000000000000000000000000000000006'
const ARBITRUM_WETH = '0x82af49447d8a07e3bd95bd0d56f35241523fbab1'
const BASE_WETH = '0x4200000000000000000000000000000000000006'
const MAINNET_WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

/** Official response order (SUPPORTED_MAINNET ∩ bridgeInfo). */
export const OFFICIAL_MAINNET_NATIVE_BRIDGE_CHAIN_ORDER: readonly number[] =
  SUPPORTED_MAINNET_CHAIN_IDS_ORDER.filter(
    (id) => id !== 1 && OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS.includes(id),
  )

function bridgeInfoAddressForChain(chainId: number): string {
  switch (chainId) {
    case 56:
      return BNB_PEG_WETH
    case 137:
      return POLYGON_WETH
    case 10:
      return OPTIMISM_WETH
    case 42161:
      return ARBITRUM_WETH
    case 8453:
      return BASE_WETH
    default:
      return MAINNET_WETH
  }
}

/** bridgeInfo destination token addresses (WETH per chain), not Trading API response addresses. */
export const MAINNET_WETH_BRIDGEINFO_VARIANTS: ReadonlyArray<{ chainId: number; address: string }> =
  OFFICIAL_MAINNET_NATIVE_BRIDGE_CHAIN_ORDER.map((chainId) => ({
    chainId,
    address: bridgeInfoAddressForChain(chainId),
  }))

/** Expected response addresses after resolveOfficialSwappableTokenAddress (native 0x0 except BNB peg). */
export const MAINNET_WETH_BRIDGE_VARIANTS: ReadonlyArray<{ chainId: number; address: string }> =
  OFFICIAL_MAINNET_NATIVE_BRIDGE_CHAIN_ORDER.map((chainId) => ({
    chainId,
    address: chainId === 56 ? BNB_PEG_WETH : NATIVE_TRADING_API_ADDRESS,
  }))

/** UI cross-network row (official app.uniswap.org order). */
export const MAINNET_NATIVE_BRIDGING_DISPLAY_CHAIN_IDS: readonly number[] =
  getMainnetNativeBridgingDisplayChainOrder()

export const MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS: ReadonlyArray<{
  chainId: number
  address: string
}> = MAINNET_NATIVE_BRIDGING_DISPLAY_CHAIN_IDS.map((chainId) => ({
  chainId,
  address: chainId === 137 ? POLYGON_WETH : NATIVE_TRADING_API_ADDRESS,
}))

export const EXPECTED_MAINNET_NATIVE_SWAPPABLE_COUNT =
  1 + MAINNET_NATIVE_BRIDGING_DISPLAY_VARIANTS.length

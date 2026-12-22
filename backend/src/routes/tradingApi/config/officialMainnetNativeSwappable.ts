/**
 * Mainnet WETH bridgeInfo subset (chainified tokenlist).
 *
 * Used for bridgeInfo membership / getChainOrderForBridgedToken on mainnet native ETH.
 * Full GET /v1/swappable_tokens response order for app.uniswap.org uses
 * getMainnetNativeBridgingDisplayChainOrder() + getExpectedMainnetNativeSwappableChainOrder().
 *
 * Membership: chainIds on mainnet WETH bridgeInfo (not CHAINIFY-only extensions).
 * Order: SUPPORTED_MAINNET_CHAIN_IDS_ORDER ∩ bridgeInfo.
 * Addresses: native 0x0000 on each target chain except BNB (Binance-Peg WETH).
 */
import { SUPPORTED_MAINNET_CHAIN_IDS_ORDER } from '@laotl5342/sdk-core'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'
import {
  BNB_BRIDGED_WETH_ADDRESS,
  BNB_CHAIN_ID,
  ETHEREUM_MAINNET_CHAIN_ID,
} from './swappableTokensConfig.js'
import { getBridgedChainIdsForToken } from '../../../utils/bridgeInfo.js'

/**
 * Chain order for mainnet native ETH bridging — official Trading API / interface order,
 * filtered to chains that exist on L1 WETH bridgeInfo.
 */
export async function getOfficialMainnetNativeBridgeChainOrder(): Promise<number[]> {
  const bridgedIds = new Set(
    await getBridgedChainIdsForToken(NATIVE_ADDRESS_FOR_TRADING_API, ETHEREUM_MAINNET_CHAIN_ID),
  )
  return SUPPORTED_MAINNET_CHAIN_IDS_ORDER.filter(
    (chainId) => chainId !== ETHEREUM_MAINNET_CHAIN_ID && bridgedIds.has(chainId),
  )
}

/** Response address for a bridged row (matches interface.gateway.uniswap.org). */
export function resolveOfficialSwappableTokenAddress(
  chainId: number,
  bridgeInfoAddress: string,
): string {
  if (chainId === BNB_CHAIN_ID) {
    return BNB_BRIDGED_WETH_ADDRESS.toLowerCase()
  }
  void bridgeInfoAddress
  return NATIVE_ADDRESS_FOR_TRADING_API
}

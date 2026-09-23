/**
 * Official cross-network ETH row (app.uniswap.org token selector).
 * Single source for display order, API response addresses, and project/logo lookup.
 *
 * bridgeInfo: from token-list-bridge-utils chainify (mainnet WETH → L2); optional for ETH-gas L2s.
 */
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'
import { getWrappedNativeAddressByChainIdSync } from '../../../constants/chainAddresses.js'
import {
  isChainWithEthAsNative,
  getMainnetNativeBridgingDisplayChainOrder,
  OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS,
  POLYGON_CHAIN_ID,
} from './swappableTokensConfig.js'

/** L1 WETH bridgeInfo targets in chainified tokenlist (token-list-bridge-utils CHAINIFY). */
export const OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS: readonly number[] = [
  10, 56, 130, 137, 1868, 8453, 42161, 42220, 43114,
] as const

/** Canonical Polygon PoS WETH (not WPOL 0x0d50…, not PoS-bridge 0xae74…). */
export const POLYGON_CANONICAL_WETH_ADDRESS =
  '0x7ceb23fd6bc0add59e62ac25578270cff1b9f619'

/**
 * Per-chain WETH (or native ETH sentinel) for logo / getTokenProject lookup on the display row.
 * ETH-gas L2s use wrapped WETH; Polygon uses canonical WETH ERC-20.
 */
export const OFFICIAL_CROSS_CHAIN_LOOKUP_ADDRESS_BY_CHAIN_ID: Readonly<
  Record<number, string>
> = {
  42161: '0x82af49447d8a07e3bd95bd0d56f35241523fbab1',
  10: '0x4200000000000000000000000000000000000006',
  8453: '0x4200000000000000000000000000000000000006',
  137: POLYGON_CANONICAL_WETH_ADDRESS,
  324: '0x5aea5775959fbc2557cc8789bc1bf90a239d9a91',
  59144: '0xe5d7c2a44ffddf6b295a15c148655daa0b8b5dd8',
  7777777: '0x4200000000000000000000000000000000000006',
  81457: '0x4300000000000000000000000000000000000004',
  480: '0x4200000000000000000000000000000000000006',
  130: '0x4200000000000000000000000000000000000006',
  1868: '0x4200000000000000000000000000000000000006',
} as const

const bridgeInfoChainIdSet = new Set<number>(OFFICIAL_MAINNET_WETH_BRIDGEINFO_CHAIN_IDS)

export type OfficialCrossChainEthCoverageRow = {
  chainId: number
  name: string
  /** Mainnet WETH has bridgeInfo entry in chainified tokenlist (token-list-bridge-utils). */
  hasTokenListBridgeInfo: boolean
  /** Included in OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS + backend swappable display. */
  backendDisplay: boolean
  /** Swappable API response address. */
  responseAddress: string
  /** getTokenProject / logo lookup address. */
  lookupAddress: string
  symbol: 'ETH' | 'WETH'
}

const CHAIN_LABELS: Record<number, string> = {
  42161: 'Arbitrum',
  10: 'Optimism',
  8453: 'Base',
  137: 'Polygon (WETH)',
  324: 'zkSync Era',
  59144: 'Linea',
  7777777: 'Zora',
  81457: 'Blast',
  480: 'World Chain',
  130: 'Unichain',
  1868: 'Soneium',
}

export function hasMainnetWethBridgeInfo(chainId: number): boolean {
  return bridgeInfoChainIdSet.has(chainId)
}

/**
 * Address for getTokenProject / logo — never WPOL on Polygon; prefer canonical table over bridgeInfo.
 */
export function resolveCrossChainBridgingLookupAddress(
  chainId: number,
  bridgeInfoAddress?: string | null,
): string {
  const canonical = OFFICIAL_CROSS_CHAIN_LOOKUP_ADDRESS_BY_CHAIN_ID[chainId]
  if (canonical) {
    return canonical.toLowerCase()
  }
  if (bridgeInfoAddress) {
    return bridgeInfoAddress.toLowerCase()
  }
  return getWrappedNativeAddressByChainIdSync(chainId).toLowerCase()
}

export type CrossChainBridgingResponse = {
  address: string
  symbol: 'ETH' | 'WETH'
  name: string
  useNativeRow: boolean
}

/** Trading API swappable_tokens row address + symbol for the cross-network section. */
export function resolveCrossChainBridgingResponse(
  chainId: number,
): CrossChainBridgingResponse {
  if (chainId === POLYGON_CHAIN_ID) {
    return {
      address: POLYGON_CANONICAL_WETH_ADDRESS.toLowerCase(),
      symbol: 'WETH',
      name: 'Wrapped Ether',
      useNativeRow: false,
    }
  }
  // Official 11-chain UI row (app.uniswap.org): native ETH sentinel on ETH-gas L2s
  if (OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS.includes(chainId)) {
    return {
      address: NATIVE_ADDRESS_FOR_TRADING_API,
      symbol: 'ETH',
      name: 'Ether',
      useNativeRow: true,
    }
  }
  if (isChainWithEthAsNative(chainId)) {
    return {
      address: NATIVE_ADDRESS_FOR_TRADING_API,
      symbol: 'ETH',
      name: 'Ether',
      useNativeRow: true,
    }
  }
  const lookup = resolveCrossChainBridgingLookupAddress(chainId, null)
  return {
    address: lookup,
    symbol: 'WETH',
    name: 'Wrapped Ether',
    useNativeRow: false,
  }
}

/** Coverage matrix for docs / compare scripts (official 11 chains). */
export function getOfficialCrossChainEthCoverageRows(): OfficialCrossChainEthCoverageRow[] {
  const displaySet = new Set(getMainnetNativeBridgingDisplayChainOrder())
  return OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS.map((chainId) => {
    const response = resolveCrossChainBridgingResponse(chainId)
    return {
      chainId,
      name: CHAIN_LABELS[chainId] ?? `chain ${chainId}`,
      hasTokenListBridgeInfo: hasMainnetWethBridgeInfo(chainId),
      backendDisplay: displaySet.has(chainId),
      responseAddress: response.address,
      lookupAddress: resolveCrossChainBridgingLookupAddress(chainId, null),
      symbol: response.symbol,
    }
  })
}

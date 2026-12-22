/**
 * Bridge Info Utility
 *
 * Queries bridgeInfo (L1↔L2 address mappings) from tokenlist only.
 * Used by bridgeService, quoteService, and swappableTokensService when resolving token addresses for cross-chain bridge APIs.
 *
 * 所有现有功能均从源文件导入：
 * - bridgeInfoCore.ts：类型与纯逻辑（getBridgeInfoFromToken、getBridgedVariantsFromBridgeInfoMap 等）
 * - chainAddresses.js：链与地址解析
 *
 * Data source: 必须只从 server/src/web/tokenlist.json（同 chainifiedTokenList 的 chainified list）。
 * 无 getLocalTokens / defaultTokenListService 回退。
 * bridgeInfo 约定与 packages/token-list-bridge-utils verify.ts 一致。
 */

import {
  getChainFromChainId,
  getNativeAddress,
  getWrappedNativeAddressByChainIdSync,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../constants/chainAddresses.js'
import {
  type BridgeInfoMap,
  getBridgeInfoFromToken,
  getBridgedVariantsFromBridgeInfoMap,
  getBridgedChainIdsFromBridgeInfoMap,
  getBridgedAddressFromMap,
} from './bridgeInfoCore.js'
import { getLogger } from './logger.js'

export type { BridgeInfoMap } from './bridgeInfoCore.js'

/**
 * Resolve address for bridgeInfo lookup. L1 ETH (0x0000 + chainId 1) and other native have no ERC20 in list;
 * token-list-bridge-utils uses WETH with bridgeInfo. So native → use chain's WETH for lookup.
 */
export function resolveAddressForBridgeInfoLookup(tokenAddress: string, chainId: number): string {
  const lower = (tokenAddress ?? '').toLowerCase()
  if (!lower || !/^0x[a-f0-9]{40}$/i.test(lower)) {return tokenAddress}

  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return getWrappedNativeAddressByChainIdSync(chainId)
  }
  const chain = getChainFromChainId(chainId)
  if (chain && getNativeAddress(chain).toLowerCase() === lower) {
    return getWrappedNativeAddressByChainIdSync(chainId)
  }
  return tokenAddress
}

/**
 * Get bridgeInfo for a token by chainId and address.
 * 必须只从 tokenlist.json（chainified list）获取；无 getLocalTokens / defaultTokenListService。
 * Native (0x0000) uses chain's WETH for lookup.
 */
export async function getBridgeInfo(tokenAddress: string, chainId: number): Promise<BridgeInfoMap | null> {
  const lowerAddr = (tokenAddress ?? '').toLowerCase()
  if (!lowerAddr || !/^0x[a-f0-9]{40}$/i.test(lowerAddr)) {return null}

  const lookupAddress = resolveAddressForBridgeInfoLookup(tokenAddress, chainId)
  const { getTokenFromChainifiedListByAddress } = await import(
    '../routes/tradingApi/services/chainifiedTokenList.js'
  )
  const token = await getTokenFromChainifiedListByAddress(chainId, lookupAddress)
  return getBridgeInfoFromToken(token) ?? null
}

/**
 * Get bridgeInfo for native token on a chain (L1 ETH when chainId=1).
 * Uses WETH for lookup; returns L2 addresses per token-list-bridge-utils bridgeInfo.
 */
export async function getBridgeInfoForNative(chainId: number): Promise<BridgeInfoMap | null> {
  return getBridgeInfo(NATIVE_ADDRESS_FOR_TRADING_API, chainId)
}

/**
 * Get all bridged variants (chainId + address) from bridgeInfo for a token.
 * 从 bridgeInfoCore 导入纯逻辑；数据仅来自 tokenlist.json。
 */
export async function getBridgedVariantsFromBridgeInfo(
  tokenAddress: string,
  sourceChainId: number
): Promise<Array<{ chainId: number; address: string }>> {
  const bridgeInfo = await getBridgeInfo(tokenAddress, sourceChainId)
  return getBridgedVariantsFromBridgeInfoMap(bridgeInfo)
}

/**
 * Get chain IDs that have bridged variants for a token (from bridgeInfo).
 * 从 bridgeInfoCore 导入纯逻辑；数据仅来自 tokenlist.json。
 */
export async function getBridgedChainIdsForToken(
  tokenAddress: string,
  sourceChainId: number
): Promise<number[]> {
  const bridgeInfo = await getBridgeInfo(tokenAddress, sourceChainId)
  return getBridgedChainIdsFromBridgeInfoMap(bridgeInfo)
}

/**
 * Resolve token address from source chain to target chain using bridgeInfo.
 * 从 bridgeInfoCore 导入 getBridgedAddressFromMap；数据仅来自 tokenlist.json。
 */
export async function getBridgedTokenAddress(
  tokenAddress: string,
  sourceChainId: number,
  targetChainId: number
): Promise<string | null> {
  if (sourceChainId === targetChainId) {return tokenAddress}

  const bridgeInfo = await getBridgeInfo(tokenAddress, sourceChainId)
  return getBridgedAddressFromMap(bridgeInfo, targetChainId)
}

/**
 * Resolve token address for a bridge API when the request might pass L1 address
 * but the API expects the target chain's canonical address.
 */
export async function resolveTokenAddressForBridgeApi(
  tokenAddress: string,
  requestChainId: number,
  actualSourceChainId: number
): Promise<string> {
  if (actualSourceChainId === requestChainId) {return tokenAddress}

  const resolved = await getBridgedTokenAddress(tokenAddress, actualSourceChainId, requestChainId)
  if (resolved) {
    getLogger().debug('bridgeInfo', 'resolveTokenAddressForBridgeApi', 'Resolved bridged address', {
      tokenAddress,
      actualSourceChainId,
      requestChainId,
      resolved,
    })
    return resolved
  }
  return tokenAddress
}

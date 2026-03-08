/**
 * RPC URL 与 token-list-bridge-utils 完全对齐
 *
 * 直接导入 @laotl5342/token-list-bridge-utils 的 getRpcUrl，确保：
 * - 类型与 ChainId 一致
 * - 查询参数（chainId）一致
 * - RPC URL 返回值与 token-list-bridge-utils 实现完全一致
 *
 * @see packages/token-list-bridge-utils/src/utils.ts getRpcUrl
 */

import {
  getRpcUrl as getRpcUrlImpl,
  ChainId as TokenListBridgeChainId,
} from '@laotl5342/token-list-bridge-utils'

export { ChainId as TokenListBridgeChainId } from '@laotl5342/token-list-bridge-utils'

/** token-list-bridge-utils getRpcUrl 支持的 chainId 集合 */
export const TOKEN_LIST_BRIDGE_RPC_CHAIN_IDS = new Set<number>([
  TokenListBridgeChainId.MAINNET,
  TokenListBridgeChainId.OPTIMISM,
  TokenListBridgeChainId.OPTIMISTIC_KOVAN,
  TokenListBridgeChainId.ARBITRUM_ONE,
  TokenListBridgeChainId.ARBITRUM_RINKEBY,
  TokenListBridgeChainId.POLYGON,
  TokenListBridgeChainId.POLYGON_MUMBAI,
  TokenListBridgeChainId.BNB,
  TokenListBridgeChainId.AVALANCHE,
  TokenListBridgeChainId.CELO,
  TokenListBridgeChainId.CELO_ALFAJORES,
  TokenListBridgeChainId.BASE,
  TokenListBridgeChainId.SONEIUM,
])

/**
 * 判断 chainId 是否被 token-list-bridge-utils getRpcUrl 支持
 */
export function isSupportedByTokenListBridge(chainId: number): boolean {
  return TOKEN_LIST_BRIDGE_RPC_CHAIN_IDS.has(chainId)
}

/**
 * 从 token-list-bridge-utils 获取 RPC URL
 *
 * 与 packages/token-list-bridge-utils/src/utils.ts getRpcUrl 完全一致：
 * - 相同的 chainId 类型（ChainId enum）
 * - 相同的返回值（支持的链返回 URL 字符串，不支持的链抛出 Error）
 *
 * @param chainId - 链 ID，需为 token-list-bridge-utils ChainId 枚举值
 * @returns RPC URL 字符串
 * @throws Error 当 chainId 不被支持时
 */
export function getRpcUrl(chainId: TokenListBridgeChainId): string {
  return getRpcUrlImpl(chainId)
}

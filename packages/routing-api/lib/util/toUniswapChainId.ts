import type { ChainId as LaotlChainId } from '@laotl5342/sdk-core'
import type { ChainId as UniswapSdkCoreChainId } from '@uniswap/sdk-core'

/**
 * smart-order-router 仍使用 @uniswap/sdk-core 的 ChainId 名义类型；
 * 本仓库统一用 @laotl5342/sdk-core（数值与官方一致），调用 SOR 前需做一次类型桥接。
 */
export function toUniswapChainId(chainId: LaotlChainId): UniswapSdkCoreChainId {
  return chainId as unknown as UniswapSdkCoreChainId
}

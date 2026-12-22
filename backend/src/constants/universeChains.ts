/**
 * Universe chain config — single source of truth for chain lists and GQL derivation.
 *
 * 主网链顺序来自 @laotl5342/sdk-core SUPPORTED_MAINNET_CHAIN_IDS_ORDER（与前端 packages/uniswap 一致）。
 * 前端：packages/uniswap/src/features/chains/types.ts → SUPPORTED_CHAIN_IDS（主网）、SUPPORTED_TESTNET_CHAIN_IDS、ALL_CHAIN_IDS
 *
 * ChainId 来自 @laotl5342/sdk-core，Chain/gqlChainName 来自 server types/graphql。
 */

import { ChainId, SUPPORTED_MAINNET_CHAIN_IDS_ORDER } from '@laotl5342/sdk-core'
import { Chain } from '../types/chain.js'

/** 主网链 ID 列表（顺序与 sdk-core / 前端一致），后端统一从此处或 sdk-core 引用 */
export const SUPPORTED_CHAIN_IDS: readonly number[] = SUPPORTED_MAINNET_CHAIN_IDS_ORDER

/** 与 server types/chainInfo.types NetworkLayer 一致（L1=0, L2=1），此处独立定义避免 chainInfo.types → chainAddresses → universeChains 循环依赖 */
export enum NetworkLayer {
  L1 = 0,
  L2 = 1,
}

export interface UniverseChainConfigEntry {
  chainId: number
  testnet: boolean
  isSecondaryChain: boolean
  networkLayer: NetworkLayer
  /** GQL Chain 枚举值（与 server types/graphql Chain 一致，供 enabledChains GQL_CHAIN_NAME_TO_CHAIN 映射） */
  gqlChainName: Chain
}

const CHAIN_ID_TO_GQL_NAME: Record<number, Chain> = {
  [ChainId.MAINNET]: Chain.Ethereum,
  [ChainId.UNICHAIN]: Chain.Unichain,
  [ChainId.POLYGON]: Chain.Polygon,
  [ChainId.ARBITRUM_ONE]: Chain.Arbitrum,
  [ChainId.OPTIMISM]: Chain.Optimism,
  [ChainId.BASE]: Chain.Base,
  [ChainId.BNB]: Chain.Bnb,
  [ChainId.BLAST]: Chain.Blast,
  [ChainId.AVALANCHE]: Chain.Avalanche,
  [ChainId.CELO]: Chain.Celo,
  [ChainId.WORLDCHAIN]: Chain.Worldchain,
  [ChainId.SONEIUM]: Chain.Soneium,
  [ChainId.ZORA]: Chain.Zora,
  [ChainId.ZKSYNC]: Chain.Zksync,
  [ChainId.SOLANA]: Chain.Solana,
  [ChainId.SEPOLIA]: Chain.EthereumSepolia,
  [ChainId.UNICHAIN_SEPOLIA]: Chain.AstrochainSepolia,
  [ChainId.MONAD_TESTNET]: Chain.MonadTestnet,
  /** OKX X Layer 主网 — 与 packages/sdk-core ChainId.XLAYER (=196) 一致，勿与 Unichain Sepolia(1301) 混淆 */
  [ChainId.XLAYER]: Chain.XLayer,
}

/** 主网 + 测试网配置表（用于 getGqlChainName、CHAIN_CONFIG_BY_ID 等），顺序与 SUPPORTED_CHAIN_IDS + 测试网一致 */
const UNIVERSE_CHAIN_CONFIG_ENTRIES: readonly UniverseChainConfigEntry[] = [
  ...SUPPORTED_MAINNET_CHAIN_IDS_ORDER.map((chainId): UniverseChainConfigEntry => {
    const gqlChainName = CHAIN_ID_TO_GQL_NAME[chainId]
    if (!gqlChainName) {throw new Error(`Missing GQL chain name for chainId ${chainId}`)}
    return {
      chainId,
      testnet: false,
      isSecondaryChain: false,
      networkLayer: chainId === 1 ? NetworkLayer.L1 : NetworkLayer.L2,
      gqlChainName,
    }
  }),
  { chainId: ChainId.SEPOLIA, testnet: true, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.EthereumSepolia },
  { chainId: ChainId.UNICHAIN_SEPOLIA, testnet: true, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.AstrochainSepolia },
  { chainId: ChainId.MONAD_TESTNET, testnet: true, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.MonadTestnet },
  /** 后端 / 路由支持；前端 Universe 未收录时 isSecondaryChain 避免进入默认主网列表 */
  { chainId: ChainId.XLAYER, testnet: false, isSecondaryChain: true, networkLayer: NetworkLayer.L2, gqlChainName: Chain.XLayer },
] as const

const CHAIN_CONFIG_BY_ID: ReadonlyMap<number, UniverseChainConfigEntry> = new Map(
  UNIVERSE_CHAIN_CONFIG_ENTRIES.map((e) => [e.chainId, e])
)

export const SUPPORTED_TESTNET_CHAIN_IDS: readonly number[] = [
  ChainId.SEPOLIA,
  ChainId.UNICHAIN_SEPOLIA,
  ChainId.MONAD_TESTNET,
  ChainId.SOLANA,
]

export const ALL_CHAIN_IDS: readonly number[] = [...SUPPORTED_CHAIN_IDS, ...SUPPORTED_TESTNET_CHAIN_IDS]

export function getGqlChainName(chainId: number): Chain | undefined {
  return CHAIN_CONFIG_BY_ID.get(chainId)?.gqlChainName
}

export const GQL_MAINNET_CHAIN_IDS: readonly number[] = UNIVERSE_CHAIN_CONFIG_ENTRIES.filter(
  (e) => !e.testnet && !e.isSecondaryChain
).map((e) => e.chainId)

export const GQL_TESTNET_CHAIN_IDS: readonly number[] = UNIVERSE_CHAIN_CONFIG_ENTRIES.filter(
  (e) => e.testnet && !e.isSecondaryChain
).map((e) => e.chainId)

export function isUniverseChainId(chainId: number | null | undefined): boolean {
  if (chainId == null) {return false}
  return (ALL_CHAIN_IDS as readonly number[]).includes(chainId)
}

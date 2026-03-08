/**
 * Universe chain config — single source of truth for chain lists and GQL derivation.
 *
 * 与前端主网 SUPPORTED_CHAIN_IDS 严格对齐（顺序与集合一致）：
 * - packages/uniswap/src/features/chains/types.ts → SUPPORTED_CHAIN_IDS（主网）、SUPPORTED_TESTNET_CHAIN_IDS、ALL_CHAIN_IDS
 * - packages/uniswap/src/features/chains/chainInfo.ts → UNIVERSE_CHAIN_INFO
 *
 * 主网顺序（必须与 types.ts SUPPORTED_CHAIN_IDS 一致）：
 * Mainnet, Unichain, Polygon, ArbitrumOne, Optimism, Base, Bnb, Blast, Avalanche, Celo, WorldChain, Soneium, Zora, Zksync, Solana
 *
 * ChainId 来自 @laotl5342/sdk-core，Chain/gqlChainName 来自 server types/graphql。
 * 前端增删改链或调整顺序时，同步修改本文件及 server/src/constants/chainAddresses.ts（CHAIN_ID_TO_CHAIN 等）。
 */

import { ChainId } from '@laotl5342/sdk-core'
import { Chain } from '../types/chain.js'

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

const UNIVERSE_CHAIN_CONFIG_ENTRIES: readonly UniverseChainConfigEntry[] = [
  { chainId: ChainId.MAINNET, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.Ethereum },
  { chainId: ChainId.UNICHAIN, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Unichain },
  { chainId: ChainId.POLYGON, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.Polygon },
  { chainId: ChainId.ARBITRUM_ONE, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Arbitrum },
  { chainId: ChainId.OPTIMISM, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Optimism },
  { chainId: ChainId.BASE, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Base },
  { chainId: ChainId.BNB, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.Bnb },
  { chainId: ChainId.BLAST, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Blast },
  { chainId: ChainId.AVALANCHE, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.Avalanche },
  { chainId: ChainId.CELO, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.Celo },
  { chainId: ChainId.WORLDCHAIN, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Worldchain },
  { chainId: ChainId.SONEIUM, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Soneium },
  { chainId: ChainId.ZORA, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Zora },
  { chainId: ChainId.ZKSYNC, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Zksync },
  { chainId: ChainId.SOLANA, testnet: false, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.Solana },
  { chainId: ChainId.SEPOLIA, testnet: true, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.EthereumSepolia },
  { chainId: ChainId.UNICHAIN_SEPOLIA, testnet: true, isSecondaryChain: false, networkLayer: NetworkLayer.L2, gqlChainName: Chain.AstrochainSepolia },
  { chainId: ChainId.MONAD_TESTNET, testnet: true, isSecondaryChain: false, networkLayer: NetworkLayer.L1, gqlChainName: Chain.MonadTestnet },
] as const

const CHAIN_CONFIG_BY_ID: ReadonlyMap<number, UniverseChainConfigEntry> = new Map(
  UNIVERSE_CHAIN_CONFIG_ENTRIES.map((e) => [e.chainId, e])
)

/** 主网链 ID 列表，与 packages/uniswap/src/features/chains/types.ts SUPPORTED_CHAIN_IDS 顺序与集合完全一致 */
export const SUPPORTED_CHAIN_IDS: readonly number[] = UNIVERSE_CHAIN_CONFIG_ENTRIES.filter(
  (e) => !e.testnet
).map((e) => e.chainId)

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
  if (chainId == null) return false
  return (ALL_CHAIN_IDS as readonly number[]).includes(chainId)
}

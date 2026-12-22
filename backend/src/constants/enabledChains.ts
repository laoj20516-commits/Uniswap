/**
 * Enabled Chains Info (RPC chains + GQL chains + default + testnet mode)
 *
 * ─── Source of truth: packages/uniswap/src/features/chains/types.ts ───
 * 与前端 types.ts 中以下定义保持一致：
 * - EnabledChainsInfo: { chains, gqlChains, defaultChainId, isTestnetModeEnabled }
 * - SUPPORTED_CHAIN_IDS / SUPPORTED_TESTNET_CHAIN_IDS / ALL_CHAIN_IDS（见 chainAddresses.ts）
 * - GqlChainId = Exclude<BackendChainId, UnknownChain | EthereumGoerli>
 *
 * 与 packages/uniswap/src/features/chains/utils.ts 中 getEnabledChains 行为对应：
 * - chains: 对应 RPC / Trading API 的 ChainId 列表（前端 UniverseChainId[]）
 * - gqlChains: GraphQL Chain 枚举列表（GqlChainId[]）
 * - defaultChainId: 主网 1 / 测试网 11155111 (Sepolia)
 * - isTestnetModeEnabled: 是否启用测试网
 *
 * REST「全部网络」匹配约定（ExploreStats / ProtocolStats / TokenRankings）：
 * - 前端请求 chainId: string = 数字链 ID 或 packages/uniswap/src/data/rest/base.ts 的 ALL_NETWORKS_ARG（'ALL_NETWORKS'）
 * - 后端本文件导出 ALL_NETWORKS_ARG（与前端同值）、ALL_NETWORKS_AGGREGATION_CHAINS（= GQL_MAINNET_CHAINS，与前端 SUPPORTED_CHAIN_IDS 同源）
 * - 当 chainId === ALL_NETWORKS_ARG 或未传时，后端聚合使用 ALL_NETWORKS_AGGREGATION_CHAINS
 * - 全链路总览：ConnectRPC 入口（routes/connectrpc/index.ts）→ connectrpcService 使用 normalizeChainIdForRest(request?.chainId)
 *   → exploreStatsService / protocolStatsService / tokenRankingsService 使用 isAllNetworksRequest + ALL_NETWORKS_AGGREGATION_CHAINS 做聚合；
 *   缓存键（graphql/utils/CacheKeyBuilder）与 TTL（graphql/utils/CacheTTL、services/routeCacheTTL）均支持 chainId=ALL_NETWORKS。
 *
 * networkLayer（L1/L2）与 packages/uniswap/src/features/chains/chainInfo.ts UNIVERSE_CHAIN_INFO[id].networkLayer 一一对应，
 * 见本文件 NETWORK_LAYER_BY_CHAIN_ID、getNetworkLayerByChainId。
 *
 * 当前端 types.ts / chainInfo.ts 增删链、改顺序或改 testnet 时，需同步：
 * 1. backend/src/constants/universeChains.ts（主网顺序来自 @laotl5342/sdk-core SUPPORTED_MAINNET_CHAIN_IDS_ORDER）
 * 2. backend/src/constants/chainAddresses.ts 仅从 universeChains 导入，无需改常量
 * 3. 若涉及新链或 Chain 枚举：backend/src/constants/chainAddresses.ts 的 CHAIN_ID_TO_CHAIN / mapGraphqlChainToTradingApiChainId
 */

import {
  GQL_MAINNET_CHAIN_IDS,
  GQL_TESTNET_CHAIN_IDS,
  getGqlChainName,
} from './universeChains.js'
import { Chain, type GqlChainId } from '../types/chain.js'
import { ChainId } from '../types/tradingApi.js'
import { NetworkLayer } from '../types/chainInfo.types.js'
import {
  MAINNET_CHAIN_ID,
  SUPPORTED_CHAIN_IDS,
  SUPPORTED_TESTNET_CHAIN_IDS,
  isUniverseChainId,
} from './chainAddresses.js'
import { mapGraphqlChainToTradingApiChainId } from './chainAddresses.js'

/** GQL chain name (e.g. ETHEREUM) → Chain enum，用于从 token-list-bridge-utils 的 gqlChainName 得到 Chain */
const GQL_CHAIN_NAME_TO_CHAIN: Record<string, Chain> = Object.fromEntries(
  (Object.entries(Chain) as Array<[string, string | number]>)
    .filter(([, v]) => typeof v === 'string')
    .map(([_, v]) => [v as string, v as Chain])
) as Record<string, Chain>

// ============================================================================
// networkLayer（L1 / L2）与 chainInfo.ts UNIVERSE_CHAIN_INFO[id].networkLayer 一一对应
// 使用约定：判断 L2 → isL2ChainId(chainId)；判断 L1 → isL1ChainId(chainId)；
// 取层(chainId) → getNetworkLayerByChainId(chainId)；取层(Chain) → chainAddresses.getChainNetworkLayer(chain)；
// 数值 L1=0 / L2=1 → NetworkLayer.L1 / NetworkLayer.L2（本文件 re-export）
// ============================================================================

/**
 * chainId → NetworkLayer（与 packages/uniswap/src/features/chains/chainInfo.ts UNIVERSE_CHAIN_INFO[id].networkLayer 一一对应）
 *
 * 前端 chainInfo.ts 每链 networkLayer：
 * - L1：Mainnet, Polygon, Bnb, Avalanche, Celo, MonadTestnet, Sepolia, Goerli
 * - L2：ArbitrumOne, Base, Blast, Optimism, Soneium, Unichain, UnichainSepolia, WorldChain, Zksync, Zora, Solana, BaseSepolia, ArbitrumSepolia
 *
 * 用于 REST/GraphQL/Trading API 等需要 L1/L2 语义时与前端一致。
 */
export const NETWORK_LAYER_BY_CHAIN_ID: Partial<Record<number, NetworkLayer>> = {
  // L1（chainInfo.ts networkLayer: NetworkLayer.L1）
  [MAINNET_CHAIN_ID]: NetworkLayer.L1, // Mainnet
  56: NetworkLayer.L1,                 // Bnb
  137: NetworkLayer.L1,                // Polygon
  42220: NetworkLayer.L1,              // Celo
  43114: NetworkLayer.L1,              // Avalanche
  11155111: NetworkLayer.L1,           // Sepolia
  1301: NetworkLayer.L1,               // MonadTestnet
  5: NetworkLayer.L1,                  // Goerli (deprecated)
  // L2（chainInfo.ts networkLayer: NetworkLayer.L2）
  10: NetworkLayer.L2,                // Optimism
  130: NetworkLayer.L2,               // Unichain
  324: NetworkLayer.L2,               // Zksync
  480: NetworkLayer.L2,                // WorldChain
  1868: NetworkLayer.L2,              // Soneium
  42161: NetworkLayer.L2,             // ArbitrumOne
  8453: NetworkLayer.L2,              // Base
  81457: NetworkLayer.L2,             // Blast
  7777777: NetworkLayer.L2,           // Zora
  101: NetworkLayer.L2,               // Solana
  196: NetworkLayer.L2,               // UnichainSepolia (AstrochainSepolia)
  84532: NetworkLayer.L2,             // Base Sepolia
  421614: NetworkLayer.L2,             // Arbitrum Sepolia
} as const

/**
 * 按 chainId 返回 NetworkLayer（与 chainInfo.ts UNIVERSE_CHAIN_INFO[id].networkLayer 一致）
 * @returns NetworkLayer.L1 | NetworkLayer.L2，未定义链返回 undefined
 */
export function getNetworkLayerByChainId(chainId: number): NetworkLayer | undefined {
  return NETWORK_LAYER_BY_CHAIN_ID[chainId]
}

/**
 * 判断是否为 L2 链（与前端 isL2ChainId(chainId) 一致）
 * @param chainId - 链 ID（数字）
 * @returns layer === NetworkLayer.L2 时为 true
 */
export function isL2ChainId(chainId: number): boolean {
  return getNetworkLayerByChainId(chainId) === NetworkLayer.L2
}

/**
 * 判断是否为 L1 链（与前端对应：networkLayer === NetworkLayer.L1）
 * @param chainId - 链 ID（数字）
 * @returns layer === NetworkLayer.L1 时为 true
 */
export function isL1ChainId(chainId: number): boolean {
  return getNetworkLayerByChainId(chainId) === NetworkLayer.L1
}

/** 统一 L1=0 / L2=1，与前端和 token-list-bridge-utils 一致；按 Chain 取层见 chainAddresses.getChainNetworkLayer */
export { NetworkLayer } from '../types/chainInfo.types.js'

// ============================================================================
// GQL chain lists (对应前端 GQL_MAINNET_CHAINS / GQL_TESTNET_CHAINS / ALL_GQL_CHAINS)
// 与前端一致：从 UNIVERSE_CHAIN_INFO 按 testnet / isSecondaryChain 过滤后映射到 backendChain.chain
// 数据源：token-list-bridge-utils 的 GQL_MAINNET_CHAIN_IDS / GQL_TESTNET_CHAIN_IDS + getGqlChainName
// ============================================================================

function chainIdsToGqlChains(chainIds: readonly number[]): GqlChainId[] {
  return chainIds
    .map((id) => getGqlChainName(id))
    .map((name) => (name ? GQL_CHAIN_NAME_TO_CHAIN[name] : undefined))
    .filter((c): c is GqlChainId => c != null && c !== Chain.UnknownChain && c !== Chain.EthereumGoerli)
}

/**
 * GraphQL 主网 Chain 列表（与前端 GQL_MAINNET_CHAINS 一致，来自 token-list-bridge-utils：!testnet && !isSecondaryChain）
 */
export const GQL_MAINNET_CHAINS: GqlChainId[] = chainIdsToGqlChains(GQL_MAINNET_CHAIN_IDS)

/**
 * GraphQL 测试网 Chain 列表（与前端 GQL_TESTNET_CHAINS 一致，来自 token-list-bridge-utils：testnet && !isSecondaryChain）
 */
export const GQL_TESTNET_CHAINS: GqlChainId[] = chainIdsToGqlChains(GQL_TESTNET_CHAIN_IDS)

/**
 * 主网 + 测试网 GQL Chain 列表（与前端 ALL_GQL_CHAINS 一致，类型为 GqlChainId[]）
 */
export const ALL_GQL_CHAINS: GqlChainId[] = [...GQL_MAINNET_CHAINS, ...GQL_TESTNET_CHAINS]

/**
 * 与前端 packages/uniswap/src/data/rest/base.ts 的 ALL_NETWORKS_ARG 保持一致。
 * 请求中 chainId 为该字符串或未传时，表示「全部网络」聚合（主网 SUPPORTED_CHAIN_IDS）。
 */
export const ALL_NETWORKS_ARG = 'ALL_NETWORKS'

/**
 * ALL_NETWORKS 聚合使用的链列表（与前端 SUPPORTED_CHAIN_IDS 完全一致，主网模式下的「全部网络」）
 * 用于 ExploreStats / ProtocolStats / TokenRankings 等收到 chainId=ALL_NETWORKS_ARG 时的聚合范围。
 * 与 GQL_MAINNET_CHAINS 同源，避免重复定义。
 */
export const ALL_NETWORKS_AGGREGATION_CHAINS: readonly Chain[] = GQL_MAINNET_CHAINS

/**
 * 将 REST 请求中的 chainId 规范化为 string，与前端约定一致。
 * 前端：chainId = chainId?.toString() ?? ALL_NETWORKS_ARG（string：数字链 ID 或 'ALL_NETWORKS'）。
 * - 未传、null、undefined、空字符串、或等于 ALL_NETWORKS_ARG → 返回 ALL_NETWORKS_ARG（走「全部网络」聚合）
 * - number 或非空 string → 返回 String(chainId)（单链）
 */
export function normalizeChainIdForRest(
  chainId: string | number | null | undefined
): string {
  if (chainId == null) {return ALL_NETWORKS_ARG}
  const s = typeof chainId === 'number' ? String(chainId) : String(chainId).trim()
  if (s === '' || s === ALL_NETWORKS_ARG) {return ALL_NETWORKS_ARG}
  return s
}

/**
 * 是否为「全部网络」请求：未传 chainId 或 chainId === ALL_NETWORKS_ARG 时，使用 ALL_NETWORKS_AGGREGATION_CHAINS 做聚合。
 */
export function isAllNetworksRequest(chainId: string | number | null | undefined): boolean {
  return normalizeChainIdForRest(chainId) === ALL_NETWORKS_ARG
}

// ============================================================================
// EnabledChainsInfo interface & getEnabledChains
// ============================================================================

/**
 * 与前端 EnabledChainsInfo 一致
 *
 * - chains: RPC/Trading API 链 ID 列表（后端 ChainId[]，对应前端 UniverseChainId[]）
 * - gqlChains: GraphQL Chain 枚举列表（GqlChainId[] = Exclude<Chain, UnknownChain | EthereumGoerli>）
 * - defaultChainId: 默认链（主网 1，测试网 11155111 Sepolia）
 * - isTestnetModeEnabled: 是否启用测试网模式
 */
export interface EnabledChainsInfo {
  chains: ChainId[]
  gqlChains: GqlChainId[]
  defaultChainId: ChainId
  isTestnetModeEnabled: boolean
}

/** 主网默认链 ID (UniverseChainId.Mainnet) */
const DEFAULT_MAINNET_CHAIN_ID = MAINNET_CHAIN_ID
/** 测试网默认链 ID (UniverseChainId.Sepolia) */
const DEFAULT_TESTNET_CHAIN_ID = ChainId._11155111

/**
 * 获取当前启用的链信息（与前端 getEnabledChains 完全一致）
 *
 * 前端 packages/uniswap/src/features/chains/utils.ts 中 featureFlaggedChainIds 为必传；
 * 需要“全部链”时调用方传入 ALL_CHAIN_IDS。
 *
 * @param options.isTestnetModeEnabled - 是否启用测试网模式
 * @param options.featureFlaggedChainIds - feature 开关后的链 ID 列表（必传，与前端一致）
 * @param options.connectedWalletChainIds - 可选，已连接钱包的链；缺省时不按钱包过滤
 * @returns EnabledChainsInfo
 */
export function getEnabledChains(options: {
  isTestnetModeEnabled: boolean
  featureFlaggedChainIds: ChainId[]
  connectedWalletChainIds?: ChainId[]
}): EnabledChainsInfo {
  const { isTestnetModeEnabled, featureFlaggedChainIds, connectedWalletChainIds } = options
  const featureFlagged = featureFlaggedChainIds
  const includeChain = (chainId: ChainId) => {
    if (!featureFlagged.some((id) => Number(id) === Number(chainId))) {return false}
    if (connectedWalletChainIds != null && connectedWalletChainIds.length > 0) {
      return connectedWalletChainIds.some((id) => Number(id) === Number(chainId))
    }
    return true
  }

  if (isTestnetModeEnabled) {
    const supportedTestnetChainIds = (SUPPORTED_TESTNET_CHAIN_IDS as readonly ChainId[]).filter(
      (chainId) => isUniverseChainId(chainId) && includeChain(chainId)
    )
    return {
      chains: supportedTestnetChainIds,
      gqlChains: GQL_TESTNET_CHAINS,
      defaultChainId: DEFAULT_TESTNET_CHAIN_ID,
      isTestnetModeEnabled,
    }
  }

  const supportedChainIds = (SUPPORTED_CHAIN_IDS as readonly ChainId[]).filter(
    (chainId) => isUniverseChainId(chainId) && includeChain(chainId)
  )
  const supportedGqlChains = GQL_MAINNET_CHAINS.filter((chain) => {
    const chainId = mapGraphqlChainToTradingApiChainId(chain)
    return chainId != null && supportedChainIds.some((id) => Number(id) === Number(chainId))
  })

  return {
    chains: supportedChainIds,
    gqlChains: supportedGqlChains,
    defaultChainId: DEFAULT_MAINNET_CHAIN_ID,
    isTestnetModeEnabled,
  }
}

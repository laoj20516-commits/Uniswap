/**
 * Swappable Tokens Service Configuration
 *
 * 与前端请求参数一致：前端仅传 SwappableTokensParams（tokenIn, tokenInChainId），二者必填，无其他 query。
 * 本配置仅保留服务端链列表与顺序（configuredSubgraphChainIds/Chains）、原生货币映射，不包含 limit/cache 等（由服务内常量与 CacheTTL 决定）。
 *
 * Token list / bridgeInfo 与 listsStore、defaultTokenListService 同源（chainified list）。
 *
 * @example Response Format
 * ```typescript
 * {
 *   requestId: string;
 *   tokens: Array<{
 *     address: Address;
 *     chainId: ChainId;
 *     name: string;
 *     symbol: string;
 *     decimals: number;
 *     project: { logo: { url: string } | null; safetyLevel: SafetyLevel; isSpam: boolean };
 *     isSpam?: boolean;
 *   }>;
 * }
 * ```
 */

import { Ether, WETH9, SUPPORTED_MAINNET_CHAIN_IDS_ORDER } from '@laotl5342/sdk-core'
import { getBridgedChainIdsForToken, getBridgedVariantsFromBridgeInfo } from '../../../utils/bridgeInfo.js'
import { ChainId } from '../../../types/tradingApi.js'
import { Chain } from '../../../types/chain.js'
import { isTestnetChain } from '../../../graphql/client.js'
import { validateChainFromChainIdSafe } from '../../../graphql/utils/validation.js'
import {
  ALL_CHAIN_IDS,
  DEFAULT_NATIVE_ADDRESS,
  getWrappedNativeAddressByChain,
  getWrappedNativeTokenInfoForRoute,
  getFrontendNativeAddressByChainId,
  NATIVE_ADDRESS_FOR_TRADING_API,
  NATIVE_CURRENCY_BY_CHAIN_ID,
  NativeCurrencyName,
} from '../../../constants/chainAddresses.js'
import type { NativeCurrencyInfo } from '../../../types/chainInfo.types.js'
import { getNativeCurrencyInfo } from '../../../types/chainInfo.types.js'
import { getNativeSymbolForChainId } from '../../../types/tradingApi.js'
import { mapTradingApiChainIdToGraphqlChain, mapGraphqlChainToTradingApiChainId } from '../../../constants/chainAddresses.js'
import { getLogger } from '../../../utils/logger.js'
import { toTradingApiChainId } from '../utils/tradingApiChainId.js'
import type { SwappableTokenChainId } from '../utils/tradingApiChainId.js'

/**
 * Ethereum 主网 chainId。
 * 与前端 packages/uniswap/src/data/tradingApi/__generated__ ChainId._1 一致（ChainId._1 = 1）。
 * 含义：bridging 用「主网原生 ETH」查可桥接链时，请求 tokenInChainId=1，后端按 configuredSubgraphChainIds 返回每条链的原生代币。
 */
export const ETHEREUM_MAINNET_CHAIN_ID = 1

/**
 * BNB Chain (BSC) chainId。
 * 主网原生 ETH 可桥到 BNB，在 BNB 上为 Binance-Peg WETH（非原生 BNB）。
 * 与 token-list-bridge-utils local_mappings/bnb.json 一致：主网 WETH (0xc02...) → BNB 0x2170Ed0880ac9A755fd29B2688956BD959F933F8。
 */
export const BNB_CHAIN_ID = 56
/** BNB 链上主网 ETH 的桥接形态：Binance-Peg WETH（explore/tokens/bnb/0x2170...?inputCurrency=NATIVE） */
export const BNB_BRIDGED_WETH_ADDRESS = '0x2170Ed0880ac9A755fd29B2688956BD959F933F8'

/** 可交换代币配置中使用的原生货币信息（仅 symbol / name / decimals，与 chainInfo.types 一致） */
export type SwappableTokensNativeCurrencyInfo = Pick<NativeCurrencyInfo, 'symbol' | 'name' | 'decimals'>

/**
 * SDK Ether 模型：使用 ETH 的链（1, 10, 42161, 8453 等）返回统一的 decimals/symbol/name
 * 对应 packages/sdk-core/src/entities/ether.ts: super(chainId, 18, 'ETH', 'Ether')
 */
const ETHER_MODEL: SwappableTokensNativeCurrencyInfo = {
  decimals: 18,
  symbol: 'ETH',
  name: 'Ether',
}

/**
 * 获取跨链 swappable tokens 中原生代币的信息，与 SDK Ether.onChain(chainId) 对齐：
 * - 用 ETH 当 gas 的链（1, 10, 42161, 8453, 81457, 7777777, 130…）：直接使用 Ether.onChain(chainId)，同一种资产 ETH、按 chainId 区分链
 * - 其他链（Polygon, BNB, Avalanche, Celo 等）：返回 getNativeCurrencyInfo 的 chain 特定值
 * @param chainId - Chain ID (backend format)
 * @param chain - Chain enum
 */
export function getNativeTokenInfoForSwappableTokens(
  chainId: number,
  chain: Chain
): SwappableTokensNativeCurrencyInfo {
  // Polygon native is POL; cross-network ETH row uses WETH via resolveCrossChainBridgingResponse.
  if (
    chainId !== POLYGON_CHAIN_ID &&
    typeof chainId === 'number' &&
    Object.prototype.hasOwnProperty.call(WETH9, chainId)
  ) {
    const native = Ether.onChain(chainId)
    return {
      symbol: native.symbol ?? 'ETH',
      name: native.name ?? 'Ether',
      decimals: native.decimals ?? 18,
    }
  }
  const nativeSymbol = getNativeSymbolForChainId(chainId)
  if (nativeSymbol === 'ETH') {
    return ETHER_MODEL
  }
  const info = getNativeCurrencyInfo(chain)
  return { symbol: info.symbol, name: info.name, decimals: info.decimals }
}

/** 判断 chainId 是否使用 Ether 模型（对应 SDK Ether.onChain，tradingApi CHAIN_ID_TO_NATIVE_SWAP_SYMBOL） */
export function isEtherChain(chainId: number): boolean {
  return getNativeSymbolForChainId(chainId) === 'ETH'
}

/**
 * 判断链是否以 ETH 作为原生货币（用于跨网络兑换展示）
 * 使用 chainAddresses NATIVE_CURRENCY_BY_CHAIN_ID（与 chainInfo 一致），排除 Celo/CELO、Polygon/POL、Solana/SOL 等
 */
export function isChainWithEthAsNative(chainId: number): boolean {
  const symbol = NATIVE_CURRENCY_BY_CHAIN_ID[chainId]?.symbol
  return symbol === NativeCurrencyName.ETHER || symbol === 'ETH'
}

/** Polygon PoS — cross-network ETH row uses canonical WETH, not native POL. */
export const POLYGON_CHAIN_ID = 137

/**
 * Official app.uniswap.org cross-network ETH selector (11 chains).
 * Order matches production GET /v1/swappable_tokens UI row (Arbitrum first).
 * @see backend/src/routes/tradingApi/config/officialCrossChainEthBridging.ts
 */
export const OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS: readonly number[] = [
  42161, // Arbitrum
  10, // Optimism
  8453, // Base
  137, // Polygon (WETH)
  324, // zkSync Era
  59144, // Linea
  7777777, // Zora
  81457, // Blast
  480, // World Chain
  130, // Unichain
  1868, // Soneium
] as const

/** UI cross-network row order (subset of configured chains; not bridgeInfo-only). */
export function getMainnetNativeBridgingDisplayChainOrder(): readonly number[] {
  return OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS
}

/** Expected GET /v1/swappable_tokens?tokenIn=0x0&tokenInChainId=1 chainId sequence. */
export function getExpectedMainnetNativeSwappableChainOrder(): readonly number[] {
  return [ETHEREUM_MAINNET_CHAIN_ID, ...OFFICIAL_CROSS_CHAIN_ETH_DISPLAY_CHAIN_IDS]
}

/**
 * 使用 ETH 作为原生货币的链展示顺序（与前端 ALL_CHAIN_IDS 一致）
 * 跨网络兑换区域特指展示这些链的原生代币：Mainnet、Arbitrum、Optimism、Base、Blast、
 * Zora、Zksync、WorldChain、Unichain、Sepolia 等（不含 Polygon/POL、Celo/CELO、Solana/SOL、BNB、AVAX 等）
 * 使用 chainAddresses NATIVE_CURRENCY_BY_CHAIN_ID 判定，确保 Celo、Solana 等被正确排除
 */
export const ETH_CHAIN_DISPLAY_ORDER: readonly number[] = ALL_CHAIN_IDS.filter((c) =>
  isChainWithEthAsNative(c),
)

/**
 * Chain IDs that have local_mappings in token-list-bridge-utils (packages/token-list-bridge-utils/src/local_mappings/*.json).
 * Order matches token-list-bridge-utils index.ts chainify() l2Chains: Polygon, Arbitrum, Optimism, Celo, BNB, Avalanche, Base, Unichain, Soneium, Monad.
 * Used for GET /v1/bridging/chains and for targetChainId filtering in swappable_tokens (only these chains get token list from chainify output).
 */
export const BRIDGING_CHAIN_IDS_FROM_LOCAL_MAPPINGS: readonly number[] = [
  137,   // Polygon
  42161, // Arbitrum One
  10,    // Optimism
  42220, // Celo
  56,    // BNB
  43114, // Avalanche
  8453,  // Base
  130,   // Unichain
  1868,  // Soneium
  143,   // Monad
]

export interface BridgingChainItem {
  chainId: number
  chainName: string
}

/**
 * Returns the list of chains that correspond to token-list-bridge-utils local_mappings (no other chains).
 * Backend uses this for GET /v1/bridging/chains; frontend can then call swappable_tokens with targetChainId to get tokens for the selected chain only.
 */
export function getBridgingChainsFromLocalMappings(): BridgingChainItem[] {
  const result: BridgingChainItem[] = []
  for (const chainId of BRIDGING_CHAIN_IDS_FROM_LOCAL_MAPPINGS) {
    const chain = mapTradingApiChainIdToGraphqlChain(chainId)
    if (chain) {
      result.push({ chainId, chainName: String(chain) })
    }
  }
  return result
}

/** Re-export for callers that need tokenlist-with-bridgeinfo structure (extensions.bridgeInfo[chainId].tokenAddress). */
export { getBridgedChainIdsForToken, getBridgedVariantsFromBridgeInfo }

/**
 * Chain IDs that have bridged variants for a token, in configured subgraph order.
 * Uses tokenlist-with-bridgeinfo bridgeInfo; order = intersection of configuredSubgraphChainIds and bridged chains.
 */
export async function getChainOrderForBridgedToken(
  tokenAddress: string,
  sourceChainId: number,
  configuredChainIds: readonly number[] = DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS
): Promise<number[]> {
  const bridgedIds = new Set(await getBridgedChainIdsForToken(tokenAddress, sourceChainId))
  return configuredChainIds.filter((id) => bridgedIds.has(id))
}

/**
 * 获取链的包装原生代币地址（对应 SDK Ether#wrapped）
 * 用于 getTokenProject 等查询，返回该链 WETH/WPOL/WBNB 等
 */
export function getWrappedAddressForSwappableTokens(chain: Chain): string {
  return getWrappedNativeAddressByChain(chain)
}

/** 原生代币基础信息（不含 project），对应 SDK Ether 实例的核心字段 */
export interface NativeTokenForChain {
  readonly chainId: number
  readonly address: string
  readonly decimals: number
  readonly symbol: string
  readonly name: string
}

const _nativeTokenCache: Map<number, NativeTokenForChain> = new Map()

/**
 * 获取指定 chainId 的原生代币信息（带缓存），对应 SDK Ether.onChain(chainId)
 * 返回 Trading API 格式的 address (0x0000)、decimals、symbol、name
 */
export function getNativeTokenForChain(chainId: number): NativeTokenForChain | null {
  const cached = _nativeTokenCache.get(chainId)
  if (cached) {return cached}
  const chain = mapTradingApiChainIdToGraphqlChain(chainId)
  if (!chain) {return null}
  const info = getNativeTokenInfoForSwappableTokens(chainId, chain)
  const token: NativeTokenForChain = {
    chainId,
    address: NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase(),
    decimals: info.decimals,
    symbol: info.symbol,
    name: info.name,
  }
  _nativeTokenCache.set(chainId, token)
  return token
}

/**
 * 判断两个 token 是否为同一条链上的原生代币（对应 SDK Ether#equals）
 * @param a - Token（需含 address、chainId）
 * @param b - Token（需含 address、chainId）
 */
export function areSameChainNativeTokens(
  a: { address?: string; chainId?: number },
  b: { address?: string; chainId?: number }
): boolean {
  const addrA = (a.address ?? '').toLowerCase()
  const addrB = (b.address ?? '').toLowerCase()
  const nativeAddr = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
  return addrA === nativeAddr && addrB === nativeAddr && a.chainId === b.chainId && a.chainId != null
}

/**
 * Swappable Tokens Configuration
 * 仅包含与前端请求无关的服务端链配置；limit/cache 由服务内常量与 CacheTTL 决定。
 */
export interface SwappableTokensConfig {
  /** 跨链桥接使用的链 ID 列表及顺序（服务端配置，非请求参数） */
  configuredSubgraphChainIds: ChainId[]
  /** 与 configuredSubgraphChainIds 一一对应的 Chain 枚举（服务端配置） */
  configuredSubgraphChains: Chain[]
  /** Chain ID → 原生货币信息（主链，与 chainInfo.types 一致） */
  chainNativeCurrencyMap: Partial<Record<ChainId, SwappableTokensNativeCurrencyInfo>>
}

/** 环境变量：生产可覆盖的跨链桥接 chainId 列表（逗号分隔，如 "1,10,56,130,137,..."） */
const CONFIGURED_SUBGRAPH_CHAIN_IDS_ENV = 'CONFIGURED_SUBGRAPH_CHAIN_IDS'

/**
 * Default configured subgraph chain IDs (for cross-chain bridging)
 * These must match DEFAULT_CONFIGURED_SUBGRAPH_CHAINS in the same order
 *
 * ✅ 与前端 packages/uniswap/src/features/chains/types.ts SUPPORTED_CHAIN_IDS 主网一致
 * ✅ 包含所有主网链（含 Polygon / Avalanche / Celo），用于跨链桥接与 swappable_tokens
 *
 * 数据来源（优先级）：
 * 1. 环境变量 CONFIGURED_SUBGRAPH_CHAIN_IDS（逗号分隔 chainId）：生产环境可覆盖
 * 2. 默认：SUPPORTED_CHAIN_IDS 中排除测试网，顺序与前端主网一致
 */

/**
 * 从环境变量解析 CONFIGURED_SUBGRAPH_CHAIN_IDS（逗号分隔的 chainId）。
 * 仅接受出现在 SUPPORTED_MAINNET_CHAIN_IDS_ORDER 且非测试网的 chainId；顺序保留，去重。
 */
function getConfiguredSubgraphChainIdsFromEnv(): ChainId[] | null {
  const raw = process.env[CONFIGURED_SUBGRAPH_CHAIN_IDS_ENV]?.trim()
  if (!raw) {return null}
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length === 0) {return null}
  const supportedSet = new Set(SUPPORTED_MAINNET_CHAIN_IDS_ORDER.map((id) => String(id)))
  const seen = new Set<number>()
  const result: ChainId[] = []
  for (const part of parts) {
    const num = parseInt(part, 10)
    if (Number.isNaN(num) || num <= 0 || !supportedSet.has(String(num)) || seen.has(num)) {continue}
    const chain = mapTradingApiChainIdToGraphqlChain(num)
    if (!chain || isTestnetChain(chain)) {continue}
    seen.add(num)
    result.push(num as ChainId)
  }
  return result.length > 0 ? result : null
}

/**
 * Get configured cross-chain bridging chain IDs.
 * 与前端主网 SUPPORTED_CHAIN_IDS 必须一致：无 env 时使用 @laotl5342/sdk-core 的规范顺序。
 *
 * 1. 若设置环境变量 CONFIGURED_SUBGRAPH_CHAIN_IDS（逗号分隔 chainId），则使用该列表（生产可覆盖，已去重）。
 * 2. 否则：使用 @laotl5342/sdk-core SUPPORTED_MAINNET_CHAIN_IDS_ORDER，与前端主网顺序一致。
 */
function getConfiguredCrossChainBridgingChainIds(): ChainId[] {
  const fromEnv = getConfiguredSubgraphChainIdsFromEnv()
  if (fromEnv != null && fromEnv.length > 0) {
    getLogger().info('Using CONFIGURED_SUBGRAPH_CHAIN_IDS from env (order preserved)', {
      count: fromEnv.length,
      chainIds: fromEnv.map((id) => String(Number(id))),
    })
    return fromEnv
  }
  return Array.from(SUPPORTED_MAINNET_CHAIN_IDS_ORDER) as ChainId[]
}

// ✅ 直接从统一数据源获取链列表（同步）；返回 ChainId[]，无链时为空数组（与 rpc.ts 一致）
export const DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS: ChainId[] = getConfiguredCrossChainBridgingChainIds()

// Log the configured chains for debugging
getLogger().debug('Configured cross-chain bridging chains', {
  count: DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS.length,
  chains: DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS.map(id => `${id}`),
})

/**
 * Default configured subgraph chains (matching DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS)
 * These must match the ChainId array above for proper ChainId <-> Chain mapping
 *
 * IMPORTANT:
 * 1. All Chain enum values MUST exist in server/src/types/graphql.ts Chain enum
 * 2. The order and count must exactly match DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS
 * 3. Each Chain at index i must correspond to the ChainId at index i in CHAIN_TO_CHAIN_ID mapping
 *
 * ✅ 根据 DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS 自动生成对应的 Chain 数组
 * 这样可以确保 ChainId 和 Chain 数组始终保持一致
 */
function mapConfiguredChainIdsToChains(chainIds: ChainId[]): Chain[] {
  return chainIds.map((chainId) => {
    const chain = mapTradingApiChainIdToGraphqlChain(chainId)
    if (!chain) {
      const chainIdNumber = Number(chainId)
      throw new Error(`No Chain found for ChainId ${chainIdNumber}`)
    }
    return chain
  })
}

function getDefaultConfiguredSubgraphChains(): Chain[] {
  return mapConfiguredChainIdsToChains(DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS)
}

export const DEFAULT_CONFIGURED_SUBGRAPH_CHAINS: Chain[] = getDefaultConfiguredSubgraphChains()

/**
 * 集中校验：configuredSubgraphChainIds 与 configuredSubgraphChains 长度一致且一一对应
 */
export function validateSwappableTokensConfig(chainIds: ChainId[], chains: Chain[]): void {
  if (chainIds.length !== chains.length) {
    throw new Error(
      `configuredSubgraphChainIds (${chainIds.length} items) and configuredSubgraphChains (${chains.length} items) must have the same length`
    )
  }
  for (let i = 0; i < chainIds.length; i++) {
    const chainId = chainIds[i]
    const chain = chains[i]
    const chainIdNumber = Number(chainId)
    if (!validateChainFromChainIdSafe(chainIdNumber)) {
      getLogger().warn(`ChainId ${chainIdNumber} at index ${i} is not recognized as a valid Chain by GraphQL validation.`)
    }
    const expectedChainId = mapGraphqlChainToTradingApiChainId(chain)
    if (expectedChainId === null) {
      throw new Error(`Chain ${chain} at index ${i} is not found in Trading API mapping.`)
    }
    if (expectedChainId !== chainId) {
      throw new Error(
        `ChainId/Chain mismatch at index ${i}: ChainId ${chainId} does not match Chain ${chain} (expected ChainId ${expectedChainId})`
      )
    }
  }
}

// 模块加载时执行一次校验
validateSwappableTokensConfig(DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS, DEFAULT_CONFIGURED_SUBGRAPH_CHAINS)

/**
 * Default chain ID to native currency mapping
 * ✅ 使用 chainAddresses 的 ALL_CHAIN_IDS（SUPPORTED_CHAIN_IDS + SUPPORTED_TESTNET_CHAIN_IDS），与前端 UniverseChainId 一致
 * 显式 ChainId[]，无链时为空数组（与 rpc.ts chainsToCheck 一致）
 */
export const DEFAULT_CHAIN_NATIVE_CURRENCY_MAP: Partial<Record<ChainId, SwappableTokensNativeCurrencyInfo>> = (() => {
  const map: Partial<Record<ChainId, SwappableTokensNativeCurrencyInfo>> = {}
  const chainsToFill: ChainId[] = [...ALL_CHAIN_IDS]

  for (const chainIdEnum of chainsToFill) {
    const chain = mapTradingApiChainIdToGraphqlChain(chainIdEnum)

    if (chain) {
      try {
        const nativeCurrencyInfo = getNativeCurrencyInfo(chain)
        map[chainIdEnum] = {
          symbol: nativeCurrencyInfo.symbol,
          name: nativeCurrencyInfo.name,
          decimals: nativeCurrencyInfo.decimals,
        }
      } catch (error) {
        getLogger().warn('Failed to get native currency info for chain', {
          chainId: chainIdEnum,
          chain,
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  return map
})()

/**
 * 获取包装原生代币地址（委托 chainAddresses，保持向后兼容）
 * @param chainId - Chain ID (backend format)
 * @returns Wrapped native token address
 */
export async function getWrappedNativeTokenAddress(chainId: ChainId): Promise<string> {
  const wrapped = getWrappedNativeTokenInfoForRoute(chainId as number)
  return wrapped.address ?? DEFAULT_NATIVE_ADDRESS
}

/**
 * 获取前端期望的原生代币地址（委托 chainAddresses）
 * @param chainId - Chain ID (backend format)
 * @returns Frontend native token address (e.g. DEFAULT_NATIVE_ADDRESS or Polygon 0x1010...)
 */
export function getFrontendNativeTokenAddress(chainId: ChainId): string {
  return getFrontendNativeAddressByChainId(chainId as number)
}

/**
 * 默认配置：仅链列表与原生货币映射；无 limit/cache（与前端未传参数一致）。
 */
export const DEFAULT_SWAPPABLE_TOKENS_CONFIG: SwappableTokensConfig = {
  configuredSubgraphChainIds: DEFAULT_CONFIGURED_SUBGRAPH_CHAIN_IDS,
  configuredSubgraphChains: DEFAULT_CONFIGURED_SUBGRAPH_CHAINS,
  chainNativeCurrencyMap: DEFAULT_CHAIN_NATIVE_CURRENCY_MAP,
}

/**
 * Load swappable tokens configuration（运行时从环境变量与链列表合并）
 * configuredSubgraphChainIds / configuredSubgraphChains 由 getConfiguredCrossChainBridgingChainIds() 决定（env 未设置则与前端主网 SUPPORTED_CHAIN_IDS 一致）。
 */
export function loadSwappableTokensConfig(): SwappableTokensConfig {
  const configuredSubgraphChainIds = getConfiguredCrossChainBridgingChainIds()
  const configuredSubgraphChains = mapConfiguredChainIdsToChains(configuredSubgraphChainIds)
  return {
    ...DEFAULT_SWAPPABLE_TOKENS_CONFIG,
    configuredSubgraphChainIds,
    configuredSubgraphChains,
  }
}

/**
 * Map backend chain ID to frontend chain ID
 *
 * 前端 sdk-core / UniverseChainId 与后端一致，均使用生产环境 chainId
 * （130 Unichain, 143 Monad, 480 Worldchain, 1868 Soneium, 196 X Layer, 1301 Unichain Sepolia, 324 ZkSync 等）。
 *
 * 因此，不需要进行 chainId 转换，直接返回后端的 chainId 即可。
 *
 * @param backendChainId - Backend internal chain ID (Trading API ChainId)
 * @returns Trading API ChainId (same as backendChainId, no conversion needed)
 *
 * @deprecated 此函数已废弃，Trading API 直接使用后端 chainId，无需转换
 * This function is deprecated, Trading API uses backend chainId directly, no conversion needed
 */
export function mapBackendChainIdToFrontendChainId(backendChainId: ChainId): ChainId {
  // ✅ Trading API 直接使用后端 chainId，无需转换
  // Trading API uses backend chainId directly, no conversion needed
  return backendChainId
}

/**
 * 返回用于 SwappableToken 响应的 chainId（createSwappableToken 统一由此替换 chainId）。
 * Trading API ChainId 枚举与后端 numeric chainId 一一对应（见 types/tradingApi.ts / tradingApiChainId）。
 */
export function getChainIdForSwappableTokenResponse(chainId: number): SwappableTokenChainId {
  return toTradingApiChainId(chainId)
}


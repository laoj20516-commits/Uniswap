/**
 * Trading API Utility Functions
 *
 * ✅ 根据前端 packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts 实现
 * Implemented based on frontend packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts
 *
 * This module provides utility functions for working with Trading API requests and responses,
 * including address conversion, chain ID validation, and quote type checking.
 *
 * 职责边界说明（和 quoteService.types.ts 对比）
 * - 本文件：面向「Trading API 集成层」
 *   - 使用 Trading API 的类型（Quote / QuoteResponse / ChainId / Routing 等）
 *   - 提供 DiscriminatedQuoteResponse、ChainId ↔ GraphQL Chain 映射、NetworkLayer 映射等工具
 *   - 被 routes/tradingApi/* 以及其他对接 Trading API 的代码调用
 * - quoteService.types.ts：面向「本地 Unified Routing quoteService 内部实现」
 *   - 定义 QuoteRequest、ClassicQuoteData、DutchOrderV3QuoteData、RoutingConfig 等内部类型
 *   - 只被 quoteService.ts / quoteService.orderUtils.ts / quoteService.routeUtils.ts 等内部模块使用
 *
 * 设计上，两者保持解耦：
 * - Trading API 相关类型、枚举、链映射逻辑留在 utils/tradingApi.ts + types/tradingApi.ts
 * - 本地 quote 引擎的内部模型留在 quoteService.types.ts
 * 这样可以避免循环依赖，并清晰区分「外部 API 适配层」与「内部路由/报价引擎」。
 */

import type { Maybe } from '../constants/chainAddresses.js'
import {
  getChainFromChainId,
  getNativeAddress,
  NATIVE_ADDRESS_FOR_TRADING_API,
} from '../constants/chainAddresses.js'
import { NetworkLayer } from '../types/chainInfo.types.js'
import {
  ChainId,
  Routing,
  TradeType,
  Quote,
  QuoteResponse,
  ClassicQuote,
  BridgeQuote,
  DutchQuoteV2,
  DutchQuoteV3,
  PriorityQuote,
} from '../types/tradingApi.js'
import { getChainInfoFromChainId } from '../services/chainInfoService.js'
import { getLogger } from './logger.js'

/** ChainId 或 number 转为 number，仅用于本文件内部 */
function toChainIdNumber(chainId: ChainId | number): number {
  return typeof chainId === 'number' ? chainId : (chainId as unknown as number)
}

// ============================================================================
// Type Definitions - Matching Frontend Types
// ============================================================================

/**
 * Discriminated Quote Response types matching frontend
 * ✅ 对应前端 DiscriminatedQuoteResponse 联合类型
 * Corresponds to frontend DiscriminatedQuoteResponse union type
 */
export type ClassicQuoteResponse = QuoteResponse & {
  quote: ClassicQuote
  routing: Routing.CLASSIC
}

export type DutchQuoteResponse = QuoteResponse & {
  quote: DutchQuoteV2
  routing: Routing.DUTCH_V2
}

export type DutchV3QuoteResponse = QuoteResponse & {
  quote: DutchQuoteV3
  routing: Routing.DUTCH_V3
}

export type PriorityQuoteResponse = QuoteResponse & {
  quote: PriorityQuote
  routing: Routing.PRIORITY
}

export type BridgeQuoteResponse = QuoteResponse & {
  quote: BridgeQuote
  routing: Routing.BRIDGE
}

/**
 * Discriminated Quote Response - union type matching frontend
 * ✅ 完全匹配前端 DiscriminatedQuoteResponse 类型
 * Fully matches frontend DiscriminatedQuoteResponse type
 */
export type DiscriminatedQuoteResponse =
  | ClassicQuoteResponse
  | DutchQuoteResponse
  | DutchV3QuoteResponse
  | PriorityQuoteResponse
  | BridgeQuoteResponse

// ============================================================================
// Constants
// ============================================================================

/** Re-export from chainAddresses (single source of truth). 0x0000... = 原生货币，后端返回时带 market.price；USDC/USDT/DAI 在 unifiedDataSource 中带 market。 */
export { NATIVE_ADDRESS_FOR_TRADING_API }

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Currency interface matching frontend Currency from @uniswap/sdk-core
 * ✅ 对应前端 Currency 类型（简化版本，包含核心字段）
 * Corresponds to frontend Currency type (simplified version with core fields)
 */
export interface Currency {
  /** Token contract address (or NATIVE_ADDRESS_FOR_TRADING_API for native tokens) */
  address: string
  /** Chain ID */
  chainId: number
  /** Token decimals */
  decimals: number
  /** Token symbol */
  symbol: string
  /** Whether this is a native token */
  isNative: boolean
  /** Wrapped token (for native tokens, this is the wrapped version) */
  wrapped?: {
    address: string
    chainId: number
    decimals: number
    symbol: string
  }
}

/**
 * Arguments for transforming Trading API response to Trade object
 * ✅ 完全匹配前端 TradingApiResponseToTradeArgs 接口
 * Fully matches frontend TradingApiResponseToTradeArgs interface
 *
 * @see packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts
 */
export interface TradingApiResponseToTradeArgs {
  /** Input currency (from @uniswap/sdk-core Currency type) */
  currencyIn: Currency
  /** Output currency (from @uniswap/sdk-core Currency type) */
  currencyOut: Currency
  /** Trade type (EXACT_INPUT or EXACT_OUTPUT) */
  tradeType: TradeType
  /** Transaction deadline (Unix timestamp in seconds) */
  deadline: number | undefined
  /** Discriminated quote response (union type based on routing) */
  data: DiscriminatedQuoteResponse | undefined
}

// ============================================================================
// Address Conversion Functions
// ============================================================================

/**
 * Convert a token address from chain format to Trading API format
 * ✅ 对应前端 getTokenAddressFromChainForTradingApi 函数
 * Corresponds to frontend getTokenAddressFromChainForTradingApi function
 *
 * For native currencies, maps to NATIVE_ADDRESS_FOR_TRADING_API (0x0000...)
 *
 * @param address - Token address in chain format
 * @param chainId - Chain ID (ChainId enum)
 * @returns Token address in Trading API format
 */
export function getTokenAddressFromChainForTradingApi(address: string, chainId: ChainId | number): string {
  try {
    const chainIdNumber = toChainIdNumber(chainId)
    const chainInfo = getChainInfoFromChainId(chainIdNumber)
    if (!chainInfo) {
      getLogger().debug('Chain info not found for chainId, returning address as-is', { chainId, address })
      return address
    }

    // ✅ 检查是否是原生代币地址（前端格式：DEFAULT_NATIVE_ADDRESS 或链特定地址）
    // Check if it's a native token address (frontend format: DEFAULT_NATIVE_ADDRESS or chain-specific address)
    const nativeAddress = chainInfo.nativeCurrency?.address
    if (nativeAddress && address.toLowerCase() === nativeAddress.toLowerCase()) {
      return NATIVE_ADDRESS_FOR_TRADING_API
    }

    return address
  } catch (error) {
    getLogger().debug('Error converting address for Trading API, returning as-is', {
      chainId,
      address,
      error: error instanceof Error ? error.message : String(error),
    })
    return address
  }
}

/**
 * Get token address for API request
 * ✅ 对应前端 getTokenAddressForApi 函数
 * Corresponds to frontend getTokenAddressForApi function
 *
 * @param currency - Currency object with address and isNative flag
 * @returns Token address in Trading API format, or undefined if currency is null
 */
export function getTokenAddressForApi(currency: {
  address?: string
  isNative?: boolean
} | null | undefined): string | undefined {
  if (!currency) {
    return undefined
  }
  return currency.isNative ? NATIVE_ADDRESS_FOR_TRADING_API : currency.address
}

// ============================================================================
// Chain ID Validation Functions
// ============================================================================

/**
 * Supported Trading API chain IDs
 * ✅ 从 Trading API ChainId 枚举中提取所有支持的链 ID
 * Extract all supported chain IDs from Trading API ChainId enum
 */
/**
 * Check if a chain ID is supported by Trading API
 * ✅ 对应前端 isTradingApiSupportedChainId 函数
 * Corresponds to frontend isTradingApiSupportedChainId function
 *
 * @param chainId - Chain ID to check (ChainId enum or number)
 * @returns true if chain ID is supported by Trading API
 */
export function isTradingApiSupportedChainId(chainId?: ChainId | number): boolean {
  if (!chainId) {
    return false
  }
  const chain = getChainFromChainId(toChainIdNumber(chainId))
  return chain != null
}

/**
 * Convert chain ID to Trading API supported ChainId
 * ✅ 对应前端 toTradingApiSupportedChainId 函数
 * Corresponds to frontend toTradingApiSupportedChainId function
 *
 * @param chainId - Chain ID to convert (ChainId enum or number)
 * @returns Trading API ChainId enum value, or undefined if not supported
 */
export function toTradingApiSupportedChainId(chainId: ChainId | number | undefined): ChainId | undefined {
  if (!chainId || !isTradingApiSupportedChainId(chainId)) {
    return undefined
  }
  return toChainIdNumber(chainId) as ChainId
}

// ============================================================================
// Chain 映射（统一从 chainAddresses 导入，交易不单独维护 mapping 文件）
// ============================================================================
export {
  mapTradingApiChainIdToGraphqlChain,
  mapGraphqlChainToTradingApiChainId,
  mapBackendChainIdToFrontendChainId,
} from '../constants/chainAddresses.js'

// ============================================================================
// Chain Name to ChainId Mapping
// ============================================================================

/**
 * Mapping from chain name (lowercase string) to Trading API ChainId.
 *
 * 🎯 链名称到 ChainId 的映射（用于从 URL 或字符串中提取链信息）
 * Chain name to ChainId mapping (for extracting chain info from URLs or strings)
 *
 * ✅ 支持所有 Trading API 支持的链
 * Supports all chains supported by Trading API
 *
 * 注意：链名称使用小写，例如 'ethereum', 'polygon', 'arbitrum'
 * Note: Chain names are lowercase, e.g., 'ethereum', 'polygon', 'arbitrum'
 */
const CHAIN_NAME_TO_CHAIN_ID: Record<string, ChainId> = Object.freeze({
  'ethereum': ChainId._1,
  'optimism': ChainId._10,
  'bsc': ChainId._56,
  'binance': ChainId._56, // Alias for BSC
  'unichain': ChainId._130,
  'polygon': ChainId._137,
  'zksync': ChainId._324,
  'worldchain': ChainId._480,
  'soneium': ChainId._1868,
  'arbitrum': ChainId._42161,
  'celo': ChainId._42220,
  'avalanche': ChainId._43114,
  'base': ChainId._8453,
  'blast': ChainId._81457,
  'solana': ChainId._101,
  'zora': ChainId._7777777,
}) as Record<string, ChainId>

/**
 * Get ChainId from chain name (case-insensitive).
 *
 * ✅ 从链名称（字符串）获取对应的 ChainId
 * Get ChainId from chain name (string)
 *
 * @param chainName - Chain name (e.g., 'ethereum', 'polygon', 'arbitrum')
 * @returns Trading API ChainId enum value, or undefined if chain name is not supported
 *
 * @example
 * ```typescript
 * const chainId = getChainIdFromChainName('ethereum') // ChainId._1
 * const chainId = getChainIdFromChainName('polygon') // ChainId._137
 * const chainId = getChainIdFromChainName('unknown') // undefined
 * ```
 */
export function getChainIdFromChainName(chainName: Maybe<string>): ChainId | undefined {
  if (!chainName) {
    return undefined
  }
  const lowerName = chainName.toLowerCase()
  return CHAIN_NAME_TO_CHAIN_ID[lowerName]
}

// ============================================================================
// Network Layer Helpers (L1 / L2 for Trading API ChainId)
// ============================================================================

/**
 * Mapping from Trading API ChainId to network layer (L1 / L2).
 *
 * 🎯 区分每条链是 L1 还是 L2，方便在日志、监控或后续逻辑中使用。
 *
 * 只给有明确定义的链标注 L1 / L2；其余特殊 / 预留 ChainId 返回 null。
 * ✅ 直接使用 ChainId 枚举值，避免循环依赖
 * Directly use ChainId enum values to avoid circular dependency
 */
const TRADING_API_CHAIN_ID_TO_NETWORK_LAYER: Partial<Record<number, NetworkLayer>> = Object.freeze({
  // L1 mainnets (sorted by chainId)
  [ChainId._1]: NetworkLayer.L1, // Ethereum Mainnet
  [ChainId._56]: NetworkLayer.L1, // BNB Chain
  [ChainId._137]: NetworkLayer.L1, // Polygon
  [ChainId._42220]: NetworkLayer.L1, // Celo
  [ChainId._43114]: NetworkLayer.L1, // Avalanche

  // L1 testnets (sorted by chainId)
  // ✅ 注意：ChainId._5 和 ChainId._421614 已从前端 ChainId 枚举中移除，使用数字字面量
  // Note: ChainId._5 and ChainId._421614 have been removed from frontend ChainId enum, using numeric literals
  [5]: NetworkLayer.L1, // Ethereum Goerli testnet (ChainId._5 removed from frontend enum)
  [ChainId._196]: NetworkLayer.L2, // UnichainSepolia / AstrochainSepolia（与 chainInfo 一致）
  [ChainId._1301]: NetworkLayer.L1, // Monad Testnet
  [ChainId._11155111]: NetworkLayer.L1, // Ethereum Sepolia

  // L2 mainnets (sorted by chainId)
  [ChainId._10]: NetworkLayer.L2, // Optimism
  [ChainId._130]: NetworkLayer.L2, // Unichain
  [ChainId._324]: NetworkLayer.L2, // zkSync Era
  [ChainId._42161]: NetworkLayer.L2, // Arbitrum One
  [ChainId._8453]: NetworkLayer.L2, // Base
  [ChainId._81457]: NetworkLayer.L2, // Blast
  [ChainId._1868]: NetworkLayer.L2, // Soneium
  [ChainId._480]: NetworkLayer.L2, // World Chain
  [ChainId._7777777]: NetworkLayer.L2, // Zora
  [ChainId._101]: NetworkLayer.L2, // Solana（与 chainInfo[Solana].networkLayer 一致）

  // L2 testnets (sorted by chainId)
  [ChainId._84532]: NetworkLayer.L2, // Base Sepolia (L2 testnet)
  [421614]: NetworkLayer.L2, // Arbitrum Sepolia (L2 testnet) (ChainId._421614 removed from frontend enum)

  // Special / virtual / reserved ChainIds (no clear L1/L2 semantics in this backend)
  // 这些 ChainId 在当前后端中不参与正常链路，只做占位或桥接用途，因此不分配 NetworkLayer。
  // - 143: Wormhole 虚拟链（桥接代币专用）
}) as Partial<Record<number, NetworkLayer>>

/**
 * Get network layer (L1 / L2) for a given Trading API ChainId.
 *
 * @param chainId - Trading API ChainId（数字或枚举值）
 * @returns NetworkLayer.L1 / NetworkLayer.L2，如果当前后端未定义则返回 null
 */
export function getNetworkLayerForTradingApiChainId(chainId: ChainId | number): NetworkLayer | null {
  const chainIdNumber = toChainIdNumber(chainId)
  const mapped = TRADING_API_CHAIN_ID_TO_NETWORK_LAYER[chainIdNumber]
  return mapped ?? null
}

// ============================================================================
// Quote Type Checking Functions
// ============================================================================

/**
 * Check if a quote is a Classic quote
 * ✅ 对应前端 isClassicQuote 函数
 * Corresponds to frontend isClassicQuote function
 *
 * Classic quote is a non-UniswapX quote. The `route` field doesn't exist on UniswapX quote response,
 * so it can be used as a custom type guard.
 *
 * @param quote - Quote to check
 * @returns true if quote is a ClassicQuote
 */
export function isClassicQuote(quote?: Quote): quote is ClassicQuote {
  if (!quote) {
    return false
  }
  // ✅ Classic quote has 'route' field, UniswapX quotes don't
  // Classic quote has 'route' field, UniswapX quotes don't
  return 'route' in quote
}

/**
 * Get Classic quote from QuoteResponse
 * ✅ 对应前端 getClassicQuoteFromResponse 函数
 * Corresponds to frontend getClassicQuoteFromResponse function
 *
 * @param quoteResponse - QuoteResponse to extract Classic quote from
 * @returns ClassicQuote if present, undefined otherwise
 */
export function getClassicQuoteFromResponse(quoteResponse?: QuoteResponse): ClassicQuote | undefined {
  return isClassicQuote(quoteResponse?.quote) ? quoteResponse.quote : undefined
}

/**
 * Get Bridge quote from QuoteResponse
 * ✅ 对应前端 getBridgeQuoteFromResponse 函数
 * Corresponds to frontend getBridgeQuoteFromResponse function
 *
 * @param quoteResponse - QuoteResponse to extract Bridge quote from
 * @returns BridgeQuote if routing is BRIDGE, undefined otherwise
 */
export function getBridgeQuoteFromResponse(quoteResponse?: QuoteResponse): BridgeQuote | undefined {
  return quoteResponse?.routing === Routing.BRIDGE ? quoteResponse.quote : undefined
}

// ============================================================================
// Address Validation Functions
// ============================================================================

/**
 * Check if an address is the native address for Trading API or the chain-specific native (getNativeAddress(chain)).
 * ✅ 检查地址是否是原生代币：0x0000 或该链解析后的原生地址（与 chainInfo.nativeCurrency 一致）
 *
 * @param address - Address to check
 * @param chainId - Optional chain ID; when provided, also returns true for getNativeAddress(chain)
 */
export function isNativeAddressForTradingApi(address: Maybe<string>, chainId?: number): boolean {
  if (!address) {return false}
  const lower = address.toLowerCase()
  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {return true}
  if (chainId != null) {
    const chain = getChainFromChainId(chainId)
    if (chain && lower === getNativeAddress(chain).toLowerCase()) {return true}
  }
  return false
}

/**
 * Check if an address matches a native token address for a given chain
 * ✅ 检查地址是否匹配指定链的原生代币地址
 * Check if address matches native token address for a given chain
 *
 * @param address - Address to check
 * @param chainId - Chain ID
 * @returns true if address matches native token address for the chain
 */
export function isNativeTokenAddressForChain(address: string, chainId: ChainId | number): boolean {
  try {
    const chainIdNumber = toChainIdNumber(chainId)
    const chainInfo = getChainInfoFromChainId(chainIdNumber)
    if (!chainInfo?.nativeCurrency?.address) {
      return false
    }

    const nativeAddress = chainInfo.nativeCurrency.address
    return address.toLowerCase() === nativeAddress.toLowerCase()
  } catch (error) {
    getLogger().debug('Error checking native token address for chain', {
      chainId,
      address,
      error: error instanceof Error ? error.message : String(error),
    })
    return false
  }
}

// All exports are already declared above with export keyword
// No need for additional export block


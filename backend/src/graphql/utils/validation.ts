/**
 * Data Validation Utilities
 *
 * Provides validation functions for GraphQL inputs including addresses, chains, and other data types.
 * All validation functions throw descriptive errors that can be caught and logged appropriately.
 *
 * Also includes native token address utilities for handling conversion between different native token
 * address formats (frontend format, backend format, wrapped tokens, etc.)
 *
 * @module utils/validation
 * @since v1.0.0
 *
 * ## Structure
 * 1. **Imports & Dependencies** - External dependencies
 * 2. **Type Definitions** - TypeScript interfaces for validation results
 * 3. **Re-exports / Lazy Imports / Constants** - From chainAddresses, Solana lazy load, SUPPORTED_CHAINS_FOR_LOCAL_DATA
 * 4. **Native Token Utilities** - Native token address handling and conversion
 * 5. **Stablecoin Utilities** - Stablecoin address mapping and validation (isStablecoinAddress, getStablecoinAddress)
 * 6. **Address Validation** - Address format validation (EVM & Solana), V4 poolId (bytes32, 66/64 chars)
 * 7. **Chain Validation** - Chain enum validation (normalizeChain, validateChain, validateChainFromChainId)
 * 8. **General Validation** - Pagination, timestamps, numeric values, etc.
 * 9. **Advanced Address Utilities** - Batch processing, comparison, filtering (normalizeAddressForCache, etc.)
 * 10. **Unified Address Validator** - AddressValidator interface and implementation
 *
 * ## Key Features
 * - ✅ V4 poolId validation (0x + 64 or 62 hex → normalized bytes32)
 * - ✅ Complete native token support (all chains, all formats)
 * - ✅ Stablecoin symbol to address mapping
 * - ✅ Batch processing utilities
 * - ✅ Address comparison and deduplication
 * - ✅ Cache-friendly normalization
 * - ✅ Type-safe validation results
 * - ✅ Solana address support (case-sensitive)
 * - ✅ Comprehensive error handling
 */

// ============================================================================
// Imports & Dependencies
// ============================================================================

import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import { getLogger } from '../../utils/logger.js'
import { getChainId, isTestnetChain, isValidChainId } from '../client.js'
import { isSporeTokenGlobalId } from './sporeTokenId.js'
// ✅ 导入 chainInfo 类型和函数，确保使用统一的链信息接口
import type {
  NativeCurrencyInfo,
  UniverseChainInfo,
  WrappedNativeCurrencyInfo,
} from '../../types/chainInfo.types.js'
import {
  getBackendChainInfo,
  getBackendChainInfoFromChainId,
  getNativeCurrencyInfo,
  getWrappedNativeCurrencyInfo,
} from '../../types/chainInfo.types.js'
// ✅ 从统一的常量文件导入地址定义，避免硬编码重复；需要整条链信息时使用 getChainAddressInfo(chain) 与 SDK types 一致
import type {
  ChainAddressInfo,
  Maybe,
  Nullable,
  Weth9TokenInfo,
} from '../../constants/chainAddresses.js'
import {
  BACKEND_KNOWN_CHAIN_IDS,
  DEFAULT_NATIVE_ADDRESS,
  getChainAddressInfo,
  getChainFromChainId,
  getErc20AddressByChain,
  getFrontendNativeAddressByChainId,
  getNativeAddress,
  getStablecoinAddressByChain,
  getWeth9ForChainId,
  getWrappedNativeAddressByChain,
  getWrappedNativeAddressByChainId,
  getWrappedNativeTokenInfoForRoute,
  isNativePlaceholder,
  isUnknownTokenSymbol,
  mapAddressToChainByNetworkLayer,
  mapNativePlaceholderToAddress,
  NATIVE_ADDRESS_FOR_TRADING_API,
  NATIVE_ADDRESSES,
  NATIVE_CHAIN_ID,
  NATIVE_TOKEN_PLACEHOLDER,
  nativeCurrencyEquals,
  NativeCurrencyName,
  SOLANA_WRAPPED_SOL_ADDRESS,
  STABLECOIN_ADDRESSES,
  SUPPORTED_CHAINS_FOR_LOCAL_DATA,
  tokenEquals,
  tokenSortsBefore,
  UNISWAP_DELEGATION_ADDRESS,
  UNKNOWN_TOKEN_SYMBOL,
  VALID_CHAINS,
  WRAPPED_NATIVE_CURRENCY_ADDRESSES,
} from '../../constants/chainAddresses.js'
import { TokenKey } from '../../constants/tokenKeys.js'
import { REASONABLE_UNIX_TIMESTAMP_BOUNDS } from '../../services/time-helpers/index.js'
import { validateEVMAddress, validateTokenAddress } from '../../utils/tokenValidation.js'
import type { GraphQLContext } from '../server.js'
// ============================================================================
// Type Definitions
// ============================================================================

/**
 * Validation Error class for better error handling
 */
export class ValidationError extends Error {
  constructor(public field: string, public value: unknown, public reason: string) {
    super(`Validation failed for ${field}: ${reason}`)
    this.name = ERROR_NAME_VALIDATION_ERROR
  }
}

/** Canonical error.name values used in ErrorContext and instanceof checks. */
export const ERROR_NAME_VALIDATION_ERROR = 'ValidationError' as const
export const ERROR_NAME_UNKNOWN_ERROR = 'Error' as const

/**
 * error name
 */
export type ErrorName =
  | typeof ERROR_NAME_VALIDATION_ERROR
  | typeof ERROR_NAME_UNKNOWN_ERROR
  | string
  | null

/**
 * error type
 * Error: Error object
 * string: string
 * unknown: unknown
 * ValidationError: ValidationError class
 */
export type ErrorType =
  | 'Error'
  | 'string'
  | 'unknown'
  | 'ValidationError'
  | typeof ValidationError
  | typeof Error

export interface ErrorContext extends Record<string, unknown> {
  /**
   * error name
   */
  errorName: ErrorName
  /**
   * error type
   */
  errorType: ErrorType

  /**
   * message
   */
  message: string

  /**
   * stack
   */
  stack?: string

  /**
   * validationError
   */
  validationError?: boolean

  /**
   * original
   */
  original?: string

  /**
   * operation - GraphQL operation name (e.g., 'Token.project', 'Token.market')
   */
  operation?: string

  /**
   * operationName - GraphQL query operation name from request
   */
  operationName?: string

  /**
   * variables - GraphQL query variables from request
   */
  variables?: Record<string, unknown>

  /**
   * queryType - Type of query (e.g., 'swaps', 'mints', 'burns')
   */
  queryType?: string

  /**
   * timestamp
   */
  timestamp?: string

  /**
   * requestId
   */
  requestId?: string

  /**
   * chain
   */
  chain?: Chain | string

  /**
   * userId
   */
  userId?: string

  /**
   * ipAddress
   */
  ipAddress?: string

  /**
   * featureFlags
   */
  featureFlags?: Record<string, boolean> | string[]

  /**
   * body - Request body
   */
  body?: Record<string, unknown>

  /**
   * graphQLContextData - GraphQL context data from request
   */
  graphQLContextData?: Record<string, unknown>

  /**
   * errorGraphQLContext - Error GraphQL context from request，includes graphQLContextData and other GraphQL context data
   */
  errorGraphQLContext?: ErrorContext &
    Omit<
      GraphQLContext,
      | 'errorGraphQLContext'
      | 'graphQLContextData'
      | 'cacheDataSource'
      | 'body'
      | 'errorContext'
      | 'errorGraphQLContext'
      | 'userId'
      | 'ipAddress'
      | 'featureFlags'
      | 'requestId'
      | 'chain'
      | 'userId'
      | 'ipAddress'
      | 'featureFlags'
      | 'requestId'
      | 'chain'
      | 'shouldLogDebug'
      | 'unifiedDataSourceStructure'
      | 'tokenIndex'
    > & {
      graphQLContextData: Record<string, unknown>
    }
}

/**
 * Address normalization result
 */
export interface AddressNormalizationResult {
  /** Error context */
  errorContext?: ErrorContext
  /** Normalized address */
  address: string
  /** Whether the address is a native token */
  isNative: boolean
  /** Whether the address is a stablecoin */
  isStablecoin: boolean
  /** Original input */
  original: Maybe<string>
}

/**
 * Address validation result
 */
export interface AddressValidationResult {
  /** Error context */
  errorContext?: ErrorContext
  /** Whether the address is valid */
  isValid: boolean
  /** Normalized address (if valid) */
  normalized?: string
  /** Error message (if invalid) */
  error?: string
}

/**
 * Contract validation result
 * Uses ContractInput to maintain consistency with GraphQL schema
 */
export interface ContractValidationResult {
  /** Index in the original array */
  index: number
  /** Whether the contract is valid */
  isValid: boolean
  /** Validated contract (if valid) - matches GraphQL ContractInput schema */
  contract?: ContractInput
  /** Error message (if invalid) */
  error?: string
  /** Error context */
  errorContext?: ErrorContext
}

// ============================================================================
// Re-exports
// ============================================================================

/**
 * Re-export constants and functions from chainAddresses for convenience
 * These are commonly used throughout the codebase.
 * 需要整条链信息时使用 getChainAddressInfo(chain)，与 packages/sdk-core entities/types 一致。
 */
export {
  getChainAddressInfo,
  getErc20AddressByChain,
  getNativeAddress,
  getStablecoinAddressByChain,
  getWeth9ForChainId,
  getWrappedNativeTokenInfoForRoute,
  isNativePlaceholder,
  isUnknownTokenSymbol,
  mapNativePlaceholderToAddress,
  NATIVE_CHAIN_ID,
  NATIVE_TOKEN_PLACEHOLDER,
  nativeCurrencyEquals,
  STABLECOIN_ADDRESSES,
  tokenEquals,
  tokenSortsBefore,
  UNISWAP_DELEGATION_ADDRESS,
  UNKNOWN_TOKEN_SYMBOL,
}
export type { ChainAddressInfo, Weth9TokenInfo }

// ============================================================================
// Lazy Imports (for circular dependency avoidance)
// ============================================================================

// ============================================================================
// Constants (from chainAddresses)
// ============================================================================

/**
 * Supported chains for local data (from chainAddresses; re-exported for backward compatibility).
 * These chains have local data available and support Uniswap pools; derived from SUPPORTED_CHAIN_IDS, excluding Solana.
 */
export { SUPPORTED_CHAINS_FOR_LOCAL_DATA }

// ============================================================================
// Native Token Address Utilities
// ============================================================================

/**
 * Check if an address represents a native token
 * Supports both EVM chains (0x... addresses) and Solana (Base58 addresses)
 */
export function isNativeTokenAddress(address: Maybe<string>, chain?: Chain): boolean {
  if (!address) {
    return false
  }

  // For Solana chain, check if it's wrapped SOL (native SOL representation)
  if (chain === ChainEnum.Solana) {
    // Solana native token is represented by wrapped SOL address
    return (
      address === SOLANA_WRAPPED_SOL_ADDRESS ||
      address.toLowerCase() === SOLANA_WRAPPED_SOL_ADDRESS.toLowerCase()
    )
  }

  // For EVM chains, check standard native token addresses
  // ✅ Use isNativePlaceholder for consistent NATIVE placeholder checking
  if (isNativePlaceholder(address)) {
    return true
  }

  // ✅ 原生资产符号（如 'ETH'、'MATIC'、'BNB'）在对应链上视为原生
  // Native asset symbols (e.g. 'ETH', 'MATIC', 'BNB') are treated as native on the matching chain
  if (chain && isNativeAssetSymbol(address) && nativeAssetSymbolToAddress(chain, address)) {
    return true
  }

  const lower = address.toLowerCase()

  // ✅ 检查是否是 Trading API 使用的原生代币地址格式（0x0000...）
  // Check if it's the native token address format used by Trading API (0x0000...)
  // 前端 Trading API 使用 0x0000... 作为原生代币地址，需要识别并转换为前端格式
  // Frontend Trading API uses 0x0000... as native token address, need to recognize and convert to frontend format
  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return true
  }

  // ✅ 使用 getNativeAddress 获取链特定的原生代币地址（与前端 getNativeAddress(chainId) 一致）
  // Use getNativeAddress to get chain-specific native token address
  // 使用链特定的地址检查（更通用，支持所有链）
  // ✅ 只使用前端格式（DEFAULT_NATIVE_ADDRESS），与前端保持一致
  // Only use frontend format (DEFAULT_NATIVE_ADDRESS), consistent with frontend
  const chainSpecificAddress = chain ? getNativeAddress(chain) : null
  return (
    lower === DEFAULT_NATIVE_ADDRESS.toLowerCase() || // DEFAULT_NATIVE_ADDRESS (frontend format - 与前端一致)
    // ✅ 使用函数获取链特定的地址，而不是直接访问常量
    // Use function to get chain-specific address instead of directly accessing constants
    (chainSpecificAddress && lower === chainSpecificAddress.toLowerCase()) ||
    // Also check Solana wrapped SOL for cross-chain compatibility
    lower === SOLANA_WRAPPED_SOL_ADDRESS.toLowerCase() ||
    address === SOLANA_WRAPPED_SOL_ADDRESS
  )
}

/**
 * Get the backend internal native token address (0x0000...)
 * This is used for subgraph queries and internal processing
 */
export function getBackendNativeAddress(chain: Chain): string {
  return getNativeAddress(chain)
}

/**
 * Frontend / local JSON key for native token (UniverseChainInfo.nativeCurrency.address per chain).
 * Used by generateLocalFeeData.js and other scripts that must align fee/token keys with apps/web.
 */
export function getFrontendNativeAddress(chain: Chain): string {
  return getFrontendNativeAddressByChainId(getChainId(chain))
}

/**
 * Convert any native token address format to the frontend-expected format
 * Handles: "NATIVE", "native", "0x0000...", DEFAULT_NATIVE_ADDRESS, chain-specific addresses
 * For Solana, handles wrapped SOL address (So11111111111111111111111111111111111111112)
 *
 * This function uses mapNativePlaceholderToAddress to ensure accurate mapping
 * of NATIVE placeholder to chain-specific native token addresses.
 */
export function normalizeNativeAddress(chain: Chain, address: Maybe<string>): string {
  // ✅ Use mapNativePlaceholderToAddress for accurate NATIVE placeholder mapping
  // This ensures NATIVE is correctly mapped to chain-specific native addresses
  const mappedAddress = mapNativePlaceholderToAddress(address, chain)

  // For Solana, check if it's wrapped SOL (case-sensitive)
  if (chain === ChainEnum.Solana) {
    if (
      mappedAddress === SOLANA_WRAPPED_SOL_ADDRESS ||
      mappedAddress.toLowerCase() === SOLANA_WRAPPED_SOL_ADDRESS.toLowerCase()
    ) {
      return SOLANA_WRAPPED_SOL_ADDRESS
    }
    // Not a native token, return as-is (Solana addresses are case-sensitive)
    return mappedAddress
  }

  // For EVM chains, use lowercase comparison
  const lower = mappedAddress.toLowerCase()

  // ✅ 检查是否是 Trading API 使用的原生代币地址格式（0x0000...）
  // Check if it's the native token address format used by Trading API (0x0000...)
  // 前端 Trading API 使用 0x0000... 作为原生代币地址，需要转换为前端格式（DEFAULT_NATIVE_ADDRESS）
  // Frontend Trading API uses 0x0000... as native token address, need to convert to frontend format (DEFAULT_NATIVE_ADDRESS)
  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    // ✅ 转换为前端格式（DEFAULT_NATIVE_ADDRESS）
    // Convert to frontend format (DEFAULT_NATIVE_ADDRESS)
    return getNativeAddress(chain ?? ChainEnum.Ethereum)
  }

  // If already in frontend format, return as-is
  if (lower === getNativeAddress(chain ?? ChainEnum.Ethereum).toLowerCase()) {
    return mappedAddress
  }

  // If it's any native token representation, convert to frontend format
  if (isNativePlaceholder(address)) {
    return mapNativePlaceholderToAddress(address, chain ?? ChainEnum.Ethereum)
  }

  // Not a native token, return as-is
  return mappedAddress
}

/**
 * Convert any native token address format to backend format (0x0000...)
 * Used for subgraph queries and internal processing
 * Note: For Solana, this still returns 0x0000... for compatibility, but Solana doesn't use subgraph
 */
export function toBackendNativeAddress(address: Maybe<string>, chain?: Chain): string {
  if (!address || isNativeTokenAddress(address, chain)) {
    return getNativeAddress(chain ?? ChainEnum.Ethereum)
  }
  return address
}

/**
 * Get all possible native token address formats for a given chain
 * Useful for searching local data that might use different formats
 *
 * ✅ 需要整条链信息时使用 getChainAddressInfo(chain)，与 packages/sdk-core entities/types 一致
 * ✅ 包含所有可能的本原生代币地址格式：
 * - NATIVE_TOKEN_PLACEHOLDER ("native", "NATIVE")
 * - ChainAddressInfo.nativeAddress / wrappedAddress（与 SDK ICurrency/IToken 一致）
 * - DEFAULT_NATIVE_ADDRESS，NATIVE_ADDRESS_FOR_TRADING_API (0x0000...)
 * - Wrapped native addresses (WETH, WMATIC, etc.)
 */
export function getNativeAddressVariants(chain: Chain): string[] {
  const addresses = new Set<string>()

  // Add all possible native token representations
  addresses.add(NATIVE_TOKEN_PLACEHOLDER)
  addresses.add(NATIVE_TOKEN_PLACEHOLDER.toLowerCase())
  addresses.add(DEFAULT_NATIVE_ADDRESS)
  addresses.add(NATIVE_ADDRESS_FOR_TRADING_API)
  addresses.add(NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase())

  // ✅ 需要整条链信息时用 getChainAddressInfo(chain)，与 SDK ChainAddressInfo 一致
  const chainInfo = getChainAddressInfo(chain)
  if (chainInfo) {
    addresses.add(chainInfo.nativeAddress)
    addresses.add(chainInfo.nativeAddress.toLowerCase())
    addresses.add(chainInfo.wrappedAddress)
    addresses.add(chainInfo.wrappedAddress.toLowerCase())
  } else {
    addresses.add(NATIVE_ADDRESSES[chain] ?? DEFAULT_NATIVE_ADDRESS)
    addresses.add(getNativeAddress(chain))
    const wrappedAddress = getWrappedNativeAddressByChain(chain)
    if (wrappedAddress) {
      addresses.add(wrappedAddress)
      addresses.add(wrappedAddress.toLowerCase())
    }
  }

  // For Solana, also add wrapped SOL address (case-sensitive for Solana)
  if (chain === ChainEnum.Solana) {
    addresses.add(SOLANA_WRAPPED_SOL_ADDRESS)
    return Array.from(addresses)
  }

  return Array.from(addresses).map((addr) => addr.toLowerCase())
}

/**
 * Get the wrapped native token address for a given chain
 * Used for fetching price data since native tokens don't have direct price feeds
 * Returns the wrapped token address (WETH, WMATIC, WAVAX, etc.) for EVM chains
 * Returns wrapped SOL address for Solana
 * Returns null if no wrapped token is available
 */
export function getWrappedNativeAddress(chain: Chain): string | null {
  // ✅ 使用 getWrappedNativeAddressByChain 函数，确保与前端定义完全匹配
  // Use getWrappedNativeAddressByChain function to ensure full match with frontend definitions
  // 注意：getWrappedNativeAddressByChain 总是返回一个值（有默认值），但这里保持返回 null 以保持向后兼容
  // Note: getWrappedNativeAddressByChain always returns a value (has default), but we return null here for backward compatibility
  const wrappedAddress = getWrappedNativeAddressByChain(chain)
  // 如果返回的是默认值且不在映射中，返回 null（保持向后兼容）
  // If returned value is default and not in mapping, return null (for backward compatibility)
  return WRAPPED_NATIVE_CURRENCY_ADDRESSES[chain] ? wrappedAddress : null
}

/**
 * Check if a chain is Solana
 * Solana uses a different address format (Base58) compared to EVM chains (hex)
 */
export function isSolanaChain(chain: Chain): boolean {
  return chain === ChainEnum.Solana
}

/**
 * Check if a chain is supported for local data queries
 * Excludes UNKNOWN_CHAIN and SOLANA (Solana doesn't use Uniswap pools)
 * This ensures we only query local data for chains that actually have data available
 */
export function isSupportedChainForLocalData(chain: Chain): boolean {
  return SUPPORTED_CHAINS_FOR_LOCAL_DATA.includes(chain)
}

/**
 * 是否可对链执行「Uniswap V3 子图是否滞后」检查。
 * Solana、UNKNOWN_CHAIN 无 V3 子图语义：`isV3SubgraphStale` 应返回 **null**（勿返回 true，以免前端将「不适用」当成「子图过期」）。
 */
export function isChainApplicableForV3SubgraphStaleness(chain: Chain): boolean {
  if (chain === ChainEnum.Solana || chain === ChainEnum.UnknownChain) {
    return false
  }
  return true
}

/**
 * Get the address to use for price fetching
 * For native tokens, returns the wrapped native address
 * For non-native tokens, returns the address as-is
 *
 * ✅ 使用 getWrappedNativeAddressByChain 确保总是返回一个地址（即使不在映射中也有默认值）
 * 这对于价格获取很重要，因为我们需要一个有效的地址来查询价格
 */
export function getPriceFetchAddress(chain: Chain, address: Maybe<string>): Nullable<string> {
  if (!address || isNativeTokenAddress(address, chain)) {
    // ✅ getWrappedNativeAddressByChain 总是返回一个值（有默认值），不需要 || null 检查
    return getWrappedNativeAddressByChain(chain)
  }
  return address
}

// ============================================================================
// Stablecoin Utilities
// ============================================================================

/**
 * Check if an address is a stablecoin address for a given chain
 * Uses STABLECOIN_ADDRESSES to check if the address matches any known stablecoin
 *
 * Supports: USDC, USDT, DAI, BUSD, USDB, cUSD
 *
 * @param address - The address to check
 * @param chain - The chain to check against
 * @returns True if the address is a known stablecoin address
 *
 * @example
 * ```typescript
 * isStablecoinAddress('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', ChainEnum.Ethereum) // Returns true (USDC)
 * isStablecoinAddress('0xdac17f958d2ee523a2206206994597c13d831ec7', ChainEnum.Ethereum) // Returns true (USDT)
 * isStablecoinAddress('0xe9e7cea3dedca5984780bafc599bd69add087d56', ChainEnum.Bnb) // Returns true (BUSD)
 * isStablecoinAddress('0x123...', ChainEnum.Ethereum) // Returns false
 * ```
 */
export function isStablecoinAddress(address: Maybe<string>, chain: Chain): boolean {
  if (!address) {
    return false
  }

  const chainStablecoins = STABLECOIN_ADDRESSES[chain]
  if (!chainStablecoins) {
    return false
  }

  const lowerAddress = address.toLowerCase()

  // ✅ 遍历所有稳定币地址（支持完整前端名称和简单符号）
  // Check all stablecoin addresses for this chain (supports both full frontend names and simple symbols)
  return Object.values(chainStablecoins).some(
    (stablecoinAddress) => stablecoinAddress && stablecoinAddress.toLowerCase() === lowerAddress,
  )
}

/**
 * Get stablecoin address by symbol for a given chain
 * This is a convenience wrapper around getStablecoinAddressByChain
 *
 * ✅ 支持完整前端名称和简单符号
 * Supports both full frontend names (e.g., 'USDC_ARBITRUM') and simple symbols (e.g., 'USDC')
 *
 * @param chain - Chain enum value
 * @param symbol - Stablecoin symbol (完整前端名称或简单符号，如 'USDC_ARBITRUM' 或 'USDC')
 * @returns Stablecoin address, or undefined if not found
 *
 * @example
 * ```typescript
 * // 使用简单符号（主网）
 * getStablecoinAddress(ChainEnum.Ethereum, 'USDC') // Returns '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
 *
 * // 使用完整前端名称（推荐）
 * getStablecoinAddress(ChainEnum.Arbitrum, 'USDC_ARBITRUM') // Returns '0xaf88d065e77c8cc2239327c5edb3a432268e5831'
 * getStablecoinAddress(ChainEnum.Bnb, 'BUSD_BSC') // Returns '0xe9e7cea3dedca5984780bafc599bd69add087d56'
 * getStablecoinAddress(ChainEnum.Blast, 'USDB_BLAST') // Returns '0x4300000000000000000000000000000000000003'
 * ```
 */
export function getStablecoinAddress(chain: Chain, symbol: string): string | undefined {
  return getStablecoinAddressByChain(chain, symbol)
}

/**
 * Native asset symbols used by Uniswap Routing API (Swap Router / Trading API).
 *
 * Must match the frontend type exactly:
 *   apps/web/src/state/routing/types.ts → enum SwapRouterNativeAssets { MATIC, BNB, AVAX, ETH, MON }
 *
 * Do NOT derive from NativeCurrencyName: the frontend only uses these 5 symbols for routing.
 * NativeCurrencyName includes CELO, XDAI, GLMR, etc. SOL 单独加入，供 GraphQL token(chain: SOLANA, address: "SOL") 与 Landing 展示。
 *
 * ✅ 与前端 SwapRouterNativeAssets 一致，另加 SOL（Solana 原生）供 token 查询与展示
 * ✅ 前端 Landing：apps/web/src/pages/Landing/components/cards/WebappCard.tsx 使用 address: 'ETH'（chainId: Mainnet）表示原生 ETH，本常量含 'ETH' 以便 isNativeAssetSymbol/normalizeToken/parseCurrency 识别
 */
export const SWAP_ROUTER_NATIVE_ASSET_SYMBOLS = [
  'ETH',
  'MATIC',
  'BNB',
  'AVAX',
  'MON',
  'SOL',
] as const

/**
 * Check if a string is a native asset symbol (used by Uniswap Routing API)
 *
 * ✅ 前端 Landing：apps/web/src/pages/Landing/components/cards/WebappCard.tsx 使用 address: 'ETH'（chainId: Mainnet）表示原生 ETH，本常量含 'ETH' 以便 isNativeAssetSymbol/normalizeToken/parseCurrency 识别
 * @param symbol - Symbol to check
 * @returns True if the symbol is a native asset symbol
 *
 * @example
 * ```typescript
 * isNativeAssetSymbol('ETH') // Returns true
 * isNativeAssetSymbol('MATIC') // Returns true
 * isNativeAssetSymbol('USDC') // Returns false
 * ```
 */
export function isNativeAssetSymbol(symbol: Maybe<string>): boolean {
  if (!symbol) {
    return false
  }
  return SWAP_ROUTER_NATIVE_ASSET_SYMBOLS.includes(
    symbol.toUpperCase() as (typeof SWAP_ROUTER_NATIVE_ASSET_SYMBOLS)[number],
  )
}

/**
 * Convert native asset symbol to native token address based on chain
 *
 * ✅ 前端 Landing：apps/web/src/pages/Landing/components/cards/WebappCard.tsx 使用 address: 'ETH'（chainId: Mainnet）表示原生 ETH，本常量含 'ETH' 以便 isNativeAssetSymbol/normalizeToken/parseCurrency 识别
 * Maps native asset symbols (ETH, MATIC, BNB, AVAX, MON, SOL) to the chain's native token address.
 *
 * @param chain - Chain enum value
 * @param symbol - Native asset symbol (ETH, MATIC, BNB, AVAX, MON, SOL)
 * @returns Native token address for the chain, or undefined if symbol doesn't match the chain
 *
 * @example
 * ```typescript
 * nativeAssetSymbolToAddress(ChainEnum.Ethereum, 'ETH') // Returns DEFAULT_NATIVE_ADDRESS
 * nativeAssetSymbolToAddress(ChainEnum.Polygon, 'MATIC') // Returns '0x0000000000000000000000000000000000001010'
 * nativeAssetSymbolToAddress(ChainEnum.Bnb, 'BNB') // Returns '0xb8c77482e45f1f44de1745f52c74426c631bdd52'
 * nativeAssetSymbolToAddress(ChainEnum.Avalanche, 'AVAX') // Returns DEFAULT_NATIVE_ADDRESS
 * nativeAssetSymbolToAddress(ChainEnum.Solana, 'SOL') // Returns getNativeAddress(Solana)
 * ```
 */
export function nativeAssetSymbolToAddress(chain: Chain, symbol: string): string | undefined {
  if (!symbol) {
    return undefined
  }

  const upperSymbol = symbol.toUpperCase()

  // Map symbol to chain (based on frontend SwapRouterNativeAssets logic + SOL for Solana)
  // All chains except BNB Chain and Polygon have ETH as native currency symbol
  const symbolToChainMap: Record<string, Chain[]> = {
    [NativeCurrencyName.ETHER]: [
      ChainEnum.Ethereum,
      ChainEnum.Arbitrum,
      ChainEnum.Optimism,
      ChainEnum.Base,
      ChainEnum.Blast,
      ChainEnum.Zora,
      ChainEnum.Zksync,
      ChainEnum.Worldchain,
      ChainEnum.Soneium,
      ChainEnum.Unichain,
      ChainEnum.XLayer,
      ChainEnum.Avalanche, // Avalanche also uses ETH symbol
      ChainEnum.EthereumGoerli,
      ChainEnum.EthereumSepolia,
      ChainEnum.ArbitrumSepolia,
      ChainEnum.BaseSepolia,
      ChainEnum.AstrochainSepolia,
    ],
    [NativeCurrencyName.MATIC]: [ChainEnum.Polygon],
    [NativeCurrencyName.BNB]: [ChainEnum.Bnb],
    [NativeCurrencyName.AVAX]: [ChainEnum.Avalanche], // Note: Avalanche can use both ETH and AVAX
    MON: [ChainEnum.Monad],
    [NativeCurrencyName.SOL]: [ChainEnum.Solana],
  }

  const allowedChains = symbolToChainMap[upperSymbol]
  if (!allowedChains || !allowedChains.includes(chain)) {
    return undefined
  }

  return getNativeAddress(chain)
}

/**
 * 规范化 token 用于缓存键：原生代币使用链专属地址（getNativeAddress(chain)），与解析后的查询参数一致，不做 0x0000 占位。
 * Normalize token for cache key: use chain-specific native address so route cache keys match resolved query params.
 *
 * 用于 route 缓存、quote:tokenInfo 等，同一链的原生用同一键（如 Mainnet 0xeee、Polygon 0x1010），精准查询。
 */
export function normalizeTokenForCacheKey(token: string, chainId: number): string {
  const chain = validateChainFromChainIdSafe(chainId, 'chainId')
  if (!chain) {
    return token.toLowerCase()
  }
  if (isNativeTokenAddress(token, chain)) {
    return getNativeAddress(chain).toLowerCase()
  }
  if (isNativeAssetSymbol(token) && nativeAssetSymbolToAddress(chain, token)) {
    return getNativeAddress(chain).toLowerCase()
  }
  return token.toLowerCase()
}

/**
 * Normalize token address or symbol to address
 * Handles:
 * - Native token placeholders ('NATIVE', 'native') -> chain native address
 * - Native asset symbols ('ETH', 'MATIC', 'BNB', 'AVAX', 'MON') -> chain native address (Uniswap Routing API format)
 * - Stablecoin symbols ('USDC', 'USDT', etc.) -> stablecoin address
 * - Regular addresses -> normalized address
 *
 * @param chain - Chain enum value
 * @param input - Token address, symbol, or native placeholder
 * @returns Normalized address, or undefined if not found
 *
 * @example
 * ```typescript
 * normalizeTokenAddress(ChainEnum.Ethereum, 'NATIVE') // Returns DEFAULT_NATIVE_ADDRESS
 * normalizeTokenAddress(ChainEnum.Ethereum, 'ETH') // Returns DEFAULT_NATIVE_ADDRESS
 * normalizeTokenAddress(ChainEnum.Polygon, 'MATIC') // Returns '0x0000000000000000000000000000000000001010'
 * normalizeTokenAddress(ChainEnum.Ethereum, 'USDC') // Returns '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
 * normalizeTokenAddress(ChainEnum.Ethereum, '0x123...') // Returns normalized address
 * ```
 */
export function normalizeTokenAddress(chain: Chain, input: Maybe<string>): string | undefined {
  if (!input) {
    return undefined
  }

  // ✅ 优先级 1: 检查是否是 Trading API 使用的原生代币地址格式（0x0000...）
  // Priority 1: Check if it's the native token address format used by Trading API (0x0000...)
  // 前端 Trading API 使用 0x0000... 作为原生代币地址，需要转换为前端格式（DEFAULT_NATIVE_ADDRESS）
  // Frontend Trading API uses 0x0000... as native token address, need to convert to frontend format (DEFAULT_NATIVE_ADDRESS)
  const inputLower = input.toLowerCase()
  if (inputLower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    // ✅ 转换为前端格式（DEFAULT_NATIVE_ADDRESS）
    // Convert to frontend format (DEFAULT_NATIVE_ADDRESS)
    return getNativeAddress(chain)
  }

  // ✅ 优先级 2: 检查是否是原生代币占位符
  // Priority 2: Check if it's a native token placeholder
  if (isNativePlaceholder(input)) {
    return mapNativePlaceholderToAddress(input, chain)
  }

  // ✅ 优先级 3: 检查是否是原生资产符号（Uniswap Routing API 格式）
  // Priority 3: Check if it's a native asset symbol (Uniswap Routing API format)
  if (isNativeAssetSymbol(input)) {
    const nativeAddress = nativeAssetSymbolToAddress(chain, input)
    if (nativeAddress) {
      return nativeAddress
    }
    // 如果符号不匹配链，返回 undefined（例如在 Polygon 上使用 'BNB'）
    // If symbol doesn't match chain, return undefined (e.g., using 'BNB' on Polygon)
    return undefined
  }

  // ✅ 优先级 3: 检查是否是 ERC20 符号（tokens.ts 命名键，含稳定币 + WBTC/UNI/OP/ARB 等）
  // Priority 3: Check if it's an ERC20 symbol (tokens.ts key naming: stablecoins + WBTC, UNI, OP, ARB, etc.)
  // 统一使用 getErc20AddressByChain，与 chainAddresses.ERC20_ADDRESSES 键名一致
  const erc20AddressDirect = getErc20AddressByChain(chain, input)
  if (erc20AddressDirect) {
    return erc20AddressDirect
  }

  // 简单符号回退（向后兼容）：使用 tokenKeys 常量统一键名
  const upperSymbol = input.toUpperCase()
  const simpleStablecoinSymbols = [
    TokenKey.USDC,
    TokenKey.USDT,
    TokenKey.DAI,
    'BUSD',
    'USDB',
    'CUSD',
  ]
  if (simpleStablecoinSymbols.includes(upperSymbol)) {
    const key =
      upperSymbol === 'CUSD'
        ? TokenKey.CUSD_CELO
        : upperSymbol === 'BUSD'
        ? TokenKey.BUSD_BSC
        : upperSymbol === 'USDB'
        ? TokenKey.USDB_BLAST
        : (upperSymbol as 'USDC' | 'USDT' | 'DAI')
    const erc20Address = getErc20AddressByChain(chain, key)
    if (erc20Address) {
      return erc20Address
    }
  }

  // ✅ 优先级 4: 规范化常规地址
  // Priority 4: Normalize as regular address
  return normalizeNativeAddress(chain, input)
}

/**
 * Result of parsing a Currency from user/API input.
 */
export interface ParsedCurrency {
  /** True if input represents the chain's native currency (no contract address). */
  isNative: boolean
  /** Effective address for lookup/cache: getNativeAddress(chain) when isNative, else normalized token address. */
  address: string
}

/**
 * GraphQL token(chain, address) 专用：仅解析 chain 和 address，与前端实际查询一致。
 * 前端 currencyIdToGraphQLAddress 对 native 返回 null，GraphQL 不会发送 DEFAULT_NATIVE_ADDRESS 或 0x0000。
 *
 * @param chain - Chain enum
 * @param address - 来自 GraphQL 请求的 address（必为 null/undefined/'' 表示 native，或实际合约地址）
 * @returns { isNative, addressForLookup } 供缓存键、查 token 使用
 */

/**
 * 是否表示「仅 chain」查询（无 address 或 address 为占位符）。
 * 调用方应据此决定：仅 chain 时只传 getLocalToken(chain)，否则传 getLocalToken(chain, address)。
 * 保证数据流一致：不把 "native"/空 当真实地址传入。
 */
export function isChainOnlyForLookup(address: Maybe<string>): boolean {
  if (address == null) {
    return true
  }
  if (typeof address !== 'string') {
    return true
  }
  const t = address.trim()
  if (t === '') {
    return true
  }
  // 与 isNativePlaceholder / 前端 URL 中 0xeeee… 一致：按「仅 chain」查本地原生，勿当 ERC20 合约键
  return isNativePlaceholder(t)
}

export function resolveGraphQLTokenAddress(
  chain: Chain,
  address: Maybe<string>,
): { isNative: boolean; addressForLookup: string } {
  // ✅ 与前端 convertTokenAddress / NATIVE_CHAIN_ID 完全一致：空或 'NATIVE' 均视为原生
  // Aligned with frontend convertTokenAddress: empty or 'NATIVE' → native
  const empty = !address || (typeof address === 'string' && address.trim() === '')
  if (empty) {
    return { isNative: true, addressForLookup: getNativeAddress(chain) }
  }
  if (isNativePlaceholder(address)) {
    return { isNative: true, addressForLookup: mapNativePlaceholderToAddress(address, chain) }
  }
  const normalized =
    normalizeTokenAddress(chain, address) ?? (typeof address === 'string' ? address.trim() : '')
  const addressForLookup = normalized || getNativeAddress(chain)
  // 前端 WebappCard 等使用 address: 'ETH'（chainId: Mainnet）表示原生 ETH；符号经 normalizeTokenAddress 收拢为原生地址，此处视为 native
  const isNative =
    isNativeTokenAddress(addressForLookup, chain) ||
    (isNativeAssetSymbol(address) && !!nativeAssetSymbolToAddress(chain, address))
  return {
    isNative,
    addressForLookup,
  }
}

/**
 * GraphQL Token.address response: native → null; ERC-20 → normalized lowercase hex.
 */
export function toGraphQLTokenAddressResponse(
  chain: Chain,
  address: Maybe<string>,
  standard?: string,
): string | null {
  if (standard === 'NATIVE') {
    return null
  }
  const resolved = resolveGraphQLTokenAddress(chain, address)
  if (resolved.isNative) {
    return null
  }
  const normalized =
    normalizeTokenAddress(chain, address ?? '') ??
    (typeof address === 'string' ? address.trim().toLowerCase() : null)
  return normalized || null
}

/**
 * Parse Trading API 及内部输入为 Currency 表示。
 * 用于 Trading API tokenIn/tokenOut（0x0000）、内部匹配等。GraphQL token 查询请用 resolveGraphQLTokenAddress。
 *
 * ## 输入来源
 * | 来源 | native 表示 | 说明 |
 * |------|-------------|------|
 * | GraphQL token | null/undefined/'' | 前端 currencyIdToGraphQLAddress 返回 null，不发送 DEFAULT_NATIVE_ADDRESS |
 * | Trading API | 0x0000 | NATIVE_ADDRESS_FOR_TRADING_API |
 * | 内部/缓存 | getNativeAddress 结果 | 匹配用 |
 *
 * @param chain - Chain enum
 * @param input - address (undefined | null | '' | 0x0000 | NATIVE | ETH/... | 0x…)
 */
export function parseCurrency(chain: Chain, input: Maybe<string>): ParsedCurrency {
  const emptyOrNative =
    !input ||
    (typeof input === 'string' && input.trim() === '') ||
    isNativeTokenAddress(input, chain)
  if (emptyOrNative) {
    return { isNative: true, address: getNativeAddress(chain) }
  }
  const normalized = normalizeTokenAddress(chain, input)
  const address =
    normalized ?? ((typeof input === 'string' ? input.trim() : '') || getNativeAddress(chain))
  const stillNative = isNativeTokenAddress(address, chain)
  return {
    isNative: stillNative,
    address: stillNative ? getNativeAddress(chain) : address,
  }
}

/**
 * Normalize token address with NetworkLayer-based chain mapping
 *
 * ✅ 根据 NetworkLayer { L1 = 0, L2 = 1 } 映射地址到正确的链
 * Maps address to correct chain based on NetworkLayer { L1 = 0, L2 = 1 }
 *
 * 当前端查询 L1 链上的地址时，如果这个地址实际上是 L2 链的地址，自动映射到对应的 L2 链
 * When frontend queries an address on an L1 chain, if the address is actually on an L2 chain, automatically map to the corresponding L2 chain
 *
 * @param chain - Chain enum value (requested chain, may be L1)
 * @param address - Token address
 * @returns Object with normalized chain and address, or null if not found
 *
 * @example
 * ```typescript
 * // 前端查询 ETHEREUM:0x4200000000000000000000000000000000000006
 * // Frontend queries ETHEREUM:0x4200000000000000000000000000000000000006
 * const result = normalizeTokenAddressWithChainMapping(ChainEnum.Ethereum, '0x4200000000000000000000000000000000000006')
 * // Returns: { chain: ChainEnum.Optimism, address: '0x4200000000000000000000000000000000000006' }
 * // 因为这是 L2 链的地址，自动映射到 Optimism
 * // Because this is an L2 chain address, automatically mapped to Optimism
 * ```
 */
export function normalizeTokenAddressWithChainMapping(
  chain: Chain,
  address: Maybe<string>,
): { chain: Chain; address: string } | null {
  if (!address) {
    return null
  }

  // ✅ 首先规范化地址（处理占位符、符号等）
  // First normalize address (handle placeholders, symbols, etc.)
  const normalizedAddress = normalizeTokenAddress(chain, address)
  if (!normalizedAddress) {
    return null
  }

  // ✅ 使用 NetworkLayer 映射地址到正确的链
  // Use NetworkLayer to map address to correct chain
  const correctChain = mapAddressToChainByNetworkLayer(normalizedAddress, chain)

  if (correctChain) {
    return {
      chain: correctChain,
      address: normalizedAddress,
    }
  }

  // ✅ 如果没有找到映射，返回原始链和地址
  // If no mapping found, return original chain and address
  return {
    chain,
    address: normalizedAddress,
  }
}

// ============================================================================
// Address Validation
// ============================================================================

/**
 * Validate address format
 * Supports:
 * - Standard Ethereum addresses (0x + 40 hex chars)
 * - Native token addresses (0x0000..., DEFAULT_NATIVE_ADDRESS, "NATIVE", "native")
 * - Chain-specific native addresses (e.g., Polygon: 0x0000...1010)
 * - Solana addresses (Base58 format for non-native tokens)
 *
 * @param address - The address to validate
 * @param chain - Optional chain to use for native token address validation
 * @returns true if the address is valid, false otherwise
 */
export function isValidAddress(address: string, chain?: Chain): boolean {
  if (!address) {
    return false
  }

  // Check if it's a native token address (supports multiple formats)
  if (
    isNativeTokenAddress(
      normalizeNativeAddress(chain || ChainEnum.Ethereum, address.toLowerCase()),
      chain || ChainEnum.Ethereum,
    )
  ) {
    return true
  }

  // For Solana, validate Base58 address format
  if (chain === ChainEnum.Solana) {
    // Solana addresses are Base58 encoded, typically 32-44 characters
    // Wrapped SOL is a valid address
    // ✅ 使用统一的常量
    if (
      address === SOLANA_WRAPPED_SOL_ADDRESS ||
      address.toLowerCase() === SOLANA_WRAPPED_SOL_ADDRESS.toLowerCase()
    ) {
      return true
    }
    // Basic Solana address validation (Base58, 32-44 chars)
    // More comprehensive validation would require a Base58 library
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)
  }

  // Check standard Ethereum address format (0x + 40 hex chars)
  return /^0x[a-fA-F0-9]{40}$/.test(
    normalizeNativeAddress(chain || ChainEnum.Ethereum, address.toLowerCase()),
  )
}

/**
 * Validate Ethereum-style address format (0x followed by 40 hex characters)
 * Uses sdk-core validateAndParseAddress for EVM address validation.
 * For Solana, use validateAddressForChain with chain=SOLANA.
 * Note: This function validates strict Ethereum format. For flexible validation including native tokens,
 * use isValidAddress() instead.
 */
export function validateAddress(address: string, fieldName = 'address'): string {
  if (!address || typeof address !== 'string') {
    throw new ValidationError(fieldName, address, 'Address must be a non-empty string')
  }

  const trimmed = address.trim()

  try {
    return validateEVMAddress(trimmed).toLowerCase()
  } catch (error) {
    throw new ValidationError(
      fieldName,
      address,
      error instanceof Error
        ? error.message
        : `Invalid address format. Expected 0x followed by 40 hexadecimal characters, got: ${address.substring(
            0,
            20,
          )}...`,
    )
  }
}

/**
 * Validate V4 pool ID format and normalize to 0x + 64 hex (66 chars total, bytes32)
 * V4 PoolId is bytes32 (keccak256 of PoolKey), so 32 bytes = 64 hex chars.
 * Accepts both 66 chars (0x + 64 hex) and 64 chars (0x + 62 hex); 62-hex is left-padded with "00".
 *
 * @param poolId - The pool ID to validate
 * @param fieldName - Field name for error messages (default: 'poolId')
 * @returns Normalized pool ID (lowercase, 66 chars)
 * @throws ValidationError if poolId is invalid
 */
export function validateV4PoolId(poolId: string, fieldName = 'poolId'): string {
  if (!poolId || typeof poolId !== 'string') {
    throw new ValidationError(fieldName, poolId, 'Pool ID must be a non-empty string')
  }

  const trimmed = poolId.trim().toLowerCase()

  // 0x + 64 hex (66 chars total) → valid bytes32, return as-is
  if (/^0x[a-f0-9]{64}$/.test(trimmed)) {
    return trimmed
  }

  // 0x + 62 hex (64 chars total) → legacy/short format, left-pad with "00" to get bytes32
  if (/^0x[a-f0-9]{62}$/.test(trimmed)) {
    return '0x00' + trimmed.slice(2)
  }

  throw new ValidationError(
    fieldName,
    poolId,
    `Invalid V4 pool ID format. Expected 0x followed by 64 or 62 hexadecimal characters, got: ${poolId.substring(
      0,
      20,
    )}... (length: ${trimmed.length})`,
  )
}

/**
 * Validate address for a specific chain
 * Uses sdk-core: validateAndParseAddress (EVM), checkValidAddress (Solana Base58)
 * Supports both Ethereum (0x...) and Solana (Base58) addresses
 */
export async function validateAddressForChain(
  address: string,
  chain: Chain,
  fieldName = 'address',
): Promise<string> {
  if (!address || typeof address !== 'string') {
    throw new ValidationError(fieldName, address, 'Address must be a non-empty string')
  }

  // For Solana, use sdk-core checkValidAddress (Base58 format validation)
  if (chain === 'SOLANA') {
    try {
      return validateTokenAddress(address.trim())
    } catch (error) {
      throw new ValidationError(
        fieldName,
        address,
        error instanceof Error ? error.message : 'Invalid Solana address format',
      )
    }
  }

  // For EVM chains, use sdk-core validateAndParseAddress
  return validateAddress(address, fieldName)
}

/**
 * Validate and normalize address (returns normalized address or null if invalid)
 * Does not throw, suitable for optional fields
 *
 * Filters out known non-address strings to reduce log noise:
 * - "hook" (V4 pool hook field name)
 * - V4 pool IDs (64-character hashes)
 * - Truncated addresses (too short)
 */
export function sanitizeAddress(address: Maybe<string>): Nullable<string> {
  if (!address || typeof address !== 'string') {
    return null
  }

  const trimmed = address.trim().toLowerCase()

  // Spore / GraphQL Token global ids (base64 or Token:CHAIN:…) are entity ids, not EVM addresses
  if (isSporeTokenGlobalId(address)) {
    return null
  }

  // Filter out known non-address strings
  if (trimmed === 'hook' || trimmed === 'hook...') {
    return null // V4 pool hook field name, not an address
  }

  // Native placeholder (NATIVE_CHAIN_ID / NATIVE_TOKEN_PLACEHOLDER) is not a sanitizable address; caller should use parseCurrency/normalizeNativeAddress with chain
  if (isNativePlaceholder(address)) {
    return null
  }

  // Filter out V4 pool IDs (64-character hashes) - these are not token addresses
  if (trimmed.startsWith('0x') && trimmed.length === 64 && /^0x[a-f0-9]{62}$/.test(trimmed)) {
    return null // This is a V4 pool ID, not a token address
  }

  // Filter out obviously truncated addresses (too short to be valid)
  if (trimmed.startsWith('0x') && trimmed.length < 10) {
    return null // Too short to be a valid address
  }

  try {
    return validateAddress(address, 'address')
  } catch (error) {
    if (error instanceof ValidationError) {
      // Only log if it's not a known non-address pattern
      const isLikelySolanaAddress =
        /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed) && !trimmed.startsWith('0x')
      const isKnownNonAddress =
        trimmed === 'hook' ||
        trimmed === 'hook...' ||
        isNativePlaceholder(address) ||
        isSporeTokenGlobalId(address) ||
        looksLikeCorruptedBase64ContractRef(address) ||
        isLikelySolanaAddress ||
        (trimmed.startsWith('0x') && trimmed.length === 64 && /^0x[a-f0-9]{62}$/.test(trimmed)) ||
        (trimmed.startsWith('0x') && trimmed.length < 10)

      if (!isKnownNonAddress) {
        getLogger().debug(`Address sanitization failed: ${error.reason}`, { address })
      }
      return null
    }
    throw error
  }
}

/**
 * Validate and normalize pool address
 * Supports standard Ethereum addresses (42 chars: 0x + 40 hex) and V4 pool hashes (66 chars: 0x + 64 hex, bytes32)
 * Returns normalized address or null if invalid
 */
export function sanitizePoolAddress(
  address: Maybe<string>,
  protocolVersion?: 'V2' | 'V3' | 'V4',
): Nullable<string> {
  if (!address || typeof address !== 'string') {
    return null
  }

  const trimmed = address.trim().toLowerCase()

  // V4 pools: accept 66 chars (0x + 64 hex) or 64 chars (0x + 62 hex); normalize to 66 chars
  if (protocolVersion === 'V4') {
    if (/^0x[a-f0-9]{64}$/.test(trimmed)) {
      return trimmed
    }
    if (/^0x[a-f0-9]{62}$/.test(trimmed)) {
      return '0x00' + trimmed.slice(2)
    }
    if (trimmed.startsWith('0x') && /^0x[a-f0-9]+$/.test(trimmed) && trimmed.length >= 66) {
      const normalized = trimmed.substring(0, 66)
      if (/^0x[a-f0-9]{64}$/.test(normalized)) {
        return normalized
      }
    }
  }

  // V2/V3 pools use standard 42-character Ethereum addresses (0x + 40 hex)
  if (/^0x[a-f0-9]{40}$/.test(trimmed)) {
    return trimmed
  }

  // Some data sources (e.g. WORLDCHAIN in unifiedDataSource) have pool id as 0x + 44 hex (48 chars).
  // Normalize to first 42 chars (0x + 40 hex) for V2/V3.
  if (
    (protocolVersion === 'V2' || protocolVersion === 'V3' || !protocolVersion) &&
    trimmed.startsWith('0x') &&
    /^0x[a-f0-9]+$/.test(trimmed) &&
    trimmed.length > 42 &&
    trimmed.length <= 66
  ) {
    const candidate = trimmed.substring(0, 42)
    if (/^0x[a-f0-9]{40}$/.test(candidate)) {
      return candidate
    }
  }

  // Try V4 format if protocolVersion is not specified (0x + 64 or 62 hex)
  if (!protocolVersion && /^0x[a-f0-9]{64}$/.test(trimmed)) {
    return trimmed
  }
  if (!protocolVersion && /^0x[a-f0-9]{62}$/.test(trimmed)) {
    return '0x00' + trimmed.slice(2)
  }

  return null
}

// ============================================================================
// Chain Validation Functions
// ============================================================================

/**
 * 规范化 chain：与前端 UniverseChainId.Mainnet 语义一致，全服务统一使用
 *
 * 前端 getQuicknodeChainId(UniverseChainId.Mainnet) 返回 `''`（仅用于 QuickNode RPC URL 拼接）。
 * 当入参为空字符串、null、undefined 时，此处视为主网 (Ethereum / chainId 1)。
 * 供 getLocalToken、convert、价格等所有需要「chain 可能为空即主网」的逻辑统一调用。
 *
 * @param chain - Chain 枚举、字符串、或空
 * @returns 规范后的 Chain；空时返回 ChainEnum.Ethereum
 */
export function normalizeChain(chain: Chain | Maybe<string>): Chain {
  if (chain == null || (typeof chain === 'string' && chain.trim() === '')) {
    return ChainEnum.Ethereum
  }
  return chain as Chain
}

/**
 * Resolve GraphQL Chain from token fields that may store chainId in `chain`
 * (number `1`, string `"1"`) or only in `chainId`. Returns null when unmapped.
 */
/**
 * Legacy / non-GraphQL chain labels seen in local JSON (tokenlist, historical merges).
 * Map to sdk-core chainId then CHAIN_ID_TO_CHAIN — never pass these strings to getChainId().
 */
const LEGACY_CHAIN_LABEL_TO_CHAIN_ID: Readonly<Record<string, number>> = {
  // sdk-core ChainId.MONAD_TESTNET; GraphQL has Monad (143) only → UnknownChain via CHAIN_ID_TO_CHAIN[10143]
  MONAD_TESTNET: 10143,
}

export function resolveGraphqlChainFromTokenFields(
  chain: unknown,
  chainId?: unknown,
): Chain | null {
  if (typeof chain === 'number' && Number.isFinite(chain)) {
    const fromNumericChain = getChainFromChainId(Math.trunc(chain))
    if (fromNumericChain) {
      return fromNumericChain
    }
  }

  if (typeof chain === 'string' && chain.trim() !== '') {
    const trimmed = chain.trim()
    if (/^\d+$/.test(trimmed)) {
      const fromNumericString = getChainFromChainId(Number.parseInt(trimmed, 10))
      if (fromNumericString) {
        return fromNumericString
      }
    }
    const legacyId = LEGACY_CHAIN_LABEL_TO_CHAIN_ID[trimmed.toUpperCase()]
    if (legacyId != null) {
      return getChainFromChainId(legacyId)
    }
    try {
      return validateChain(trimmed as Chain, 'chain')
    } catch {
      // fall through to chainId
    }
  }

  if (chainId != null) {
    const id = typeof chainId === 'number' ? chainId : Number.parseInt(String(chainId).trim(), 10)
    if (Number.isFinite(id) && id > 0) {
      return getChainFromChainId(id)
    }
  }

  return null
}

/**
 * Validate Chain enum value
 * Ensures the chain string matches a valid Chain enum value
 */
export function validateChain(chain: string | Chain, fieldName = 'chain'): Chain {
  if (!chain || typeof chain !== 'string') {
    throw new ValidationError(fieldName, chain, 'Chain must be a non-empty string')
  }

  const chainUpper = chain.toUpperCase() as Chain

  if (!VALID_CHAINS.includes(chainUpper)) {
    throw new ValidationError(
      fieldName,
      chain,
      `Invalid chain. Must be one of: ${VALID_CHAINS.join(', ')}`,
    )
  }

  // Additional validation: chain must reverse-map in CHAIN_TO_CHAIN_ID (rejects labels like MONAD_TESTNET)
  try {
    const chainId = getChainId(chainUpper)
    if (!isValidChainId(chainId, chainUpper)) {
      getLogger().warn(`Chain ${chainUpper} has invalid chain ID ${chainId}`, {
        chain: chainUpper,
        chainId,
      })
    }
  } catch (error) {
    throw new ValidationError(
      fieldName,
      chain,
      `Chain ${chainUpper} is not mapped in CHAIN_TO_CHAIN_ID: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
  }

  return chainUpper
}

/**
 * Validate chainId from external request and convert to Chain enum
 *
 * This function validates chainId from external requests (e.g., Trading API, ConnectRPC)
 * and converts it to a validated Chain enum value.
 *
 * ✅ 使用 getBackendChainInfoFromChainId 来验证链 ID 并获取链信息
 * Uses getBackendChainInfoFromChainId to validate chain ID and get chain info
 *
 * @param chainId - Chain ID from external request (number)
 * @param fieldName - Field name for error messages (default: 'chainId')
 * @returns Validated Chain enum value
 * @throws ValidationError if chainId is invalid or not supported
 *
 * @example
 * ```typescript
 * // From Trading API request
 * const chainId = requestBody.tokenInChainId as number
 * const chain = validateChainFromChainId(chainId, 'tokenInChainId')
 *
 * // From ConnectRPC request
 * const chainId = parseInt(requestData.chainId as string)
 * const chain = validateChainFromChainId(chainId, 'chainId')
 * ```
 */
export function validateChainFromChainId(
  chainId: Maybe<number | string>,
  fieldName = 'chainId',
): Chain {
  if (chainId === null || chainId === undefined) {
    throw new ValidationError(fieldName, chainId, 'Chain ID is required')
  }

  // Convert to number if string
  const chainIdNumber = typeof chainId === 'string' ? parseInt(chainId, 10) : chainId

  if (isNaN(chainIdNumber) || !isFinite(chainIdNumber) || chainIdNumber <= 0) {
    throw new ValidationError(
      fieldName,
      chainId,
      `Invalid chain ID: must be a positive number, got ${chainId}`,
    )
  }

  // ✅ 使用 getBackendChainInfoFromChainId 来验证链 ID 并获取链信息（含 143→Monad，见 chainAddresses CHAIN_ID_TO_CHAIN）
  const chainInfo = getBackendChainInfoFromChainId(chainIdNumber)
  if (!chainInfo || !chainInfo.chain) {
    throw new ValidationError(
      fieldName,
      chainId,
      `Unsupported chain ID: ${chainIdNumber}. Supported chain IDs: ${BACKEND_KNOWN_CHAIN_IDS.join(
        ', ',
      )}`,
    )
  }

  // Validate the chain enum value
  return validateChain(chainInfo.chain, fieldName)
}

/**
 * Validate chainId from external request and convert to Chain enum (safe version)
 * Returns null instead of throwing if validation fails
 *
 * @param chainId - Chain ID from external request (number or string)
 * @param fieldName - Field name for error messages (default: 'chainId')
 * @returns Validated Chain enum value, or null if invalid
 *
 * @example
 * ```typescript
 * const chain = validateChainFromChainIdSafe(chainId, 'chainId')
 * if (!chain) {
 *   return res.status(400).json({ error: 'Invalid chain ID' })
 * }
 * ```
 */
export function validateChainFromChainIdSafe(
  chainId: Maybe<number | string>,
  fieldName = 'chainId',
): Chain | null {
  try {
    return validateChainFromChainId(chainId, fieldName)
  } catch (error) {
    if (error instanceof ValidationError) {
      getLogger().debug(`validateChainFromChainIdSafe: ${error.message}`, {
        fieldName,
        chainId,
      })
      return null
    }
    throw error
  }
}

// ============================================================================
// General Validation Functions
// ============================================================================

/**
 * Validate pagination parameters (first, skip, etc.)
 * Ensures pagination values are within valid ranges
 */
export function validatePagination(first: number, maxFirst = 1000, fieldName = 'first'): number {
  if (typeof first !== 'number' || isNaN(first)) {
    throw new ValidationError(fieldName, first, 'First must be a valid number')
  }

  if (first < 1) {
    throw new ValidationError(fieldName, first, 'First must be at least 1')
  }

  if (first > maxFirst) {
    throw new ValidationError(fieldName, first, `First cannot exceed maximum value of ${maxFirst}`)
  }

  return Math.floor(first) // Ensure integer
}

/**
 * Validate timestamp (must be a positive integer representing seconds since epoch)
 */
export function validateTimestamp(timestamp: number, fieldName = 'timestamp'): number {
  if (typeof timestamp !== 'number' || isNaN(timestamp)) {
    throw new ValidationError(fieldName, timestamp, 'Timestamp must be a valid number')
  }

  const timestampInt = Math.floor(timestamp)

  // Reasonable bounds: between 2000-01-01 and 2100-01-01
  const minTimestamp = REASONABLE_UNIX_TIMESTAMP_BOUNDS.MIN // 2000-01-01 00:00:00 UTC
  const maxTimestamp = REASONABLE_UNIX_TIMESTAMP_BOUNDS.MAX // 2100-01-01 00:00:00 UTC

  if (timestampInt < minTimestamp || timestampInt > maxTimestamp) {
    throw new ValidationError(
      fieldName,
      timestamp,
      `Timestamp out of valid range (must be between ${minTimestamp} and ${maxTimestamp})`,
    )
  }

  return timestampInt
}

/**
 * Validate token address pair (ensure they are different).
 * Returns canonical order token0 < token1 (by address lowercase), consistent with tokenSortsBefore / CacheKeyBuilder.
 */
export function validateTokenPair(
  token0: string,
  token1: string,
): { token0: string; token1: string } {
  const normalized0 = validateAddress(token0, 'token0')
  const normalized1 = validateAddress(token1, 'token1')

  if (normalized0 === normalized1) {
    throw new ValidationError('tokenPair', { token0, token1 }, 'Token addresses must be different')
  }

  const [t0, t1] =
    normalized0.toLowerCase() < normalized1.toLowerCase()
      ? [normalized0, normalized1]
      : [normalized1, normalized0]
  return { token0: t0, token1: t1 }
}

/**
 * Validate pool address format
 */
export function validatePoolAddress(address: string, fieldName = 'poolAddress'): string {
  return validateAddress(address, fieldName)
}

/**
 * Validate numeric value (for TVL cursor, etc.)
 */
export function validateNumericValue(
  value: Maybe<number>,
  fieldName = 'value',
  min?: number,
  max?: number,
  allowNull = false,
): number | null {
  if (value === null || value === undefined) {
    if (allowNull) {
      return null
    }
    throw new ValidationError(fieldName, value, 'Value cannot be null or undefined')
  }

  if (typeof value !== 'number' || isNaN(value)) {
    throw new ValidationError(fieldName, value, 'Value must be a valid number')
  }

  if (min !== undefined && value < min) {
    throw new ValidationError(fieldName, value, `Value must be at least ${min}`)
  }

  if (max !== undefined && value > max) {
    throw new ValidationError(fieldName, value, `Value must be at most ${max}`)
  }

  return value
}

/**
 * Validate contract input array
 */
export function validateContractInputs(
  contracts: ContractInput[],
): Array<{ chain: Chain; address: string }> {
  if (!Array.isArray(contracts)) {
    throw new ValidationError('contracts', contracts, 'Contracts must be an array')
  }

  if (contracts.length === 0) {
    return []
  }

  if (contracts.length > 1000) {
    throw new ValidationError(
      'contracts',
      contracts.length,
      'Cannot process more than 1000 contracts at once',
    )
  }

  const validated: Array<{ chain: Chain; address: string }> = []

  for (let i = 0; i < contracts.length; i++) {
    const contract = contracts[i]
    if (!contract || typeof contract !== 'object') {
      getLogger().warn(`Invalid contract at index ${i}, skipping`, { contract })
      continue
    }

    try {
      const chain = validateChain(contract.chain, `contracts[${i}].chain`)

      // Handle native tokens: if address is null/undefined, use chain-specific native address
      let address: string
      if (!contract.address || contract.address === '') {
        address = getNativeAddress(chain)
      } else {
        // Validate address format matches chain (EVM 0x... vs Solana Base58)
        const rawAddr = String(contract.address).trim()
        if (!isValidAddress(rawAddr, chain)) {
          getLogger().warn(`Invalid contract at index ${i}: address format does not match chain`, {
            contract,
            chain,
            hint:
              chain === ChainEnum.Solana
                ? 'Solana expects Base58 (32-44 chars)'
                : 'EVM expects 0x + 40 hex',
          })
          continue
        }
        address = normalizeAddressForCache(chain, rawAddr) ?? rawAddr
      }

      validated.push({ chain, address })
    } catch (error) {
      if (error instanceof ValidationError) {
        getLogger().warn(`Invalid contract at index ${i}:`, { error: error.message, contract })
        continue
      }
      throw error
    }
  }

  return validated
}

/**
 * Validate and warn about testnet chains (for logging purposes)
 */
export function validateChainWithWarning(chain: Chain, operation: string): Chain {
  const validatedChain = validateChain(chain, 'chain')

  if (isTestnetChain(validatedChain)) {
    getLogger().debug(`Operation ${operation} requested for testnet chain ${validatedChain}`, {
      chain: validatedChain,
      operation,
    })
  }

  return validatedChain
}

// ============================================================================
// Advanced Address Utilities
// ============================================================================

/**
 * Normalize address for cache key generation
 * Handles native tokens, stablecoins, and regular addresses
 * Ensures consistent format for cache keys (lowercase for EVM, case-sensitive for Solana)
 *
 * @param chain - Chain enum value
 * @param address - Token address, symbol, or native placeholder
 * @returns Normalized address for cache key, or undefined if invalid
 *
 * @example
 * ```typescript
 * normalizeAddressForCache(ChainEnum.Ethereum, 'NATIVE') // Returns DEFAULT_NATIVE_ADDRESS
 * normalizeAddressForCache(ChainEnum.Ethereum, 'USDC') // Returns '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
 * normalizeAddressForCache(ChainEnum.Solana, 'So11111111111111111111111111111111111111112') // Returns as-is (case-sensitive)
 * ```
 */
export function normalizeAddressForCache(chain: Chain, address: Maybe<string>): string | undefined {
  if (!address) {
    // For native tokens, return frontend native address
    return getNativeAddress(chain)
  }

  // Normalize token address (handles native placeholders, stablecoin symbols, etc.)
  const normalized = normalizeTokenAddress(chain, address)
  if (!normalized) {
    return undefined
  }

  // For Solana, keep case-sensitive; for EVM chains, use lowercase
  return isSolanaChain(chain) ? normalized : normalized.toLowerCase()
}

/**
 * Batch normalize addresses for multiple chains
 * Useful for processing multiple token queries efficiently
 *
 * @param chainAddressPairs - Array of { chain, address } pairs
 * @returns Map of normalized addresses by chain
 *
 * @example
 * ```typescript
 * const pairs = [
 *   { chain: ChainEnum.Ethereum, address: 'NATIVE' },
 *   { chain: ChainEnum.Polygon, address: 'USDC' },
 *   { chain: ChainEnum.Solana, address: 'So11111111111111111111111111111111111111112' }
 * ]
 * normalizeAddressesBatch(pairs)
 * // Returns Map with normalized addresses
 * ```
 */
export function normalizeAddressesBatch(
  chainAddressPairs: Array<{ chain: Chain; address: Maybe<string> }>,
): Map<Chain, string> {
  const normalized = new Map<Chain, string>()

  for (const { chain, address } of chainAddressPairs) {
    const normalizedAddress = normalizeAddressForCache(chain, address)
    if (normalizedAddress) {
      normalized.set(chain, normalizedAddress)
    }
  }

  return normalized
}

/**
 * Compare two addresses for equality
 * Handles case-insensitive comparison for EVM chains, case-sensitive for Solana
 * Also handles native token address variants
 *
 * @param address1 - First address to compare
 * @param address2 - Second address to compare
 * @param chain - Chain to use for comparison rules
 * @returns True if addresses are equal
 *
 * @example
 * ```typescript
 * compareAddresses('0xABC...', '0xabc...', ChainEnum.Ethereum) // Returns true
 * compareAddresses('So111...', 'so111...', ChainEnum.Solana) // Returns false (case-sensitive)
 * compareAddresses('NATIVE', DEFAULT_NATIVE_ADDRESS, ChainEnum.Ethereum) // Returns true (both are native)
 * ```
 */
export function compareAddresses(
  address1: Maybe<string>,
  address2: Maybe<string>,
  chain: Chain,
): boolean {
  if (!address1 || !address2) {
    return address1 === address2
  }

  // Normalize both addresses
  const normalized1 = normalizeAddressForCache(chain, address1)
  const normalized2 = normalizeAddressForCache(chain, address2)

  if (!normalized1 || !normalized2) {
    return false
  }

  // For Solana, case-sensitive comparison; for EVM 与 SDK Token.equals 一致，使用 tokenEquals
  if (isSolanaChain(chain)) {
    return normalized1 === normalized2
  }

  const chainId = getChainId(chain)
  return tokenEquals(chainId, normalized1, chainId, normalized2)
}

/**
 * Check if an address matches any of the provided addresses
 * Useful for filtering or matching operations
 *
 * @param address - Address to check
 * @param addresses - Array of addresses to match against
 * @param chain - Chain to use for comparison rules
 * @returns True if address matches any in the array
 */
export function addressMatchesAny(
  address: Maybe<string>,
  addresses: Array<Maybe<string>>,
  chain: Chain,
): boolean {
  if (!address) {
    return false
  }

  return addresses.some((addr) => compareAddresses(address, addr, chain))
}

/**
 * Deduplicate addresses array
 * Removes duplicate addresses while preserving order
 * Handles native token variants and case differences
 *
 * @param addresses - Array of addresses to deduplicate
 * @param chain - Chain to use for comparison rules
 * @returns Array of unique addresses
 */
export function deduplicateAddresses(addresses: Array<Maybe<string>>, chain: Chain): string[] {
  const seen = new Set<string>()
  const result: string[] = []

  for (const address of addresses) {
    if (!address) {
      continue
    }

    const normalized = normalizeAddressForCache(chain, address)
    if (!normalized) {
      continue
    }

    const key = isSolanaChain(chain) ? normalized : normalized.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      result.push(normalized)
    }
  }

  return result
}

/**
 * Filter valid addresses from an array
 * Returns only addresses that pass validation
 *
 * @param addresses - Array of addresses to filter
 * @param chain - Chain to use for validation
 * @returns Array of valid addresses
 */
export function filterValidAddresses(addresses: Array<Maybe<string>>, chain: Chain): string[] {
  return addresses.filter((address) => {
    if (!address) {
      return false
    }
    return isValidAddress(address, chain)
  }) as string[]
}

/**
 * Get address display format (shortened for UI)
 * Returns first 6 and last 4 characters with ellipsis
 *
 * @param address - Address to format
 * @param length - Length of prefix/suffix (default: 6/4)
 * @returns Formatted address string
 *
 * @example
 * ```typescript
 * formatAddressDisplay('0x1234567890abcdef1234567890abcdef12345678') // Returns '0x1234...5678'
 * formatAddressDisplay('So11111111111111111111111111111111111111112', 4, 4) // Returns 'So11...1112'
 * ```
 */
export function formatAddressDisplay(
  address: Maybe<string>,
  prefixLength = 6,
  suffixLength = 4,
): string {
  if (!address) {
    return ''
  }
  if (address.length <= prefixLength + suffixLength) {
    return address
  }
  return `${address.slice(0, prefixLength)}...${address.slice(-suffixLength)}`
}

/**
 * Check if address is a zero address (0x0000...)
 * Useful for detecting uninitialized or invalid addresses
 *
 * @param address - Address to check
 * @returns True if address is zero address
 */
/**
 * Check if an address is the zero address
 *
 * ✅ 前端 Trading API 使用 NATIVE_ADDRESS_FOR_TRADING_API 作为原生代币地址
 * Frontend Trading API uses NATIVE_ADDRESS_FOR_TRADING_API as native token address
 *
 * @param address - Address to check
 * @returns true if address is zero address (NATIVE_ADDRESS_FOR_TRADING_API format)
 */
export function isZeroAddress(address: Maybe<string>): boolean {
  if (!address) {
    return false
  }
  const lower = address.toLowerCase()
  // ✅ 只检查 NATIVE_ADDRESS_FOR_TRADING_API，因为这是前端 Trading API 使用的格式
  // Only check NATIVE_ADDRESS_FOR_TRADING_API as this is the format used by frontend Trading API
  return lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
}
/**
 * Validate and normalize address for cache operations
 * Combines validation and normalization for cache key generation
 * Returns normalized address or null if invalid
 *
 * @param chain - Chain enum value
 * @param address - Token address, symbol, or native placeholder
 * @returns Normalized address for cache, or null if invalid
 */
export function normalizeAddressForCacheSafe(
  chain: Chain,
  address: Maybe<string>,
): Nullable<string> {
  try {
    const normalized = normalizeAddressForCache(chain, address)
    if (!normalized) {
      return null
    }

    // Additional validation
    if (isValidAddress(normalized, chain)) {
      return normalized
    }

    return null
  } catch {
    return null
  }
}

/**
 * Get all address variants for matching (including native token variants)
 * Useful for searching operations where address might be in different formats
 *
 * @param chain - Chain enum value
 * @param address - Token address, symbol, or native placeholder
 * @returns Array of all possible address variants
 */
export function getAddressVariants(chain: Chain, address: Maybe<string>): string[] {
  if (!address) {
    // Return all native token variants
    return getNativeAddressVariants(chain)
  }

  const variants = new Set<string>()

  // Add normalized address
  const normalized = normalizeAddressForCache(chain, address)
  if (normalized) {
    variants.add(normalized)
  }

  // If it's a native token, add all native variants
  if (isNativeTokenAddress(address, chain)) {
    getNativeAddressVariants(chain).forEach((variant) => variants.add(variant))
  }

  // If it's a stablecoin, add stablecoin address
  if (isStablecoinAddress(address, chain)) {
    const stablecoinAddress = normalizeTokenAddress(chain, address)
    if (stablecoinAddress) {
      variants.add(stablecoinAddress)
    }
  }

  // Add sanitized address if different
  const sanitized = sanitizeAddress(address)
  if (sanitized && sanitized !== normalized) {
    variants.add(sanitized)
  }

  return Array.from(variants)
}

/**
 * Check if address is a contract address (non-native, non-zero)
 * Useful for filtering contract addresses from native tokens
 *
 * @param address - Address to check
 * @param chain - Chain to use for validation
 * @returns True if address is a contract address
 */
export function isContractAddress(address: Maybe<string>, chain: Chain): boolean {
  if (!address) {
    return false
  }
  if (isNativeTokenAddress(address, chain)) {
    return false
  }
  if (isZeroAddress(address)) {
    return false
  }
  return isValidAddress(address, chain)
}

/**
 * Validate address format with detailed error information
 * Returns validation result with error details instead of throwing
 *
 * @param address - Address to validate
 * @param chain - Chain to use for validation
 * @returns Validation result with isValid flag and optional error message
 */
export function validateAddressSafe(address: Maybe<string>, chain: Chain): AddressValidationResult {
  if (!address) {
    return { isValid: false, error: 'Address is required' }
  }

  try {
    const normalized = normalizeAddressForCache(chain, address)
    if (!normalized) {
      return { isValid: false, error: 'Failed to normalize address' }
    }

    if (!isValidAddress(normalized, chain)) {
      return { isValid: false, error: 'Invalid address format' }
    }

    return { isValid: true, normalized }
  } catch (error) {
    return {
      isValid: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    }
  }
}

/**
 * Normalize address with metadata
 * Returns normalized address along with metadata about the address type
 *
 * @param chain - Chain enum value
 * @param address - Token address, symbol, or native placeholder
 * @returns Address normalization result with metadata
 */
export function normalizeAddressWithMetadata(
  chain: Chain,
  address: Maybe<string>,
): AddressNormalizationResult | null {
  if (!address) {
    const nativeAddress = getNativeAddress(chain)
    return {
      address: nativeAddress,
      isNative: true,
      isStablecoin: false,
      original: address,
    }
  }

  const normalized = normalizeAddressForCache(chain, address)
  if (!normalized) {
    return null
  }

  return {
    address: normalized,
    isNative: isNativeTokenAddress(normalized, chain),
    isStablecoin: isStablecoinAddress(normalized, chain),
    original: address,
  }
}

/**
 * Extract chain and address from token ID format (chainId:address)
 * Handles various token ID formats used in the system
 *
 * @param tokenId - Token ID in format "chainId:address" or just address
 * @returns Object with chain and address, or null if invalid
 */
export async function parseTokenId(
  tokenId: string,
): Promise<{ chain: Chain; address: string } | null> {
  if (!tokenId) {
    return null
  }

  // Check if it's in format "chainId:address"
  const parts = tokenId.split(':')
  if (parts.length === 2) {
    const [chainIdStr, address] = parts
    try {
      const chainId = parseInt(chainIdStr, 10)
      // ✅ 使用 getBackendChainInfoFromChainId 来获取链信息并验证链 ID
      const chainInfo = getBackendChainInfoFromChainId(chainId)
      if (chainInfo && chainInfo.chain && address) {
        return { chain: chainInfo.chain, address }
      }
    } catch {
      // Invalid chainId format
    }
  }

  // If not in chainId:address format, try to parse as just address
  // This requires chain context, so return null
  return null
}

/**
 * Create token ID from chain and address
 * Formats as "chainId:address" for consistency
 *
 * @param chain - Chain enum value
 * @param address - Token address
 * @returns Token ID string
 */
export function createTokenId(chain: Chain, address: Maybe<string>): string {
  const chainId = getChainId(chain)
  const normalizedAddress = normalizeAddressForCache(chain, address) || address || ''
  return `${chainId}:${normalizedAddress}`
}

/**
 * Get native currency information for a chain
 *
 * ✅ 使用 getNativeCurrencyInfo 来获取原生货币信息
 * Uses getNativeCurrencyInfo to get native currency information
 *
 * @param chain - Chain enum value
 * @returns Native currency information matching frontend UniverseChainInfo.nativeCurrency
 *
 * @example
 * ```typescript
 * const nativeCurrency = getChainNativeCurrencyInfo(ChainEnum.Ethereum)
 * // Returns: { name: 'Ethereum', symbol: 'ETH', decimals: 18, address: DEFAULT_NATIVE_ADDRESS, logo: '' }
 * ```
 */
export function getChainNativeCurrencyInfo(chain: Chain): NativeCurrencyInfo {
  return getNativeCurrencyInfo(chain)
}

/**
 * Get wrapped native currency information for a chain
 *
 * ✅ 使用 getWrappedNativeCurrencyInfo 来获取包装原生货币信息
 * Uses getWrappedNativeCurrencyInfo to get wrapped native currency information
 *
 * @param chain - Chain enum value
 * @returns Wrapped native currency information matching frontend UniverseChainInfo.wrappedNativeCurrency
 *
 * @example
 * ```typescript
 * const wrappedNative = getChainWrappedNativeCurrencyInfo(ChainEnum.Ethereum)
 * // Returns: { name: 'Wrapped Ether', symbol: 'WETH', decimals: 18, address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' }
 * ```
 */
export function getChainWrappedNativeCurrencyInfo(chain: Chain): WrappedNativeCurrencyInfo {
  return getWrappedNativeCurrencyInfo(chain)
}

/**
 * Get complete chain information for a chain
 *
 * ✅ 使用 getBackendChainInfo 来获取完整的链信息
 * Uses getBackendChainInfo to get complete chain information
 *
 * @param chain - Chain enum value
 * @param chainId - Optional chain ID (will be derived from chain if not provided)
 * @returns Complete chain information matching frontend UniverseChainInfo structure
 *
 * @example
 * ```typescript
 * const chainInfo = getChainInfo(ChainEnum.Ethereum)
 * // Returns: Partial<UniverseChainInfo> with chain configuration
 * ```
 */
export function getChainInfo(chain: Chain, chainId?: number): Partial<UniverseChainInfo> {
  return getBackendChainInfo(chain, chainId)
}

/**
 * Get complete chain information from chain ID
 *
 * ✅ 使用 getBackendChainInfoFromChainId 来从 chainId 获取链信息
 * Uses getBackendChainInfoFromChainId to get chain information from chainId
 *
 * @param chainId - Chain ID (number)
 * @returns Complete chain information matching frontend UniverseChainInfo structure, or null if chain not found
 *
 * @example
 * ```typescript
 * const chainInfo = getChainInfoFromChainId(1)
 * // Returns: Partial<UniverseChainInfo> for Ethereum, or null if not found
 * ```
 */
export function getChainInfoFromChainId(chainId: number): Partial<UniverseChainInfo> | null {
  return getBackendChainInfoFromChainId(chainId)
}

/**
 * Batch validate contract inputs with detailed results
 * Returns validation results with error information for each contract
 *
 * @param contracts - Array of contract inputs to validate
 * @returns Array of validation results with isValid flag and optional error
 */
export function validateContractInputsBatch(
  contracts: ContractInput[],
): ContractValidationResult[] {
  const results: ContractValidationResult[] = []

  for (let i = 0; i < contracts.length; i++) {
    const contract = contracts[i]
    if (!contract || typeof contract !== 'object') {
      results.push({
        index: i,
        isValid: false,
        error: 'Invalid contract object',
      })
      continue
    }

    try {
      const chain = validateChain(contract.chain, `contracts[${i}].chain`)
      const address =
        !contract.address || contract.address === ''
          ? getNativeAddress(chain)
          : validateAddress(contract.address, `contracts[${i}].address`)

      results.push({
        index: i,
        isValid: true,
        contract: {
          chain,
          address,
        },
      })
    } catch (error) {
      results.push({
        index: i,
        isValid: false,
        error: error instanceof Error ? error.message : 'Unknown validation error',
      })
    }
  }

  return results
}

/**
 * Group addresses by chain
 * Useful for batch processing operations
 *
 * @param chainAddressPairs - Array of { chain, address } pairs
 * @returns Map of addresses grouped by chain
 */
export function groupAddressesByChain(
  chainAddressPairs: Array<{ chain: Chain; address: Maybe<string> }>,
): Map<Chain, string[]> {
  const grouped = new Map<Chain, string[]>()

  for (const { chain, address } of chainAddressPairs) {
    const normalized = normalizeAddressForCache(chain, address)
    if (!normalized) {
      continue
    }

    if (!grouped.has(chain)) {
      grouped.set(chain, [])
    }
    grouped.get(chain)!.push(normalized)
  }

  // Deduplicate addresses per chain
  for (const [chain, addresses] of grouped.entries()) {
    grouped.set(chain, deduplicateAddresses(addresses, chain))
  }

  return grouped
}

/**
 * Check if all addresses are valid
 * Returns true only if all addresses pass validation
 *
 * @param addresses - Array of addresses to validate
 * @param chain - Chain to use for validation
 * @returns True if all addresses are valid
 */
export function areAllAddressesValid(addresses: Array<Maybe<string>>, chain: Chain): boolean {
  return addresses.every((address) => {
    if (!address) {
      return false
    }
    return isValidAddress(address, chain)
  })
}

/**
 * Get invalid addresses from an array
 * Returns addresses that fail validation
 *
 * @param addresses - Array of addresses to check
 * @param chain - Chain to use for validation
 * @returns Array of invalid addresses
 */
export function getInvalidAddresses(
  addresses: Array<Maybe<string>>,
  chain: Chain,
): Array<Maybe<string>> {
  return addresses.filter((address) => {
    if (!address) {
      return true
    }
    return !isValidAddress(address, chain)
  })
}

/**
 * Filter tokens with valid chain+address pairs.
 * Removes tokens where the address format does not match the chain (e.g. Solana chain with 0x address, or EVM chain with base58).
 * Use at data aggregation points (getLocalTokens, extractTokensFromPools, topTokens, etc.) to prevent invalid tokens from reaching resolvers.
 *
 * @param tokens - Array of token-like objects with chain/chainId and address
 * @returns Filtered array with only valid chain+address pairs
 */
export function filterTokensWithValidChainAddress<
  T extends {
    chain?: Chain | number | string
    chainId?: number
    address?: string | null
    id?: string
  },
>(tokens: T[]): T[] {
  return tokens.filter((token) => {
    const idStr = typeof token.id === 'string' ? token.id : ''
    const addr = token.address ?? (idStr.includes(':') ? idStr.split(':')[1] : undefined)
    if (!addr) {
      return false
    }

    const chain = resolveGraphqlChainFromTokenFields(token.chain, token.chainId)
    if (!chain) {
      return false
    }

    return isValidAddress(addr, chain)
  })
}

/**
 * Filter simple { chain, address } tokens.
 * Use for extractTokensFromPools result and similar structures.
 */
export function filterTokenPairsWithValidChainAddress(
  pairs: Array<{ chain: Chain; address: string }>,
): Array<{ chain: Chain; address: string }> {
  return pairs.filter((t) => t.chain && t.address && isValidAddress(t.address, t.chain))
}

/**
 * Validate that an address format matches the chain (EVM 0x… vs Solana Base58).
 * Use at GraphQL egress boundaries (tokenProjects nested tokens) to block cross-chain mismatches.
 */
export function isTokenAddressValidForChain(chain: Chain, address: string): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  return isValidAddress(address, chain)
}

/** Base64 blobs that are not Spore `Token:…` ids — often corrupt upstream project token refs. */
export function looksLikeCorruptedBase64ContractRef(value: string): boolean {
  const trimmed = value.trim()
  // Solana Base58 mints use the same alphabet subset but not + / = padding.
  if (!trimmed.includes('+') && !trimmed.includes('/') && !trimmed.endsWith('=')) {
    return false
  }
  if (isSporeTokenGlobalId(trimmed)) {
    return false
  }
  if (trimmed.length < 16 || trimmed.length > 128) {
    return false
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(trimmed)) {
    return false
  }
  try {
    const decoded = Buffer.from(trimmed, 'base64').toString('utf8')
    return !decoded.startsWith('Token:')
  } catch {
    return true
  }
}

/**
 * Validates nested TokenProject.tokens entries before GraphQL resolves Token.* subfields.
 * Drops Spore global ids, corrupt base64 refs, and cross-chain address format mismatches.
 */
export function isValidTokenProjectNestedToken(
  chain: string | null | undefined,
  address: string | null | undefined,
  standard?: string | null,
): boolean {
  if (!chain) {
    return false
  }
  if (standard === 'NATIVE') {
    return true
  }
  if (address == null || address === '') {
    return false
  }
  if (isSporeTokenGlobalId(address) || looksLikeCorruptedBase64ContractRef(address)) {
    return false
  }
  const validatedChain: Chain | null = resolveGraphqlChainFromTokenFields(chain)
  if (!validatedChain) {
    return false
  }
  if (isNativeTokenAddress(address, validatedChain)) {
    return true
  }
  return isTokenAddressValidForChain(validatedChain, address)
}

type TokenProjectLike = {
  tokens?: Array<{
    chain?: string | null
    address?: string | null
    standard?: string | null
  } | null> | null
}

/**
 * Drop nested tokenProjects tokens whose address format does not match their chain
 * (e.g. Solana Base58 listed under ETHEREUM). Prevents frontend `new Token()` crashes.
 * Preserves null entries for GraphQL [TokenProject] list results.
 * Official gateway native gas tokens use `address: null` + `standard: NATIVE` — keep those.
 */
export function filterTokenProjectsWithValidChainAddress<T extends TokenProjectLike>(
  projects: ReadonlyArray<T | null>,
): Array<T | null> {
  return projects.map((project) => {
    if (!project?.tokens?.length) {
      return project
    }
    const tokens = project.tokens.filter((token) => {
      if (!token?.chain) {
        return false
      }
      if (token.standard === 'NATIVE') {
        return true
      }
      if (token.address == null || token.address === '') {
        return false
      }
      const chain = resolveGraphqlChainFromTokenFields(token.chain)
      if (!chain) {
        return false
      }
      if (isNativeTokenAddress(token.address, chain)) {
        return true
      }
      return isTokenAddressValidForChain(chain, token.address)
    })
    return { ...project, tokens } as T
  })
}

/**
 * Normalize address ensuring it's safe for cache operations
 * Returns normalized address or throws ValidationError
 *
 * @param chain - Chain enum value
 * @param address - Token address, symbol, or native placeholder
 * @param fieldName - Field name for error messages (default: 'address')
 * @returns Normalized address
 * @throws ValidationError if address cannot be normalized
 */
export function normalizeAddressStrict(
  chain: Chain,
  address: Maybe<string>,
  fieldName = 'address',
): string {
  const normalized = normalizeAddressForCache(chain, address)
  if (!normalized) {
    throw new ValidationError(fieldName, address, 'Failed to normalize address')
  }

  if (!isValidAddress(normalized, chain)) {
    throw new ValidationError(fieldName, address, 'Invalid address format after normalization')
  }

  return normalized
}

// ============================================================================
// Unified Address Validator Interface
// ============================================================================

/**
 * Unified Address Validator Interface Type
 * 统一的地址验证器接口类型定义
 */
export interface AddressValidatorInterface {
  // Core Normalization
  normalize: typeof normalizeAddressForCache
  normalizeWithMetadata: typeof normalizeAddressWithMetadata
  normalizeStrict: typeof normalizeAddressStrict
  normalizeSafe: typeof normalizeAddressForCacheSafe
  normalizeNative: typeof normalizeNativeAddress
  normalizeToken: typeof normalizeTokenAddress

  // Validation
  isValid: typeof isValidAddress
  validateSafe: typeof validateAddressSafe
  validate: typeof validateAddress
  validateForChain: typeof validateAddressForChain

  // Native Token
  isNative: typeof isNativeTokenAddress
  isNativePlaceholder: typeof isNativePlaceholder
  getNativeAddress: typeof getNativeAddress
  getBackendNativeAddress: typeof getBackendNativeAddress
  getWrappedNative: typeof getWrappedNativeAddress
  getWrappedNativeByChain: typeof getWrappedNativeAddressByChain
  getWrappedNativeByChainId: typeof getWrappedNativeAddressByChainId // Async: get wrapped native address by chainId
  /** 需要整条链信息时用：与 packages/sdk-core entities/types 一致的 ChainAddressInfo */
  getChainAddressInfo: typeof getChainAddressInfo
  /** 与 SDK weth9.ts 精准映射：按 chainId 取 WETH9[chainId] 形态（含 name），无则 null */
  getWeth9ForChainId: typeof getWeth9ForChainId
  /** 包装原生代币信息（优先 WETH9_BY_CHAIN_ID），用于 quote route 等 */
  getWrappedNativeTokenInfoForRoute: typeof getWrappedNativeTokenInfoForRoute
  /** 与 SDK NativeCurrency.equals 一致：同一 chainId 即等价 */
  nativeCurrencyEquals: typeof nativeCurrencyEquals
  /** 与 SDK Token.equals 一致：同一 chainId 且同一 address（忽略大小写）即等价 */
  tokenEquals: typeof tokenEquals
  /** 与 SDK Token.sortsBefore 一致：同一链上 address 小写字典序，用于 token0/token1 排序 */
  tokenSortsBefore: typeof tokenSortsBefore
  getNativeVariants: typeof getNativeAddressVariants
  getPriceAddress: typeof getPriceFetchAddress
  mapNativePlaceholder: typeof mapNativePlaceholderToAddress // Map NATIVE placeholder to actual address
  /** GraphQL token 专用：仅解析 null/空为 native，与前端 currencyIdToGraphQLAddress 一致 */
  resolveGraphQLTokenAddress: typeof resolveGraphQLTokenAddress
  /** 是否「仅 chain」查询：用于调用方统一 getLocalToken(chain) vs getLocalToken(chain, address) */
  isChainOnlyForLookup: typeof isChainOnlyForLookup
  /** Parse Currency: Trading API（0x0000）、内部匹配；GraphQL 请用 resolveGraphQLTokenAddress */
  parseCurrency: typeof parseCurrency

  // Stablecoin
  isStablecoin: typeof isStablecoinAddress
  getStablecoin: typeof getStablecoinAddress

  // Native Asset Symbols (Uniswap Routing API)
  isNativeAssetSymbol: typeof isNativeAssetSymbol
  nativeAssetSymbolToAddress: typeof nativeAssetSymbolToAddress
  /** 规范化 token 用于缓存键（route、quote:tokenInfo 等） */
  normalizeTokenForCacheKey: typeof normalizeTokenForCacheKey

  // Comparison & Matching
  compare: typeof compareAddresses
  matchesAny: typeof addressMatchesAny
  getVariants: typeof getAddressVariants

  // Utilities
  formatDisplay: typeof formatAddressDisplay
  isZero: typeof isZeroAddress
  isContract: typeof isContractAddress
  sanitize: typeof sanitizeAddress
  sanitizePool: typeof sanitizePoolAddress
  isUnknownTokenSymbol: typeof isUnknownTokenSymbol

  // Batch Processing
  batch: {
    normalize: typeof normalizeAddressesBatch
    groupByChain: typeof groupAddressesByChain
    validateContracts: typeof validateContractInputsBatch
    filterValid: typeof filterValidAddresses
    getInvalid: typeof getInvalidAddresses
    areAllValid: typeof areAllAddressesValid
    deduplicate: typeof deduplicateAddresses
  }

  // Token ID
  parseTokenId: typeof parseTokenId
  createTokenId: typeof createTokenId

  // Chain Utilities
  isSolana: typeof isSolanaChain
  /** 无 V3 子图语义时 isV3SubgraphStale 返回 null */
  isChainApplicableForV3SubgraphStaleness: typeof isChainApplicableForV3SubgraphStaleness
  supportsLocalData: typeof isSupportedChainForLocalData
  validateChain: typeof validateChain
  validateChainWithWarning: typeof validateChainWithWarning
  validateChainFromChainId: typeof validateChainFromChainId
  validateChainFromChainIdSafe: typeof validateChainFromChainIdSafe

  // Contract Validation
  validateContracts: typeof validateContractInputs

  // Pool Address
  validatePool: typeof validatePoolAddress
  validateV4PoolId: typeof validateV4PoolId

  // General Validation
  validatePagination: typeof validatePagination
  validateTimestamp: typeof validateTimestamp
  validateNumeric: typeof validateNumericValue
  validateTokenPair: typeof validateTokenPair

  // Error Class
  ValidationError: typeof ValidationError
}

/**
 * Unified Address Validator
 *
 * 统一的地址验证和规范化接口，提供所有地址相关功能的单一入口点。
 * 只需要导入这个对象，就能访问所有地址验证、规范化和管理功能。
 *
 * ## 使用方式
 *
 * ```typescript
 * import { AddressValidator } from './validation.js'
 *
 * // 规范化地址
 * const normalized = AddressValidator.normalize(ChainEnum.Ethereum, 'NATIVE')
 *
 * // 验证地址
 * const isValid = AddressValidator.isValid('0x123...', ChainEnum.Ethereum)
 *
 * // 批量处理
 * const results = AddressValidator.batch.normalize([...])
 *
 * // 地址比较
 * const isEqual = AddressValidator.compare('0xABC...', '0xabc...', ChainEnum.Ethereum)
 * ```
 *
 * ## 功能分类
 *
 * - **核心规范化**: `normalize`, `normalizeWithMetadata`, `normalizeStrict`, `normalizeSafe`
 * - **验证函数**: `isValid`, `validateSafe`, `validate`, `validateForChain`
 * - **原生 Token**: `isNative`, `getNativeAddress`, `getWrappedNative`, `getNativeVariants`
 * - **稳定币**: `isStablecoin`, `getStablecoin`
 * - **地址比较**: `compare`, `matchesAny`, `getVariants`
 * - **批量处理**: `batch.normalize`, `batch.groupByChain`, `batch.validateContracts`
 * - **工具函数**: `formatDisplay`, `isZero`, `isContract`, `sanitize`
 * - **Token ID**: `parseTokenId`, `createTokenId`
 * - **链工具**: `isSolana`, `supportsLocalData`, `validateChain`
 *
 * @see ADDRESS_VALIDATOR_API.md for complete API documentation
 */
export const AddressValidator: AddressValidatorInterface & {
  ValidationError: typeof ValidationError
} = {
  ValidationError,
  // ========================================================================
  // Core Normalization Functions
  // ========================================================================

  /**
   * Normalize address for cache operations
   */
  normalize: normalizeAddressForCache,

  /**
   * Normalize address with metadata
   */
  normalizeWithMetadata: normalizeAddressWithMetadata,

  /**
   * Normalize address strictly (throws on error)
   */
  normalizeStrict: normalizeAddressStrict,

  /**
   * Normalize address safely (returns null on error)
   */
  normalizeSafe: normalizeAddressForCacheSafe,

  /**
   * Normalize native address
   */
  normalizeNative: normalizeNativeAddress,

  /**
   * Normalize token address (handles symbols, placeholders, etc.)
   */
  normalizeToken: normalizeTokenAddress,

  // ========================================================================
  // Validation Functions
  // ========================================================================

  /**
   * Check if address is valid
   */
  isValid: isValidAddress,

  /**
   * Validate address safely (returns result object)
   */
  validateSafe: validateAddressSafe,

  /**
   * Validate address strictly (throws on error)
   */
  validate: validateAddress,

  /**
   * Validate address for specific chain
   */
  validateForChain: validateAddressForChain,

  // ========================================================================
  // Native Token Functions
  // ========================================================================

  /**
   * Check if address is native token
   */
  isNative: isNativeTokenAddress,

  /**
   * Check if address is native placeholder (NATIVE, native, etc.)
   */
  isNativePlaceholder,

  /**
   * Get native token address by chain（与前端 getNativeAddress(chainId) 一致）
   */
  getNativeAddress,

  /**
   * Get backend native address
   */
  getBackendNativeAddress,

  /**
   * Get wrapped native address (returns null if not available)
   */
  getWrappedNative: getWrappedNativeAddress,

  /**
   * Get wrapped native address by chain (always returns a value, uses default if not found)
   */
  getWrappedNativeByChain: getWrappedNativeAddressByChain,

  /**
   * Get wrapped native address by chainId (async, uses chainId instead of Chain enum)
   */
  getWrappedNativeByChainId: getWrappedNativeAddressByChainId,

  /**
   * 需要整条链信息时用：返回与 packages/sdk-core entities/types 一致的 ChainAddressInfo（chainId、nativeAddress、wrappedAddress、wrappedSymbol、decimals）
   */
  getChainAddressInfo,

  /**
   * 与 SDK weth9.ts 精准映射：按 chainId 返回 WETH9[chainId] 形态（含 name），无则 null
   */
  getWeth9ForChainId,

  /**
   * 包装原生代币信息（优先 WETH9_BY_CHAIN_ID），用于 quote route 等
   */
  getWrappedNativeTokenInfoForRoute,

  /**
   * 与 SDK NativeCurrency.equals 一致：两条链原生货币等价当且仅当 chainId 相同
   */
  nativeCurrencyEquals,

  /**
   * 与 SDK Token.equals 一致：两代币等价当且仅当 chainId 相同且 address 相同（小写比较）
   */
  tokenEquals,

  /**
   * 与 SDK Token.sortsBefore 一致：同一链上 address 小写字典序，用于 token0 < token1 排序
   */
  tokenSortsBefore,

  /**
   * Get all native address variants
   */
  getNativeVariants: getNativeAddressVariants,

  /**
   * Get price fetch address (wrapped for native tokens)
   */
  getPriceAddress: getPriceFetchAddress,

  /**
   * Map NATIVE placeholder to actual native token address for a given chain
   */
  mapNativePlaceholder: mapNativePlaceholderToAddress,

  /**
   * GraphQL token(chain, address) 专用：仅解析 null/undefined/'' 为 native
   */
  resolveGraphQLTokenAddress,

  isChainOnlyForLookup,

  /**
   * Parse Currency (Trading API 0x0000、内部匹配)
   */
  parseCurrency,

  // ========================================================================
  // Stablecoin Functions
  // ========================================================================

  /**
   * Check if address is stablecoin
   */
  isStablecoin: isStablecoinAddress,

  /**
   * Get stablecoin address by symbol
   */
  getStablecoin: getStablecoinAddress,

  // ========================================================================
  // Native Asset Symbols (Uniswap Routing API)
  // ========================================================================

  /**
   * Check if a string is a native asset symbol (ETH, MATIC, BNB, AVAX, MON)
   * Used by Uniswap Routing API
   */
  isNativeAssetSymbol,

  /**
   * Convert native asset symbol to native token address based on chain
   * Maps native asset symbols (ETH, MATIC, BNB, AVAX, MON) to the chain's native token address
   */
  nativeAssetSymbolToAddress,
  normalizeTokenForCacheKey,

  // ========================================================================
  // Address Comparison & Matching
  // ========================================================================

  /**
   * Compare two addresses
   */
  compare: compareAddresses,

  /**
   * Check if address matches any in array
   */
  matchesAny: addressMatchesAny,

  /**
   * Get all address variants for matching
   */
  getVariants: getAddressVariants,

  // ========================================================================
  // Address Utilities
  // ========================================================================

  /**
   * Format address for display
   */
  formatDisplay: formatAddressDisplay,

  /**
   * Check if address is zero address
   */
  isZero: isZeroAddress,

  /**
   * Check if address is contract address
   */
  isContract: isContractAddress,

  /**
   * Sanitize address (filter invalid formats)
   */
  sanitize: sanitizeAddress,

  /**
   * Sanitize pool address
   */
  sanitizePool: sanitizePoolAddress,

  /**
   * Check if token symbol is UNKNOWN
   */
  isUnknownTokenSymbol,

  // ========================================================================
  // Batch Processing Functions
  // ========================================================================
  batch: {
    /**
     * Batch normalize addresses
     */
    normalize: normalizeAddressesBatch,

    /**
     * Group addresses by chain
     */
    groupByChain: groupAddressesByChain,

    /**
     * Validate contract inputs
     */
    validateContracts: validateContractInputsBatch,

    /**
     * Filter valid addresses
     */
    filterValid: filterValidAddresses,

    /**
     * Get invalid addresses
     */
    getInvalid: getInvalidAddresses,

    /**
     * Check if all addresses are valid
     */
    areAllValid: areAllAddressesValid,

    /**
     * Deduplicate addresses
     */
    deduplicate: deduplicateAddresses,
  },

  // ========================================================================
  // Token ID Functions
  // ========================================================================

  /**
   * Parse token ID
   */
  parseTokenId,

  /**
   * Create token ID
   */
  createTokenId,

  // ========================================================================
  // Chain Utilities
  // ========================================================================

  /**
   * Check if chain is Solana
   */
  isSolana: isSolanaChain,

  isChainApplicableForV3SubgraphStaleness,

  /**
   * Check if chain supports local data
   */
  supportsLocalData: isSupportedChainForLocalData,

  /**
   * Validate chain
   */
  validateChain,

  /**
   * Validate chain with warning
   */
  validateChainWithWarning,

  /**
   * Validate chainId from external request and convert to Chain enum
   */
  validateChainFromChainId,

  /**
   * Validate chainId from external request (safe version, returns null on error)
   */
  validateChainFromChainIdSafe,

  // ========================================================================
  // Contract Validation
  // ========================================================================

  /**
   * Validate contract inputs
   */
  validateContracts: validateContractInputs,

  // ========================================================================
  // Pool Address Functions
  // ========================================================================

  /**
   * Validate pool address
   */
  validatePool: validatePoolAddress,

  /**
   * Validate V4 pool ID
   */
  validateV4PoolId,

  // ========================================================================
  // General Validation
  // ========================================================================

  /**
   * Validate pagination
   */
  validatePagination,

  /**
   * Validate timestamp
   */
  validateTimestamp,

  /**
   * Validate numeric value
   */
  validateNumeric: validateNumericValue,

  /**
   * Validate token pair
   */
  validateTokenPair,

  // ========================================================================
  // Error Class
  // ========================================================================

  /**
   * Validation error class for address validation errors
   */
} as const

/**
 * Default export for convenience
 * Allows: import AddressValidator from './validation.js'
 */
export default AddressValidator

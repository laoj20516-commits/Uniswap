/**
 * Quote Service Addresses
 *
 * Chain address configurations for UniswapX orders
 * Provides Permit2, Reactor, and Cosigner addresses for different chains and versions
 *
 * ✅ 与前端交易地址完全一致，统一管理链地址
 * ✅ 数据来源：Permit2/Reactor 来自 @laotl5342/uniswapx-sdk；Universal Router 来自 @laotl5342/universal-router/deploy-addresses
 * ✅ 原生/0x0000：本文件提供 getWrappedNativeAddress(chainId)、NATIVE_TOKEN_ADDRESS（DEFAULT_NATIVE_ADDRESS）；
 *    池子查池时 0x0000...→WETH 由 currencyForPools.resolveCurrencyForPoolLookup 统一处理（见 quoteService.ts）。
 * 事实来源（前端）：
 * - packages/uniswap/src/features/chains/chainInfo.ts（DEFAULT_NATIVE_ADDRESS、wrappedNativeCurrency.address、nativeCurrency.address）
 * - packages/uniswap/src/features/chains/types.ts（UniverseChainId、SUPPORTED_CHAIN_IDS、ALL_CHAIN_IDS）
 * - packages/uniswap/src/constants/addresses.ts（getNativeAddress、getWrappedNativeAddress）
 * - packages/uniswap/src/data/types.ts（通用数据类型）
 * - packages/uniswap/src/data/apiClients/tradingApi/*（Trading API 请求使用 ChainId / tokenInChainId / tokenOutChainId）
 *
 * 后端统一数据源：server/src/constants/chainAddresses.ts（WRAPPED_NATIVE_CURRENCY_ADDRESSES、WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID、ALL_CHAIN_IDS、getWrappedNativeAddressByChainId）
 * - 支持的链与 chainAddresses.ALL_CHAIN_IDS 一致，另加 chainId 143（Wormhole 桥接代币虚拟链，需按 token 解析实际链）
 */

import { getLogger } from '../utils/logger.js'
import { ChainId } from '../types/tradingApi.js'
import {
  getWrappedNativeAddressByChainId,
  DEFAULT_NATIVE_ADDRESS,
  ALL_CHAIN_IDS as CHAIN_ADDRESSES_ALL_CHAIN_IDS,
  isUniverseChainId,
} from '../constants/chainAddresses.js'
import { getBridgeTokenAddressByChain } from './chainInfoService.js'
import { getPermit2, getReactor, OrderType } from '@laotl5342/uniswapx-sdk'
import {
  PERMIT2_ADDRESS as PERMIT2_ADDRESS_FALLBACK,
  getUniversalRouterAddress as getUniversalRouterAddressFromPackage,
  type UniversalRouterVersion,
} from '@laotl5342/universal-router'

// Re-export for consumers (universalRouterEncodeService, tradingApi, etc.)
export type { UniversalRouterVersion }
export const getUniversalRouterAddress = getUniversalRouterAddressFromPackage

/** Cosigner 地址（V2）；@laotl5342/uniswapx-sdk 未导出，保留为常量 */
const COSIGNER_ADDRESS = '0x4449Cd34d1eb1FEDCF02A1Be3834FfDe8E6A6180'

/** SDK 未配置时的 Reactor V1/V3 回退地址（mainnet Dutch） */
const REACTOR_V1_FALLBACK = '0x6000da47483062A0D734Ba3dc7576Ce6A0B645C4'
/** SDK 未配置时的 Reactor V2 回退地址（mainnet Dutch_V2） */
const REACTOR_V2_FALLBACK = '0x3867393cC6EA7b0414C2c3e1D9fe7cEa987Fd066'

/**
 * 获取 Wormhole 桥接代币的实际链 ID（从 chainified list 的 bridgeInfo 解析）
 *
 * ⚠️ 注意：chainId 143 是虚拟链，不同的桥接代币可能指向不同的实际链
 *
 * @param tokenAddress - Token 地址（可选，如果提供则从 bridgeInfo 获取实际链）
 * @returns 实际链 ID，如果无法确定则返回 null
 */
export async function getActualChainIdForWormholeToken(tokenAddress?: string): Promise<number | null> {
  if (!tokenAddress) {
    return null
  }

  try {
    // 从 chainified list（tokenlist.json）的 bridgeInfo 解析，不依赖 getLocalTokens（精准替换，见 quoteDataService）
    const { getTokensForQuote } = await import('./quoteDataService.js')
    const tokens = await getTokensForQuote()
    const lowerAddress = tokenAddress.toLowerCase()

    const token = tokens.find((t) => {
      const tokenChainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId || 0), 10)
      const tAddress = t.address?.toLowerCase()
      return tokenChainId === 143 && tAddress === lowerAddress
    })

    if (!token) {
      getLogger().debug('quoteService.addresses', 'getActualChainIdForWormholeToken', 'Token not found in chainified list', {
        chainId: 143,
        tokenAddress,
      })
      return null
    }

    // 从 bridgeInfo 中提取实际链 ID
    const bridgeInfo = (token.extensions as Record<string, unknown>)?.['bridgeInfo'] as Record<string, { tokenAddress: string }> | undefined

    if (!bridgeInfo || typeof bridgeInfo !== 'object') {
      getLogger().debug('quoteService.addresses', 'getActualChainIdForWormholeToken', 'No bridgeInfo found', {
        chainId: 143,
        tokenAddress,
        tokenSymbol: token.symbol,
      })
      return null
    }

    // 获取 bridgeInfo 中的第一个链 ID（通常是实际链）
    const bridgedChainId = Object.keys(bridgeInfo)[0]
    if (!bridgedChainId) {
      getLogger().debug('quoteService.addresses', 'getActualChainIdForWormholeToken', 'No bridged chainId found in bridgeInfo', {
        chainId: 143,
        tokenAddress,
        bridgeInfo,
      })
      return null
    }

    const actualChainId = parseInt(bridgedChainId, 10)
    if (isNaN(actualChainId)) {
      getLogger().debug('quoteService.addresses', 'getActualChainIdForWormholeToken', 'Invalid bridged chainId', {
        chainId: 143,
        tokenAddress,
        bridgedChainId,
      })
      return null
    }

    getLogger().debug('quoteService.addresses', 'getActualChainIdForWormholeToken', 'Found actual chainId from bridgeInfo', {
      virtualChainId: 143,
      tokenAddress,
      actualChainId,
      tokenSymbol: token.symbol,
    })

    return actualChainId
  } catch (error) {
    getLogger().debug('quoteService.addresses', 'getActualChainIdForWormholeToken', 'Failed to get actual chainId from bridgeInfo', {
      tokenAddress,
      error: error instanceof Error ? error.message : String(error),
    })
  }

  return null
}
/**
 * 桥接代币地址
 */
export const BRIDGE_TOKEN_ADDRESS = getBridgeTokenAddressByChain(ChainId._143, 'UsdcWormholeEthereum')
/**
 * 原生代币地址（与前端格式一致）
 * 用于表示原生代币（ETH, MATIC, BNB 等）
 * ✅ 使用前端格式（DEFAULT_NATIVE_ADDRESS），与前端保持一致
 */
export const NATIVE_TOKEN_ADDRESS = DEFAULT_NATIVE_ADDRESS

// ============================================================================
// 常量定义（仅保留无包来源或回退用）
// ============================================================================

/**
 * 支持的链 ID 列表（与前端 UniverseChainId / chainAddresses.ALL_CHAIN_IDS 一致 + Wormhole 143）
 * 用于地址查询（Permit2 / Reactor / getWrappedNativeAddress）；与 packages/uniswap chainInfo + types 对齐
 */
const SUPPORTED_CHAIN_IDS: readonly ChainId[] = [
  ...new Set([...CHAIN_ADDRESSES_ALL_CHAIN_IDS, ChainId._143]),
] as const


/**
 * DUTCH_V3 主要链 ID（Arbitrum One）
 */
const DUTCH_V3_PRIMARY_CHAIN_ID = ChainId._42161



// ============================================================================
// 类型定义
// ============================================================================

export interface ChainAddressesV1 {
  permit2Address: string
  reactor: string
}

export interface ChainAddressesV2 {
  permit2Address: string
  reactor: string
  cosigner: string
}

export interface ChainAddressesV3 {
  permit2Address: string
  reactor: string
}

// ============================================================================
// 地址验证
// ============================================================================

/**
 * 验证地址格式（Ethereum 地址）
 */
function isValidAddress(address: string): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  // 检查是否为有效的以太坊地址格式（0x 开头，42 字符）
  return /^0x[a-fA-F0-9]{40}$/.test(address)
}

/**
 * 验证并记录地址
 */
function validateAndLogAddress(
  functionName: string,
  chainId: number,
  addressType: string,
  address: string
): void {
  if (!isValidAddress(address)) {
    getLogger().warn('quoteService.addresses', functionName, `Invalid ${addressType} address for chain ${chainId}`, {
      chainId,
      addressType,
      address,
    })
  }
}

/**
 * 验证链 ID 是否有效且受支持
 * 使用 Trading API 的 ChainId 枚举和统一的验证函数
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @returns 如果链 ID 有效且受支持则返回 true
 */
function isValidChainId(chainId: number | ChainId): boolean {
  const id = chainId as number
  if (!id || id <= 0 || !Number.isInteger(id)) {
    return false
  }
  // 与 chainAddresses.isUniverseChainId 一致，或为 Wormhole 虚拟链 143
  return isUniverseChainId(id) || id === ChainId._143 || id === ChainId._196
}

/**
 * 规范化 Trading API ChainId，用于地址查询
 *
 * ⚠️ 对于 chainId 143（Wormhole 桥接代币虚拟链），不能直接映射到固定链
 * 因为不同的 Wormhole 桥接代币可能指向不同的实际链（通过 bridgeInfo 确定）
 *
 * 此函数用于获取地址配置，对于 chainId 143：
 * - 如果提供了 tokenAddress，会尝试从 bridgeInfo 获取实际链 ID
 * - 如果没有 tokenAddress，无法确定实际链，会记录警告并返回 null（调用方需要处理）
 *
 * 注意：此函数主要用于地址配置查询，对于需要 token 信息的场景，
 * 应该使用 getBridgedTokenActualAddress 来获取实际链 ID
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param functionName - 调用方函数名（用于日志）
 * @param tokenAddress - 可选的 token 地址（用于 chainId 143 时获取实际链）
 * @returns 规范化后的 Trading API ChainId，如果 chainId 是 143 且无法确定实际链则返回 null
 */
async function normalizeTradingApiChainId(
  chainId: number | ChainId,
  functionName: string,
  tokenAddress?: string
): Promise<ChainId | null> {
  const chainIdEnum = chainId as ChainId

  if (chainIdEnum === ChainId._143) {
    // ⚠️ chainId 143 是虚拟链，不能直接映射到固定链
    // 尝试从 bridgeInfo 获取实际链 ID
    if (tokenAddress) {
      const actualChainId = await getActualChainIdForWormholeToken(tokenAddress)
      if (actualChainId !== null) {
        getLogger().debug('quoteService.addresses', functionName,
          `Mapping chainId 143 to actual chainId ${actualChainId} from bridgeInfo`, {
          originalChainId: chainIdEnum,
          tokenAddress,
          actualChainId,
        })
        return actualChainId as ChainId
      }
    }

    // 如果无法确定实际链，记录警告并返回 null
    getLogger().warn('quoteService.addresses', functionName,
      'chainId 143 (Wormhole bridged tokens) cannot be mapped without token address. ' +
      'Different bridged tokens may point to different actual chains via bridgeInfo. ' +
      'Please provide tokenAddress to get the correct actual chainId.', {
      originalChainId: chainIdEnum,
      tokenAddress: tokenAddress || 'not provided',
      note: 'Use getBridgedTokenActualAddress with token address to get the actual chainId from bridgeInfo',
    })
    return null
  }

  return chainIdEnum
}

/**
 * 创建 V1 地址配置（Permit2 + Reactor Dutch，来自 @laotl5342/uniswapx-sdk，未配置链回退到 mainnet 常量）
 */
function createV1Addresses(chainId: number): ChainAddressesV1 {
  let permit2Address: string
  let reactor: string
  try {
    permit2Address = getPermit2(chainId)
  } catch {
    permit2Address = PERMIT2_ADDRESS_FALLBACK
  }
  try {
    reactor = getReactor(chainId, OrderType.Dutch)
  } catch {
    reactor = REACTOR_V1_FALLBACK
  }
  return { permit2Address, reactor }
}

/**
 * 获取链的 Permit2 和 Reactor 地址（V1）
 *
 * ✅ 统一管理：使用 Trading API ChainId，处理 chainId 143 的特殊情况
 *
 * ⚠️ 对于 chainId 143（Wormhole 桥接代币），必须提供 tokenAddress 才能确定实际链
 * 如果没有提供 tokenAddress，会抛出错误（因为无法确定实际链）
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选的 token 地址（对于 chainId 143 是必需的）
 * @returns Permit2 和 Reactor 地址
 * @throws 如果 chainId 是 143 且没有提供 tokenAddress，或链 ID 不支持，会抛出错误
 */
export async function getChainAddresses(chainId: number | ChainId, tokenAddress?: string): Promise<ChainAddressesV1> {
  const chainIdEnum = chainId as ChainId
  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'getChainAddresses', tokenAddress)

  // ⚠️ 对于 chainId 143，如果没有提供 tokenAddress，无法确定实际链，抛出错误
  if (!actualChainId) {
    throw new Error(
      `chainId 143 (Wormhole bridged tokens) requires tokenAddress to determine the actual chain. ` +
      `Please provide tokenAddress parameter.`
    )
  }

  // 使用公共验证函数
  if (!isValidChainId(actualChainId)) {
    getLogger().warn('quoteService.addresses', 'getChainAddresses', 'Invalid or unsupported chain ID', {
      chainId: chainIdEnum,
      actualChainId,
      supportedChainIds: SUPPORTED_CHAIN_IDS,
    })
    throw new Error(`Unsupported chain ID: ${chainIdEnum}`)
  }

  const result = createV1Addresses(actualChainId as unknown as number)
  // 验证地址格式
  validateAndLogAddress('getChainAddresses', actualChainId as unknown as number, 'permit2Address', result.permit2Address)
  validateAndLogAddress('getChainAddresses', actualChainId as unknown as number, 'reactor', result.reactor)

  return result
}

/**
 * 创建 V2 地址配置（Permit2 + Reactor Dutch_V2 + Cosigner，Reactor 来自 @laotl5342/uniswapx-sdk）
 */
function createV2Addresses(chainId: number): ChainAddressesV2 {
  let permit2Address: string
  let reactor: string
  try {
    permit2Address = getPermit2(chainId)
  } catch {
    permit2Address = PERMIT2_ADDRESS_FALLBACK
  }
  try {
    reactor = getReactor(chainId, OrderType.Dutch_V2)
  } catch {
    reactor = REACTOR_V2_FALLBACK
  }
  return {
    permit2Address,
    reactor,
    cosigner: COSIGNER_ADDRESS,
  }
}

/**
 * 获取链的 Permit2 和 Reactor 地址（V2）
 * V2 使用不同的 Reactor 地址和 cosigner
 *
 * ✅ 统一管理：使用 Trading API ChainId，处理 chainId 143 的特殊情况
 *
 * ⚠️ 对于 chainId 143（Wormhole 桥接代币），必须提供 tokenAddress 才能确定实际链
 * 如果没有提供 tokenAddress，会抛出错误（因为无法确定实际链）
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选的 token 地址（对于 chainId 143 是必需的）
 * @returns Permit2、Reactor V2 和 Cosigner 地址
 * @throws 如果 chainId 是 143 且没有提供 tokenAddress，或链 ID 不支持，会抛出错误
 */
export async function getChainAddressesV2(chainId: number | ChainId, tokenAddress?: string): Promise<ChainAddressesV2> {
  const chainIdEnum = chainId as ChainId
  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'getChainAddressesV2', tokenAddress)

  // ⚠️ 对于 chainId 143，如果没有提供 tokenAddress，无法确定实际链，抛出错误
  if (!actualChainId) {
    throw new Error(
      `chainId 143 (Wormhole bridged tokens) requires tokenAddress to determine the actual chain. ` +
      `Please provide tokenAddress parameter.`
    )
  }

  // 使用公共验证函数
  if (!isValidChainId(actualChainId)) {
    getLogger().warn('quoteService.addresses', 'getChainAddressesV2', 'Invalid or unsupported chain ID', {
      chainId: chainIdEnum,
      actualChainId,
      supportedChainIds: SUPPORTED_CHAIN_IDS,
    })
    throw new Error(`Unsupported chain ID: ${chainIdEnum}`)
  }

  const result = createV2Addresses(actualChainId as unknown as number)

  // 验证地址格式
  validateAndLogAddress('getChainAddressesV2', actualChainId as unknown as number, 'permit2Address', result.permit2Address)
  validateAndLogAddress('getChainAddressesV2', actualChainId as unknown as number, 'reactor', result.reactor)
  validateAndLogAddress('getChainAddressesV2', actualChainId as unknown as number, 'cosigner', result.cosigner)

  return result
}

/**
 * 创建 V3 地址配置（Permit2 + Reactor Dutch，与 V1 相同来源）
 */
function createV3Addresses(chainId: number): ChainAddressesV3 {
  const v1 = createV1Addresses(chainId)
  return { permit2Address: v1.permit2Address, reactor: v1.reactor }
}

/**
 * 获取链的 Reactor 地址（V3）
 * V3 主要在 Arbitrum 上使用，使用不同的 Reactor 地址
 *
 * ✅ 统一管理：使用 Trading API ChainId，处理 chainId 143 的特殊情况
 *
 * ⚠️ 对于 chainId 143（Wormhole 桥接代币），必须提供 tokenAddress 才能确定实际链
 * 如果没有提供 tokenAddress，会抛出错误（因为无法确定实际链）
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选的 token 地址（对于 chainId 143 是必需的）
 * @returns Permit2 和 Reactor V3 地址
 * @throws 如果 chainId 是 143 且没有提供 tokenAddress，或链 ID 不支持，会抛出错误
 */
export async function getChainAddressesV3(chainId: number | ChainId, tokenAddress?: string): Promise<ChainAddressesV3> {
  const chainIdEnum = chainId as ChainId
  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'getChainAddressesV3', tokenAddress)

  // ⚠️ 对于 chainId 143，如果没有提供 tokenAddress，无法确定实际链，抛出错误
  if (!actualChainId) {
    throw new Error(
      `chainId 143 (Wormhole bridged tokens) requires tokenAddress to determine the actual chain. ` +
      `Please provide tokenAddress parameter.`
    )
  }

  // 输入验证
  if (!isValidChainId(actualChainId)) {
    getLogger().warn('quoteService.addresses', 'getChainAddressesV3', 'Unsupported chain ID', {
      chainId: chainIdEnum,
      actualChainId,
      supportedChainIds: SUPPORTED_CHAIN_IDS,
    })
    throw new Error(`Unsupported chain ID: ${chainIdEnum}`)
  }
  const result = createV3Addresses(actualChainId as unknown as number)

  // 验证地址格式
  validateAndLogAddress('getChainAddressesV3', actualChainId as unknown as number, 'permit2Address', result.permit2Address)
  validateAndLogAddress('getChainAddressesV3', actualChainId as unknown as number, 'reactor', result.reactor)

  return result
}

/**
 * 检查链是否支持 DUTCH_V3
 * V3 主要在 Arbitrum 上使用，但可以通过 isDutchV3Enabled 标志启用
 *
 * ✅ 统一管理：使用 Trading API ChainId，处理 chainId 143 的特殊情况
 *
 * ⚠️ 对于 chainId 143（Wormhole 桥接代币），必须提供 tokenAddress 才能确定实际链
 * 如果没有提供 tokenAddress，会抛出错误（因为无法确定实际链）
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param isDutchV3EnabledFlag - 可选的启用标志（如果提供，将覆盖默认行为）
 * @param tokenAddress - 可选的 token 地址（对于 chainId 143 是必需的）
 * @returns 如果链支持 DUTCH_V3 则返回 true
 * @throws 如果 chainId 是 143 且没有提供 tokenAddress，会抛出错误
 */
export async function isDutchV3Enabled(
  chainId: number | ChainId,
  isDutchV3EnabledFlag?: boolean,
  tokenAddress?: string
): Promise<boolean> {
  const chainIdEnum = chainId as ChainId

  // 特殊处理 chainId 143（Wormhole 桥接代币虚拟链）
  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'isDutchV3Enabled', tokenAddress)

  // ⚠️ 对于 chainId 143，如果没有提供 tokenAddress，无法确定实际链，抛出错误
  if (!actualChainId) {
    throw new Error(
      `chainId 143 (Wormhole bridged tokens) requires tokenAddress to determine the actual chain. ` +
      `Please provide tokenAddress parameter.`
    )
  }

  // 输入验证
  if (!isValidChainId(actualChainId)) {
    getLogger().warn('quoteService.addresses', 'isDutchV3Enabled', 'Unsupported chain ID, using default behavior', {
      chainId: chainIdEnum,
      actualChainId,
      supportedChainIds: SUPPORTED_CHAIN_IDS,
    })
    return false
  }

  // V3 主要在 Arbitrum 上使用
  if (actualChainId === DUTCH_V3_PRIMARY_CHAIN_ID) {
    // Arbitrum 默认启用 DUTCH_V3（除非明确禁用）
    const isEnabled = isDutchV3EnabledFlag !== false
    if (!isEnabled) {
      getLogger().debug('quoteService.addresses', 'isDutchV3Enabled', 'DUTCH_V3 explicitly disabled for Arbitrum', {
        chainId: chainIdEnum,
        actualChainId,
        isDutchV3EnabledFlag,
      })
    }
    return isEnabled
  }

  // 其他链需要明确启用标志
  if (isDutchV3EnabledFlag === true) {
    getLogger().debug('quoteService.addresses', 'isDutchV3Enabled', 'DUTCH_V3 explicitly enabled for non-Arbitrum chain', {
      chainId: chainIdEnum,
      actualChainId,
      isDutchV3EnabledFlag,
    })
    return true
  }

  // 默认情况下，非 Arbitrum 链不支持 DUTCH_V3
  getLogger().debug('quoteService.addresses', 'isDutchV3Enabled', 'DUTCH_V3 not enabled for non-Arbitrum chain', {
    chainId: chainIdEnum,
    actualChainId,
    isDutchV3EnabledFlag,
    primaryChainId: DUTCH_V3_PRIMARY_CHAIN_ID,
  })
  return false
}

/**
 * 检查链 ID 是否在支持的列表中
 *
 * ✅ 统一管理：使用 Trading API ChainId
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @returns 如果链 ID 支持则返回 true
 */
export function isChainSupported(chainId: number | ChainId): boolean {
  return isValidChainId(chainId)
}

/**
 * 获取所有支持的链 ID 列表
 *
 * ✅ 统一管理：返回 Trading API ChainId 数组
 *
 * @returns 支持的链 ID 数组
 */
export function getSupportedChainIds(): readonly ChainId[] {
  return SUPPORTED_CHAIN_IDS
}

// ============================================================================
// 包装原生代币地址
// ============================================================================

/**
 * 获取指定链的包装原生代币地址
 *
 * ✅ 与前端一致：对应 packages/uniswap getWrappedNativeAddress(chainId) → getChainInfo(chainId).wrappedNativeCurrency.address
 * 实现使用 chainAddresses.getWrappedNativeAddressByChainId（与 chainInfo.ts wrappedNativeCurrency.address 对齐）
 *
 * ⚠️ 对于 chainId 143（Wormhole 桥接代币虚拟链），需要提供 tokenAddress 才能确定实际链
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选的 token 地址（用于 chainId 143 时获取实际链）
 * @returns 包装原生代币地址，若 chainId 143 且无法确定实际链则返回 null
 */
export async function getWrappedNativeAddress(chainId: number | ChainId, tokenAddress?: string): Promise<string | null> {
  const chainIdEnum = chainId as ChainId
  const actualChainIdEnum = await normalizeTradingApiChainId(chainIdEnum, 'getWrappedNativeAddress', tokenAddress)

  if (!actualChainIdEnum) {
    getLogger().warn('quoteService.addresses', 'getWrappedNativeAddress',
      'Cannot determine actual chainId for chainId 143 without tokenAddress', {
      chainId: chainIdEnum,
      tokenAddress: tokenAddress || 'not provided',
      note: 'For chainId 143, tokenAddress is required to get the actual chainId from bridgeInfo',
    })
    return null
  }

  const actualChainId = actualChainIdEnum as unknown as number

  // ✅ 使用 chainAddresses.ts 的统一函数获取包装原生代币地址
  const address = await getWrappedNativeAddressByChainId(actualChainId)
  if (!address) {
    getLogger().warn('quoteService.addresses', 'getWrappedNativeAddress', 'Wrapped native address not found for chain', {
      chainId: chainIdEnum,
      actualChainId,
    })
    return null
  }

  getLogger().debug('quoteService.addresses', 'getWrappedNativeAddress', 'Found wrapped native address', {
    chainId: chainIdEnum,
    actualChainId,
    address,
  })

  return address
}

// ============================================================================
// Uniswap v4 地址（V4RouterWithNative、V4Quoter、PoolManager）
// ============================================================================

export interface V4ChainConfig {
  poolManager: string
  weth9: string
  routerWithNative?: string
  quoter?: string
}

const V4_CHAIN_CONFIG: Record<number, V4ChainConfig> = {
  8453: { poolManager: '0x498581fF718922c3f8e6A244956aF099B2652b2b', weth9: '0x4200000000000000000000000000000000000006' },
  84532: { poolManager: '0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408', weth9: '0x4200000000000000000000000000000000000006' },
  11155111: { poolManager: '0xE03A1074c86CFeDd5C142C4F04F1a1536e203543', weth9: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14' },
  42161: { poolManager: '0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32', weth9: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1' },
  1: { poolManager: '0x000000000004444c5dc75cB358380D2e3dE08A90', weth9: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' },
}

function getV4EnvKey(chainId: number, key: string): string | undefined {
  const envKey = `V4_${chainId}_${key}`.toUpperCase().replace(/-/g, '_')
  const val = process.env[envKey]
  if (val && typeof val === 'string' && val.startsWith('0x')) {return val}
  return process.env[`V4_${key}`] as string | undefined
}

export function getV4ChainConfig(chainId: number): V4ChainConfig | null {
  const base = V4_CHAIN_CONFIG[chainId]
  if (!base) {return null}
  return {
    poolManager: getV4EnvKey(chainId, 'POOL_MANAGER') ?? base.poolManager,
    weth9: getV4EnvKey(chainId, 'WETH9') ?? base.weth9,
    routerWithNative: getV4EnvKey(chainId, 'ROUTER_WITH_NATIVE') ?? base.routerWithNative,
    quoter: getV4EnvKey(chainId, 'QUOTER') ?? base.quoter,
  }
}

export function getV4RouterWithNativeAddress(chainId: number): string | null {
  return getV4ChainConfig(chainId)?.routerWithNative ?? null
}

export function getV4QuoterAddress(chainId: number): string | null {
  return getV4ChainConfig(chainId)?.quoter ?? null
}

export function getV4PoolManagerAddress(chainId: number): string | null {
  return getV4ChainConfig(chainId)?.poolManager ?? null
}

export function isV4RouterConfigured(chainId: number): boolean {
  return !!getV4RouterWithNativeAddress(chainId)
}

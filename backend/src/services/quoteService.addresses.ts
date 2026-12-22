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
 * - 支持的链与 chainAddresses.ALL_CHAIN_IDS 一致（含 chainId 143 = Monad 主网）
 */

import { getLogger } from '../utils/logger.js'
import { ChainId } from '../types/tradingApi.js'
import {
  getWrappedNativeAddressByChainId,
  getWrappedNativeAddressByChainIdSync,
  WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID,
  DEFAULT_NATIVE_ADDRESS,
  ALL_CHAIN_IDS as CHAIN_ADDRESSES_ALL_CHAIN_IDS,
  isUniverseChainId,
} from '../constants/chainAddresses.js'
import { getBridgeTokenAddressByChain } from './chainInfoService.js'
import { getPermit2, getReactor, OrderType } from '@laotl5342/uniswapx-sdk'
import { getLocalUniswapXCosignerAddress } from './uniswapxLocalCosigner.js'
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
/** Mainnet Dutch_V2 reactor — same as SDK `getReactor(1, OrderType.Dutch_V2)`. */
const REACTOR_V2_FALLBACK = '0x00000011F84B9aa48e5f8aA8B9897600006289Be'

/**
 * @deprecated Chain 143 is Monad mainnet (not a Wormhole virtual chain).
 * Always returns null; callers must use the request chainId directly.
 */
export async function getActualChainIdForWormholeToken(_tokenAddress?: string): Promise<number | null> {
  return null
}

/** Monad mainnet USDC (bridge lookup); formerly mis-keyed as Wormhole-on-143. */
export const BRIDGE_TOKEN_ADDRESS = getBridgeTokenAddressByChain(ChainId._143, 'USDC')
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
 * 支持的链 ID 列表（与前端 UniverseChainId / chainAddresses.ALL_CHAIN_IDS 一致）
 * 用于地址查询（Permit2 / Reactor / getWrappedNativeAddress）；与 packages/uniswap chainInfo + types 对齐
 */
const SUPPORTED_CHAIN_IDS: readonly ChainId[] = [
  ...new Set([...CHAIN_ADDRESSES_ALL_CHAIN_IDS]),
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
  // 与 chainAddresses.isUniverseChainId 一致，或 X Layer 196
  return isUniverseChainId(id) || id === ChainId._196
}

/**
 * 规范化 Trading API ChainId，用于地址查询。
 * chainId 143 为 Monad 主网，与其它 Universe 链相同，直接返回。
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param functionName - 调用方函数名（用于日志；保留参数以兼容调用方）
 * @param _tokenAddress - 可选 token 地址（历史 Wormhole 调用签名兼容；Monad 不需要）
 * @returns 规范化后的 Trading API ChainId
 */
async function normalizeTradingApiChainId(
  chainId: number | ChainId,
  functionName: string,
  _tokenAddress?: string
): Promise<ChainId | null> {
  void functionName
  void _tokenAddress
  return chainId as ChainId
}

/**
 * 创建 V1 地址配置（Permit2 + Reactor Dutch，来自 @laotl5342/uniswapx-sdk，未配置链回退到 mainnet 常量）
 * Arbitrum 等链 Dutch reactor 为 0x0 时回退到 Dutch_V3（与 SDK 生产行为一致）。
 */
function resolveV1ReactorAddress(chainId: number): string {
  try {
    const dutch = getReactor(chainId, OrderType.Dutch)
    if (dutch && dutch.toLowerCase() !== '0x0000000000000000000000000000000000000000') {
      return dutch
    }
  } catch {
    // fall through to Dutch_V3
  }
  try {
    return getReactor(chainId, OrderType.Dutch_V3)
  } catch {
    return REACTOR_V1_FALLBACK
  }
}

function createV1Addresses(chainId: number): ChainAddressesV1 {
  let permit2Address: string
  try {
    permit2Address = getPermit2(chainId)
  } catch {
    permit2Address = PERMIT2_ADDRESS_FALLBACK
  }
  const reactor = resolveV1ReactorAddress(chainId)
  return { permit2Address, reactor }
}

/**
 * 获取链的 Permit2 和 Reactor 地址（V1）
 *
 * ✅ 统一管理：使用 Trading API ChainId（含 Monad 143）
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选（历史签名兼容；Monad 不需要）
 * @returns Permit2 和 Reactor 地址
 */
export async function getChainAddresses(chainId: number | ChainId, tokenAddress?: string): Promise<ChainAddressesV1> {
  const chainIdEnum = chainId as ChainId
  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'getChainAddresses', tokenAddress)

  // ⚠️ 无法解析 chainId 时抛出错误
  if (!actualChainId) {
    throw new Error(
      `Unable to resolve chain addresses for chainId ${chainIdEnum}`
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

  const chainIdNumber = Number(actualChainId)
  const result = createV1Addresses(chainIdNumber)
  // 验证地址格式
  validateAndLogAddress('getChainAddresses', chainIdNumber, 'permit2Address', result.permit2Address)
  validateAndLogAddress('getChainAddresses', chainIdNumber, 'reactor', result.reactor)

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
  // Local Anvil / RFQ closed loop: prefer env-derived cosigner so hard-quote can cosign.
  const localCosigner = getLocalUniswapXCosignerAddress()
  return {
    permit2Address,
    reactor,
    cosigner: localCosigner ?? COSIGNER_ADDRESS,
  }
}

/**
 * 获取链的 Permit2 和 Reactor 地址（V2）
 * V2 使用不同的 Reactor 地址和 cosigner
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选（历史签名兼容）
 * @returns Permit2、Reactor V2 和 Cosigner 地址
 */
export async function getChainAddressesV2(chainId: number | ChainId, tokenAddress?: string): Promise<ChainAddressesV2> {
  const chainIdEnum = chainId as ChainId
  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'getChainAddressesV2', tokenAddress)

  if (!actualChainId) {
    throw new Error(
      `Unable to resolve chain addresses for chainId ${chainIdEnum}`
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

  const chainIdNumber = Number(actualChainId)
  const result = createV2Addresses(chainIdNumber)

  // 验证地址格式
  validateAndLogAddress('getChainAddressesV2', chainIdNumber, 'permit2Address', result.permit2Address)
  validateAndLogAddress('getChainAddressesV2', chainIdNumber, 'reactor', result.reactor)
  validateAndLogAddress('getChainAddressesV2', chainIdNumber, 'cosigner', result.cosigner)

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
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选（历史签名兼容）
 * @returns Permit2 和 Reactor V3 地址
 */
export async function getChainAddressesV3(chainId: number | ChainId, tokenAddress?: string): Promise<ChainAddressesV3> {
  const chainIdEnum = chainId as ChainId
  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'getChainAddressesV3', tokenAddress)

  if (!actualChainId) {
    throw new Error(
      `Unable to resolve chain addresses for chainId ${chainIdEnum}`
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
  const chainIdNumber = Number(actualChainId)
  const result = createV3Addresses(chainIdNumber)

  // 验证地址格式
  validateAndLogAddress('getChainAddressesV3', chainIdNumber, 'permit2Address', result.permit2Address)
  validateAndLogAddress('getChainAddressesV3', chainIdNumber, 'reactor', result.reactor)

  return result
}

/**
 * 检查链是否支持 DUTCH_V3
 * V3 主要在 Arbitrum 上使用，但可以通过 isDutchV3Enabled 标志启用
 *
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param isDutchV3EnabledFlag - 可选的启用标志（如果提供，将覆盖默认行为）
 * @param tokenAddress - 可选（历史签名兼容）
 * @returns 如果链支持 DUTCH_V3 则返回 true
 */
export async function isDutchV3Enabled(
  chainId: number | ChainId,
  isDutchV3EnabledFlag?: boolean,
  tokenAddress?: string
): Promise<boolean> {
  const chainIdEnum = chainId as ChainId

  const actualChainId = await normalizeTradingApiChainId(chainIdEnum, 'isDutchV3Enabled', tokenAddress)

  // ⚠️ 无法解析 chainId 时抛出错误
  if (!actualChainId) {
    throw new Error(
      `Unable to resolve chain addresses for chainId ${chainIdEnum}`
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
 * @param chainId - 链 ID（Trading API ChainId 或 number）
 * @param tokenAddress - 可选（保留签名兼容；不再用于重映射 143）
 * @returns 包装原生代币地址，若不支持则返回 null
 */
export async function getWrappedNativeAddress(chainId: number | ChainId, tokenAddress?: string): Promise<string | null> {
  const chainIdEnum = chainId as ChainId
  const actualChainIdEnum = await normalizeTradingApiChainId(chainIdEnum, 'getWrappedNativeAddress', tokenAddress)

  if (!actualChainIdEnum) {
    getLogger().warn('quoteService.addresses', 'getWrappedNativeAddress',
      'Cannot resolve chainId for wrapped native lookup', {
      chainId: chainIdEnum,
      tokenAddress: tokenAddress || 'not provided',
    })
    return null
  }

  const actualChainId = Number(actualChainIdEnum)

  if (actualChainId in WRAPPED_NATIVE_CURRENCY_ADDRESS_BY_CHAIN_ID) {
    return getWrappedNativeAddressByChainIdSync(actualChainId)
  }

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
// Uniswap v4 addresses (PoolManager / Quoter / optional V4RouterWithNative)
// Production swap entrypoint is Universal Router `V4_SWAP` (see universalRouterEncodeService).
// V4RouterWithNative is optional custom periphery (packages/v4-periphery) for unlock()-style flows.
// ============================================================================

export interface V4ChainConfig {
  poolManager: string
  weth9: string
  /** Optional custom periphery; not required for production UR V4_SWAP. */
  routerWithNative?: string
  quoter?: string
}

const V4_CHAIN_CONFIG: Record<number, V4ChainConfig> = {
  // Quoter defaults from packages/sdk-core CHAIN_TO_ADDRESSES_MAP (override via V4_<chainId>_QUOTER).
  8453: {
    poolManager: '0x498581fF718922c3f8e6A244956aF099B2652b2b',
    weth9: '0x4200000000000000000000000000000000000006',
    quoter: '0x0d5e0f971ed27fbff6c2837bf31316121532048d',
  },
  84532: { poolManager: '0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408', weth9: '0x4200000000000000000000000000000000000006' },
  11155111: { poolManager: '0xE03A1074c86CFeDd5C142C4F04F1a1536e203543', weth9: '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14' },
  42161: {
    poolManager: '0x360E68faCcca8cA495c1B759Fd9EEe466db9FB32',
    weth9: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1',
    quoter: '0x3972c00f7ed4885e145823eb7c655375d275a1c5',
  },
  1: {
    poolManager: '0x000000000004444c5dc75cB358380D2e3dE08A90',
    weth9: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    quoter: '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203',
  },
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

/**
 * True when this chain can produce executable V4 swap calldata.
 * Production: Universal Router v2 (`V4_SWAP`). Optional: custom `V4RouterWithNative.unlock`.
 */
export function isV4SwapExecutable(chainId: number, universalRouterVersion: UniversalRouterVersion = '2.0'): boolean {
  return Boolean(getUniversalRouterAddress(chainId, universalRouterVersion) || getV4RouterWithNativeAddress(chainId))
}

/** @deprecated Prefer {@link isV4SwapExecutable}; kept for call-site compatibility. */
export function isV4RouterConfigured(chainId: number): boolean {
  return isV4SwapExecutable(chainId)
}

/**
 * Currency Resolver - 基于 sdk-core 实体类型的精准解析与判断
 *
 * 使用 packages/sdk-core 的 BaseCurrency / Currency / Ether / NativeCurrency / Token / WETH9 / types，
 * 根据 (chainId, address) 解析为具体类型（Ether | Token），后续用 isToken() / isNativeCurrency() 做精准分支。
 * 不做兼容/降级，只做类型驱动的精准判断与执行。
 *
 * @see packages/sdk-core/src/entities/types.ts   - ICurrency, IToken, INativeCurrency, isToken, isNativeCurrency
 * @see packages/sdk-core/src/entities/baseCurrency.ts
 * @see packages/sdk-core/src/entities/ether.ts    - Ether.onChain(chainId)
 * @see packages/sdk-core/src/entities/nativeCurrency.ts
 * @see packages/sdk-core/src/entities/token.ts    - Token
 * @see packages/sdk-core/src/entities/weth9.ts   - WETH9[chainId]
 *
 * 统一入口：quote、convert、getLogoUrlForToken、currencyForPools 等均通过本模块做「先解析为 Currency 再按类型分支」；
 * 链/层扩展：提供 getChain、getChainNetworkLayer、getNetworkLayerByChainId、isL2ChainId、isL1ChainId，便于按 L1/L2 分支。
 *
 * 原生货币约定：DEFAULT_NATIVE_ADDRESS / 0x0000 / NATIVE 仅为 API/前端占位符；语义上「哪种原生」由 chainId 唯一确定（symbol/name 见 getNativeCurrencyDescriptor）。
 */

import {
  Currency,
  Ether,
  Token,
  WETH9,
  isToken,
  isNativeCurrency,
} from '@laotl5342/sdk-core'
import {
  getChainFromChainId,
  getChainId,
  getNativeAddress,
  getNativeCurrencyByChain,
  getWrappedNativeAddressByChain,
  getChainNetworkLayer,
  NATIVE_CURRENCY_BY_CHAIN_ID,
} from '../../constants/chainAddresses.js'
import {
  getNetworkLayerByChainId,
  isL2ChainId,
  isL1ChainId,
  NetworkLayer,
} from '../../constants/enabledChains.js'
import type { Chain } from '../../types/chain.js'
import { isNativeTokenAddress } from './validation.js'

export type { Currency }
export { isToken, isNativeCurrency }

// ============================================================================
// Chain / NetworkLayer（按 Chain 取层、按 chainId 取层、L1/L2 判断，与 enabledChains / chainAddresses 一致）
// ============================================================================

export { NetworkLayer, getNetworkLayerByChainId, isL2ChainId, isL1ChainId }
/** 按 chainId 取 Chain，用于「先取 chain 再 getChainNetworkLayer(chain)」分支 */
export { getChainFromChainId }
/** 按 Chain 取层（L1=0 / L2=1），用于 L1/L2 分支 */
export { getChainNetworkLayer }
/** 按 Chain 取 chainId */
export { getChainId }

// ============================================================================
// 原生货币描述（chainId → symbol/name/decimals/address，不依赖 DEFAULT_NATIVE_ADDRESS 字面量语义）
// ============================================================================

export interface NativeCurrencyDescriptor {
  chainId: number
  symbol: string
  name: string
  decimals: number
  /** 前端/API 用占位地址（getNativeAddress(chain)） */
  address: string
}

/**
 * 按 chainId 解析该链的原生货币（symbol、name、decimals、address）。
 * 原生身份由 chainId 唯一确定，与 BaseCurrency/Ether 语义一致；DEFAULT_NATIVE_ADDRESS 仅作占位。
 */
export function getNativeCurrencyDescriptor(chainId: number): NativeCurrencyDescriptor | null {
  const chain = getChainFromChainId(chainId)
  if (!chain) return null
  const info = getNativeCurrencyByChain(chain)
  const byId = NATIVE_CURRENCY_BY_CHAIN_ID[chainId]
  const decimals = byId?.decimals ?? 18
  if (!info) {
    if (!byId) return null
    return {
      chainId,
      symbol: byId.symbol,
      name: byId.name,
      decimals,
      address: getNativeAddress(chain),
    }
  }
  return {
    chainId,
    symbol: info.symbol,
    name: info.name,
    decimals,
    address: info.address,
  }
}

/**
 * 判断 (chainId, address) 是否表示该链的原生货币（0x0000/DEFAULT_NATIVE_ADDRESS/NATIVE/链特定原生地址）。
 */
export function isNativeByChainAndAddress(
  chainId: number,
  address: string | null | undefined
): boolean {
  // ✅ 原生约定：address 为 null/undefined/'' 时视为原生
  if (address == null || (typeof address === 'string' && address.trim() === '')) return true
  const chain = getChainFromChainId(chainId)
  if (!chain) return false
  return address.trim().toLowerCase() === getNativeAddress(chain).toLowerCase()
}

// ============================================================================
// Currency 解析（chainId + address → Ether | Token）
// ============================================================================

/**
 * 根据 chainId + address 解析为 sdk-core Currency（Ether | Token），用于后续按类型精准分支。
 * - 原生（空/0x0000/DEFAULT_NATIVE_ADDRESS/链原生地址）→ Ether.onChain(chainId)，仅当该 chainId 在 WETH9 中存在时。
 * - 包装原生（WETH 等）→ WETH9[chainId] 或等价的 Token。
 * - 其他 → new Token(chainId, address, 18, undefined, undefined, true)。
 *
 * @param chainId - 链 ID（与 sdk-core ChainId 一致）
 * @param address - 地址（undefined/null/'' 表示「仅链」/原生）
 * @returns Currency（Ether 或 Token），无法解析时返回 null
 */
export function currencyFromChainIdAndAddress(
  chainId: number,
  address?: string | null
): Currency | null {
  const chain = getChainFromChainId(chainId)
  if (!chain) return null

  const emptyOrNative =
    address == null ||
    (typeof address === 'string' && address.trim() === '') ||
    isNativeTokenAddress(address, chain)

  if (emptyOrNative) {
    const weth9 = WETH9[chainId as keyof typeof WETH9]
    if (weth9) return Ether.onChain(chainId)
    return null
  }

  const lower = (address as string).trim().toLowerCase()
  const wrappedAddr = getWrappedNativeAddressByChain(chain)?.toLowerCase()
  const weth9 = WETH9[chainId as keyof typeof WETH9]
  const isWrapped = (weth9 && lower === weth9.address.toLowerCase()) || (wrappedAddr && lower === wrappedAddr)

  if (isWrapped && weth9) return weth9
  if (isWrapped && wrappedAddr) {
    return new Token(chainId, wrappedAddr, 18, 'WETH', 'Wrapped Ether', true)
  }

  try {
    return new Token(chainId, address as string, 18, undefined, undefined, true)
  } catch {
    return null
  }
}

/**
 * 根据 Chain + address 解析为 sdk-core Currency。
 * 内部将 chain 转为 chainId 后调用 currencyFromChainIdAndAddress。
 */
export function currencyFromChainAndAddress(
  chain: Chain,
  address?: string | null
): Currency | null {
  const chainId = getChainId(chain)
  return currencyFromChainIdAndAddress(chainId, address)
}

/**
 * 判断是否为原生货币（Ether / NativeCurrency）。
 * 基于 sdk-core 类型守卫，用于精准分支。
 */
export function isNative(currency: Currency): boolean {
  return isNativeCurrency(currency)
}

/**
 * 判断是否为 ERC20 Token（含 WETH9）。
 * 基于 sdk-core 类型守卫，用于精准分支。
 */
export function isErc20Token(currency: Currency): boolean {
  return isToken(currency)
}

// ============================================================================
// Pool lookup：请求币 → 池子查询用地址（原生 → 该链 WETH），与 currencyForPools 统一由此实现
// ============================================================================

export interface ResolveCurrencyForPoolLookupResult {
  tokenInForPools: string
  tokenOutForPools: string
}

/**
 * 将请求的 tokenIn/tokenOut 解析为池子/子图查询用地址。
 * 原生（0x0000/DEFAULT_NATIVE_ADDRESS/NATIVE/「ETH」等）→ 该链 WETH；否则保持/规范化地址。
 * 统一使用 currencyFromChainIdAndAddress + isNative 做精准判断，与 quote、convert 等一致。
 *
 * @param chainId - 链 ID（已校验时 getChainFromChainId 必有对应 Chain）
 * @param tokenIn - 请求 tokenIn（可为原生占位或符号）
 * @param tokenOut - 请求 tokenOut
 */
export function resolveCurrencyForPoolLookup(
  chainId: number,
  tokenIn: string,
  tokenOut: string
): ResolveCurrencyForPoolLookupResult {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    throw new Error(`Unsupported chainId: ${chainId}. resolveCurrencyForPoolLookup requires a validated chainId.`)
  }
  const currIn = currencyFromChainIdAndAddress(chainId, tokenIn)
  const currOut = currencyFromChainIdAndAddress(chainId, tokenOut)
  const wrappedAddr = getWrappedNativeAddressByChain(chain)
  const tokenInForPools =
    currIn && isNative(currIn) ? wrappedAddr : currIn && isToken(currIn) ? (currIn as Token).address : tokenIn
  const tokenOutForPools =
    currOut && isNative(currOut) ? wrappedAddr : currOut && isToken(currOut) ? (currOut as Token).address : tokenOut
  return {
    tokenInForPools: tokenInForPools ?? tokenIn,
    tokenOutForPools: tokenOutForPools ?? tokenOut,
  }
}

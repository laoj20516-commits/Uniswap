/**
 * Convert (Data API semantic) — 行情层 / 纯价格解析
 *
 * 分层模型：
 *   Routing = 执行层（滑点、路径、流动性）
 *   Convert = 行情层（稳定、快速、无滑点、与池子瞬时流动性无关）
 *
 * Uniswap Data API 模型：
 *   Token.derivedETH × Bundle.ethPriceUSD = tokenPriceUSD
 *   convert 核心公式（加密货币 ↔ 加密货币）：toAmount = fromAmount × (fromDerivedETH / toDerivedETH)
 *   ethPriceUSD 在比例中约掉，convert 真正只依赖 token.derivedETH。
 *
 * ✅ 不走 Router、不查池、不 wrap；只走本地 derived 价格体系。
 * ✅ Native 在 Data 层统一为 WrappedNative 查 derivedETH（WETH.derivedETH = 1）。
 * ✅ 稳定币（USDC 等）：derivedETH = priceUSD/ethPriceUSD（≈ 1/ethPriceUSD），不硬编码 1 USD。
 */

import type { Maybe } from '../../constants/chainAddresses.js'
import {
  getChainAddressInfo,
  getWrappedNativeAddressByChain,
} from '../../constants/chainAddresses.js'
import {
  computeMidPriceFormatted,
  formatRawAmountToDisplay,
} from '../../services/quoteService.calculations.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import { Currency } from '../../types/graphql.js'
import { getLogger } from '../../utils/logger.js'
import {
  currencyFromChainAndAddress,
  isNativeCurrency,
  isToken,
} from '../utils/currencyResolver.js'
import { isStablecoinAddress } from '../utils/validation.js'
import {
  getBundle,
  getFiatUsdPerUnit,
  getPriceInUsdFromChainAndAddress,
} from './currencyService.js'

/** 是否为枚举意义上的原生货币（ETH / MATIC） */
function isNativeCurrencyEnum(currency: Currency): boolean {
  return currency === Currency.Eth || currency === Currency.Matic
}

/** 地址为空或空串时视为 native，与 resolver/validation 约定一致 */
function isEmptyAddress(a: Maybe<string>): boolean {
  return a == null || a === ''
}

/**
 * 无 chain 时解析 toCurrency/fromAmount 的默认链与地址（与前端 GqlChainId、链 1 默认语义一致）
 * - ETH → 链 1 (Ethereum) 原生，即默认返回链 1 原生货币价值
 * - MATIC → Polygon 原生
 * - 其他法币/枚举无默认链
 */
export function getDefaultChainAndAddressForCurrency(
  currency: Currency,
): { chain: ChainEnum; address: string | null } | null {
  if (currency === Currency.Eth) {
    return { chain: ChainEnum.Ethereum, address: null }
  }
  if (currency === Currency.Matic) {
    return { chain: ChainEnum.Polygon, address: null }
  }
  if (currency === Currency.Usd) {
    return null
  }
  // 其他法币枚举无链上表示
  return null
}

/**
 * 解析 derivedETH（Uniswap Data API 语义）
 *
 * - USD / 法币：0（由调用方按法币分支处理）
 * - Native：在 Data 层统一为 WrappedNative 查价，derivedETH = WETH.priceUSD/ethPriceUSD（≈ 1）；无价格时回退 1
 * - ERC20/稳定币（chain + address）：derivedETH = token.priceUSD/ethPriceUSD（稳定币 ≈ 1/ethPriceUSD）
 * - 无 chain 时：默认链（ETH→Ethereum，MATIC→Polygon）
 */
export async function resolveDerivedETH(
  currency: Currency,
  ethPriceUSD: number,
  chain?: ChainEnum | null,
  address?: string | null,
): Promise<number> {
  if (currency === Currency.Usd) {
    return 0
  }

  let effectiveChain = chain
  let effectiveAddress = address
  if (effectiveChain == null) {
    const def = getDefaultChainAndAddressForCurrency(currency)
    if (def) {
      effectiveChain = def.chain
      effectiveAddress = effectiveAddress ?? def.address
    }
  }

  // ✅ 有 chain 时先解析为 sdk-core Currency，再按 isNativeCurrency 精准分支（与 getLogoUrlForToken、quote 一致）
  const resolvedCurrency =
    effectiveChain != null
      ? currencyFromChainAndAddress(effectiveChain, effectiveAddress ?? undefined)
      : null
  const isNative =
    (resolvedCurrency !== null && isNativeCurrency(resolvedCurrency)) ||
    (isNativeCurrencyEnum(currency) && isEmptyAddress(effectiveAddress)) ||
    (effectiveChain != null && isEmptyAddress(effectiveAddress))

  if (isNative && effectiveChain) {
    // Native 在 Data 层必须统一成 WrappedNative；与 SDK 一致，后端小写存储/比较
    const wrappedAddress =
      (
        getChainAddressInfo(effectiveChain)?.wrappedAddress ??
        getWrappedNativeAddressByChain(effectiveChain)
      )?.toLowerCase() ?? ''
    const priceUSD = await getPriceInUsdFromChainAndAddress(
      effectiveChain,
      wrappedAddress || undefined,
    )
    if (priceUSD != null && Number.isFinite(priceUSD) && priceUSD > 0 && ethPriceUSD > 0) {
      return priceUSD / ethPriceUSD
    }
    return 1
  }

  if (effectiveChain && effectiveAddress) {
    const addressNorm = effectiveAddress.toLowerCase()
    const priceUSD = await getPriceInUsdFromChainAndAddress(effectiveChain, addressNorm)
    if (priceUSD == null || !Number.isFinite(priceUSD) || priceUSD <= 0) {
      if (ethPriceUSD > 0 && isStablecoinAddress(addressNorm, effectiveChain)) {
        return 1 / ethPriceUSD
      }
      return 0
    }
    if (ethPriceUSD <= 0) {
      return 0
    }
    return priceUSD / ethPriceUSD
  }

  return 0
}

/**
 * 按 chain + address 获取 derivedETH（供 resolver 直接使用，等价 priceService.getDerivedETH）
 * ✅ 先解析为 Currency，再按 isNativeCurrency / isToken 精准分支（与 getLogoUrlForToken、quote 一致）
 * - 无 bundle 或无价格返回 null
 */
export async function getDerivedETH(
  chain: ChainEnum,
  address: string | null,
): Promise<number | null> {
  const bundle = await getBundle()
  if (!bundle?.ethPriceUSD) {
    return null
  }
  const ethPriceUSD = Number(bundle.ethPriceUSD)
  if (!Number.isFinite(ethPriceUSD) || ethPriceUSD <= 0) {
    return null
  }

  const currency = currencyFromChainAndAddress(chain, address ?? undefined)
  const addressForPrice =
    currency && isNativeCurrency(currency)
      ? getChainAddressInfo(chain)?.wrappedAddress ??
        getWrappedNativeAddressByChain(chain) ??
        undefined
      : currency && isToken(currency)
      ? currency.address
      : (address ?? '').trim() || undefined

  const priceUSD = await getPriceInUsdFromChainAndAddress(chain, addressForPrice)
  if (priceUSD == null || !Number.isFinite(priceUSD) || priceUSD <= 0) {
    return null
  }
  return priceUSD / ethPriceUSD
}

export interface ConvertInput {
  fromAmount: {
    currency: Currency
    value: number
    chain?: ChainEnum | null
    address?: string | null
  }
  toCurrency: Currency
  toChain?: ChainEnum | null
  toAddress?: string | null
}

/**
 * 仅用 derivedETH 的 convert（Data API 语义，行情层）
 *
 * 核心公式（加密货币 ↔ 加密货币）：toAmount = fromAmount × (fromDerivedETH / toDerivedETH)
 * ethPriceUSD 在比例中约掉，不查池、不走 Router。
 */
export async function convertUsingDerivedETHAndBundle(
  input: ConvertInput,
): Promise<{ currency: Currency; value: number } | null> {
  const { fromAmount, toCurrency, toChain, toAddress } = input

  if (fromAmount.value === 0) {
    return { currency: toCurrency, value: 0 }
  }

  const bundle = await getBundle()
  if (!bundle?.ethPriceUSD) {
    getLogger().warn('convertDataApi: No bundle.ethPriceUSD')
    return null
  }

  const ethPriceUSD = Number(bundle.ethPriceUSD)
  if (!Number.isFinite(ethPriceUSD) || ethPriceUSD <= 0) {
    getLogger().warn('convertDataApi: Invalid bundle.ethPriceUSD', {
      ethPriceUSD: bundle.ethPriceUSD,
    })
    return null
  }

  const fromDerivedETH = await resolveDerivedETH(
    fromAmount.currency,
    ethPriceUSD,
    fromAmount.chain,
    fromAmount.address,
  )
  const toDerivedETH = await resolveDerivedETH(
    toCurrency,
    ethPriceUSD,
    toChain ?? null,
    toAddress ?? null,
  )

  let toValue: number

  if (fromDerivedETH > 0 && toDerivedETH > 0) {
    // 纯行情层：只依赖 derivedETH 比例，ethPriceUSD 被约掉
    toValue = fromAmount.value * (fromDerivedETH / toDerivedETH)
  } else if (fromAmount.currency === Currency.Usd) {
    // from = USD → to（法币或加密货币）
    const fromUSD = fromAmount.value
    if (toCurrency === Currency.Usd) {
      toValue = fromUSD
    } else if (toDerivedETH === 0) {
      const fiatUsdPerUnit = await getFiatUsdPerUnit(toCurrency)
      toValue = fiatUsdPerUnit != null && fiatUsdPerUnit > 0 ? fromUSD / fiatUsdPerUnit : 0
    } else {
      toValue = fromUSD / (toDerivedETH * ethPriceUSD)
    }
  } else if (toCurrency === Currency.Usd) {
    // from（法币或加密货币）→ USD
    let fromUSD: number
    if (fromDerivedETH === 0) {
      const fiatUsdPerUnit = await getFiatUsdPerUnit(fromAmount.currency)
      fromUSD = fiatUsdPerUnit != null && fiatUsdPerUnit > 0 ? fromAmount.value * fiatUsdPerUnit : 0
    } else {
      fromUSD = fromAmount.value * fromDerivedETH * ethPriceUSD
    }
    toValue = fromUSD
  } else {
    // 一方为法币（derivedETH === 0）：经 USD 中转；from/to 均非 USD（已在上方分支处理）
    let fromUSD: number
    if (fromDerivedETH === 0) {
      const fiatUsdPerUnit = await getFiatUsdPerUnit(fromAmount.currency)
      fromUSD = fiatUsdPerUnit != null && fiatUsdPerUnit > 0 ? fromAmount.value * fiatUsdPerUnit : 0
    } else {
      fromUSD = fromAmount.value * fromDerivedETH * ethPriceUSD
    }
    if (toDerivedETH === 0) {
      const fiatUsdPerUnit = await getFiatUsdPerUnit(toCurrency)
      toValue = fiatUsdPerUnit != null && fiatUsdPerUnit > 0 ? fromUSD / fiatUsdPerUnit : 0
    } else {
      toValue = fromUSD / (toDerivedETH * ethPriceUSD)
    }
  }

  if (!Number.isFinite(toValue)) {
    getLogger().warn('convertDataApi: toValue is not finite', { fromDerivedETH, toDerivedETH })
    return null
  }

  return {
    currency: toCurrency,
    value: toValue,
  }
}

// ============================================================================
// 规范化转换：复用 quoteService.calculations，供返回前端的 API 使用
// ============================================================================

/** 将链上最小单位金额转为人类可读字符串（用于 API 返回给前端的展示值） */
export function formatRawAmountForDisplay(rawAmount: string, decimals: number): string {
  return formatRawAmountToDisplay(rawAmount, decimals)
}

/** 计算「每 1 单位输入代币对应的输出代币数量」的人类可读字符串，供限价/报价展示 */
export function formatMidPriceForDisplay(
  amountRaw: string,
  quoteRaw: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
): string | undefined {
  return computeMidPriceFormatted(amountRaw, quoteRaw, tokenInDecimals, tokenOutDecimals)
}

/**
 * Currency Service
 *
 * ✅ 优先使用本地数据源自动计算汇率
 * ✅ 如果本地数据不可用，回退到 CoinGecko API
 *
 * Provides currency conversion functionality with local data source priority
 * Falls back to CoinGecko API if local data is unavailable
 */

import axios, { type AxiosRequestConfig } from 'axios'
import {
  getChainId,
  getWrappedNativeAddressByChain,
  STABLECOIN_ADDRESSES,
} from '../../constants/chainAddresses.js'
import {
  getCoinGeckoNativeTokenId,
  getCoinGeckoNativeTokenIds,
} from '../../constants/coingeckoChains.js'
import {
  CurrencyServiceConfig,
  loadCurrencyServiceConfig,
} from '../../services/config/currencyServiceConfig.js'
import { formatRawAmountToDisplay } from '../../services/quoteService.calculations.js'
import { getCurrentTimestamp } from '../../services/time-helpers/index.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import { Currency } from '../../types/graphql.js'
import { getNativeSymbolForChainId } from '../../types/tradingApi.js'
import { getLogger } from '../../utils/logger.js'
import { applyOutboundProxyToAxiosConfig } from '../../utils/outboundHttpProxy.js'
import { CacheKeys, CURRENCY_ETH_BUNDLE_KEY } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync } from '../utils/CacheTTL.js'
import { getCached, setCached } from '../utils/graphQLcache.js'
import { retryWithBackoff } from '../utils/retry.js'
import { AddressValidator } from '../utils/validation.js'

// Load configuration（与 currencyServiceConfig 统一，硬编码已替换为 config）
const config = loadCurrencyServiceConfig()

function buildCoinGeckoAxiosConfig(
  url: string,
  effectiveConfig: CurrencyServiceConfig,
): AxiosRequestConfig {
  return applyOutboundProxyToAxiosConfig(url, {
    timeout: effectiveConfig.apiTimeout,
    headers: {
      'User-Agent': 'Uniswap-Interface/1.0',
      Accept: 'application/json',
    },
  })
}

/**
 * 默认法币兑 USD 汇率（1 单位法币 = X USD），用于无缓存/API 时 convert 与预热。
 * 与 schema enum Currency 对齐：仅法币 + USD。ETH/MATIC 由 getRateToUsd() 工具函数执行实际实现（本地 + CoinGecko）。
 */
const DEFAULT_FIAT_TO_USD: Partial<Record<Currency, number>> = {
  [Currency.Ars]: 0.0011,
  [Currency.Aud]: 0.65,
  [Currency.Brl]: 0.18,
  [Currency.Cad]: 0.74,
  [Currency.Cny]: 0.14,
  [Currency.Cop]: 0.00024,
  [Currency.Eur]: 1.04,
  [Currency.Gbp]: 1.27,
  [Currency.Hkd]: 0.13,
  [Currency.Idr]: 0.000063,
  [Currency.Inr]: 0.012,
  [Currency.Jpy]: 0.0064,
  [Currency.Krw]: 0.00074,
  [Currency.Mxn]: 0.058,
  [Currency.Ngn]: 0.00062,
  [Currency.Nzd]: 0.61,
  [Currency.Pkr]: 0.0036,
  [Currency.Rub]: 0.011,
  [Currency.Sgd]: 0.74,
  [Currency.Thb]: 0.029,
  [Currency.Try]: 0.031,
  [Currency.Uah]: 0.025,
  [Currency.Usd]: 1,
  [Currency.Vnd]: 0.00004,
}

// Rate limiting: last API call time (ms); 初始化为「过去」以便首次调用无需等待
let lastApiCallTimeMs = getCurrentTimestamp() - config.minApiCallInterval

interface CoinGeckoSimplePriceResponse {
  [key: string]: {
    [currency: string]: number
  }
}

/**
 * Extract USD price from a local token; returns null if missing or invalid
 */
function extractPriceFromLocalToken(
  token: { market?: { price?: { value?: unknown } }; price?: unknown } | null,
): number | null {
  if (!token) {
    return null
  }
  const priceValue = token.market?.price?.value ?? token.price
  if (priceValue === null || priceValue === undefined) {
    return null
  }
  const price = typeof priceValue === 'number' ? priceValue : parseFloat(String(priceValue))
  if (isNaN(price) || !isFinite(price) || price <= 0) {
    return null
  }
  return price
}

function parsePositivePoolPrice(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null
  }
  const price = typeof value === 'number' ? value : parseFloat(String(value))
  if (!Number.isFinite(price) || price <= 0) {
    return null
  }
  return price
}

function deriveStablePerWrappedNativeFromPool(
  pool: {
    token0?: { address?: string; decimals?: number | string }
    token1?: { address?: string; decimals?: number | string }
    sqrtPrice?: string | number
    token0Price?: string | number
    token1Price?: string | number
  },
  wrappedAddress: string,
  stableAddress: string,
): number | null {
  const token0Address = pool.token0?.address?.toLowerCase()
  const token1Address = pool.token1?.address?.toLowerCase()
  if (!token0Address || !token1Address) {
    return null
  }

  if (token0Address === wrappedAddress && token1Address === stableAddress) {
    const fromToken1Price = parsePositivePoolPrice(pool.token1Price)
    if (fromToken1Price != null) {
      return fromToken1Price
    }

    const sqrtRaw = pool.sqrtPrice
    if (sqrtRaw != null && sqrtRaw !== '') {
      const decimals0 =
        typeof pool.token0?.decimals === 'number'
          ? pool.token0.decimals
          : parseInt(String(pool.token0?.decimals ?? 18), 10)
      const decimals1 =
        typeof pool.token1?.decimals === 'number'
          ? pool.token1.decimals
          : parseInt(String(pool.token1?.decimals ?? 6), 10)
      try {
        const sqrt = BigInt(String(sqrtRaw))
        const ratio = Number(sqrt * sqrt) / Number(2n ** 192n)
        const priceToken1PerToken0 = ratio * 10 ** (decimals0 - decimals1)
        if (Number.isFinite(priceToken1PerToken0) && priceToken1PerToken0 > 0) {
          return priceToken1PerToken0
        }
      } catch {
        // ignore invalid sqrt
      }
    }
  }

  if (token1Address === wrappedAddress && token0Address === stableAddress) {
    const fromToken0Price = parsePositivePoolPrice(pool.token0Price)
    if (fromToken0Price != null) {
      return fromToken0Price
    }
  }

  return null
}

function extractPoolTvlUsd(pool: { totalValueLockedUSD?: unknown; tvlUSD?: unknown }): number {
  const raw = pool.totalValueLockedUSD ?? pool.tvlUSD
  if (raw && typeof raw === 'object' && raw !== null && 'value' in raw) {
    const v = (raw as { value?: unknown }).value
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''))
    return Number.isFinite(n) ? n : 0
  }
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''))
  return Number.isFinite(n) ? n : 0
}

function getStablecoinAddressSet(chain: ChainEnum): Set<string> {
  const addrs = STABLECOIN_ADDRESSES[chain]
  if (!addrs) {
    return new Set()
  }
  return new Set(
    Object.values(addrs)
      .filter((a): a is string => typeof a === 'string' && a.length > 0)
      .map((a) => a.toLowerCase()),
  )
}

function getWethAddressOnChain(chain: ChainEnum): string | null {
  const addrs = STABLECOIN_ADDRESSES[chain]
  if (!addrs) {
    return null
  }
  for (const [key, addr] of Object.entries(addrs)) {
    if (key.includes('WETH') && typeof addr === 'string' && addr.length > 0) {
      return addr.toLowerCase()
    }
  }
  return null
}

const NATIVE_PRICE_USD_MAX = 100_000
const STABLECOIN_PRICE_USD_MIN = 0.5
const STABLECOIN_PRICE_USD_MAX = 2

function nativePriceUsdMinForChain(chain?: ChainEnum): number {
  if (chain === ChainEnum.Polygon) {
    return 0.001
  }
  return 1
}

function nativePriceUsdMaxForChain(chain?: ChainEnum): number {
  if (chain === ChainEnum.Polygon) {
    return 20
  }
  return NATIVE_PRICE_USD_MAX
}

function isNativePriceInReasonableRange(price: number, chain?: ChainEnum): boolean {
  return (
    Number.isFinite(price) &&
    price >= nativePriceUsdMinForChain(chain) &&
    price <= nativePriceUsdMaxForChain(chain)
  )
}

function isStablecoinPriceInReasonableRange(price: number): boolean {
  return (
    Number.isFinite(price) && price >= STABLECOIN_PRICE_USD_MIN && price <= STABLECOIN_PRICE_USD_MAX
  )
}

function isNativeCryptoCurrency(currency: Currency): currency is Currency.Eth | Currency.Matic {
  return currency === Currency.Eth || currency === Currency.Matic
}

function nativeChainForCryptoCurrency(currency: Currency.Eth | Currency.Matic): ChainEnum {
  return currency === Currency.Matic ? ChainEnum.Polygon : ChainEnum.Ethereum
}

/**
 * Derive wrapped-native USD price from local pool token0Price/token1Price (Uniswap subgraph semantics).
 * Prefer stablecoin pairs; fall back to WETH pairs using bundle ETH/USD.
 */
async function getNativeUsdPriceFromLocalPools(chain: ChainEnum): Promise<number | null> {
  try {
    const chainId = getChainId(chain)
    if (chainId == null) {
      return null
    }

    const wrappedAddress = getWrappedNativeAddressByChain(chain).toLowerCase()
    if (!wrappedAddress) {
      return null
    }

    const stablecoins = getStablecoinAddressSet(chain)
    const { getLocalPools } = await import('./localDataService.js')
    const pools = getLocalPools()

    let bestStablePrice: number | null = null
    let bestStableTvl = 0

    for (const pool of pools) {
      if (pool.chainId !== chainId) {
        continue
      }

      for (const stableAddress of stablecoins) {
        const usdPerNative = deriveStablePerWrappedNativeFromPool(
          pool,
          wrappedAddress,
          stableAddress,
        )
        if (usdPerNative == null || !isNativePriceInReasonableRange(usdPerNative, chain)) {
          continue
        }
        const tvl = extractPoolTvlUsd(pool)
        if (tvl >= bestStableTvl) {
          bestStableTvl = tvl
          bestStablePrice = usdPerNative
        }
      }
    }

    if (bestStablePrice != null) {
      getLogger().debug(
        `Currency: Fetched native USD price ${bestStablePrice} from local stablecoin pool`,
        { chain },
      )
      return bestStablePrice
    }

    const cachedBundle = getCached<{ ethPriceUSD: string }>(CURRENCY_ETH_BUNDLE_KEY)
    const ethUsd =
      cachedBundle?.ethPriceUSD != null ? parseFloat(String(cachedBundle.ethPriceUSD)) : NaN
    if (!Number.isFinite(ethUsd) || ethUsd <= 0) {
      return null
    }

    const wethOnChain = getWethAddressOnChain(chain)
    if (!wethOnChain) {
      return null
    }

    for (const pool of pools) {
      if (pool.chainId !== chainId) {
        continue
      }

      const token0Address = pool.token0?.address?.toLowerCase()
      const token1Address = pool.token1?.address?.toLowerCase()
      if (!token0Address || !token1Address) {
        continue
      }

      if (token0Address === wrappedAddress && token1Address === wethOnChain) {
        const wethPerNative = parsePositivePoolPrice(pool.token1Price)
        if (wethPerNative != null) {
          const usdPerNative = wethPerNative * ethUsd
          if (isNativePriceInReasonableRange(usdPerNative, chain)) {
            getLogger().debug(
              `Currency: Fetched native USD price ${usdPerNative} from local WETH pool`,
              { chain },
            )
            return usdPerNative
          }
        }
      }

      if (token1Address === wrappedAddress && token0Address === wethOnChain) {
        const wethPerNative = parsePositivePoolPrice(pool.token0Price)
        if (wethPerNative != null) {
          const usdPerNative = wethPerNative * ethUsd
          if (isNativePriceInReasonableRange(usdPerNative, chain)) {
            getLogger().debug(
              `Currency: Fetched native USD price ${usdPerNative} from local WETH pool`,
              { chain },
            )
            return usdPerNative
          }
        }
      }
    }

    return null
  } catch (error) {
    getLogger().debug(`Currency: Error deriving native USD price from local pools`, {
      chain,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

async function fetchCoinGeckoSimpleUsdPrice(
  coinIds: string[],
  effectiveConfig: CurrencyServiceConfig,
): Promise<number | null> {
  const uniqueIds = [...new Set(coinIds.filter(Boolean))]
  if (uniqueIds.length === 0) {
    return null
  }

  if (effectiveConfig.enableRateLimitProtection) {
    const now = getCurrentTimestamp()
    const timeSinceLastCall = now - lastApiCallTimeMs
    if (timeSinceLastCall < effectiveConfig.minApiCallInterval) {
      await new Promise((resolve) =>
        setTimeout(resolve, effectiveConfig.minApiCallInterval - timeSinceLastCall),
      )
    }
    lastApiCallTimeMs = getCurrentTimestamp()
  }

  const apiKey = effectiveConfig.apiKey || process.env.COINGECKO_API_KEY
  const apiKeyParam = apiKey ? `&x_cg_demo_api_key=${apiKey}` : ''
  const url = `https://api.coingecko.com/api/v3/simple/price?ids=${uniqueIds.join(
    ',',
  )}&vs_currencies=usd${apiKeyParam}`

  const response = await retryWithBackoff(
    () =>
      axios.get<CoinGeckoSimplePriceResponse>(url, buildCoinGeckoAxiosConfig(url, effectiveConfig)),
    {
      maxAttempts: effectiveConfig.maxRetryAttempts,
      initialDelay: effectiveConfig.retryInitialDelay,
      maxDelay: effectiveConfig.retryMaxDelay,
    },
  )

  const data = response.data
  for (const coinId of uniqueIds) {
    const price = data?.[coinId]?.usd
    if (price != null && Number.isFinite(price) && price > 0) {
      return price
    }
  }
  return null
}

/**
 * Get crypto currency price from local data source
 *
 * ✅ 从本地数据源获取加密货币价格（ETH, MATIC）
 * 主链 (chainId 1)：前端 getQuicknodeChainId(1) 返回 '' 仅用于 QuickNode RPC URL；此处用 ChainEnum.Ethereum 按主链原生 (ETH) 返回市场价。
 * ✅ MATIC/POL 回退：原生地址 0x000...1010 在 unifiedDataSource 中 price 常为 0，回退到 WPOL (0x0d500...) 或 historicalPrice.json
 *
 * @param currency - Crypto currency (ETH or MATIC)
 * @returns Price in USD, or null if not found
 */
async function getCryptoPriceFromLocalData(currency: Currency): Promise<number | null> {
  try {
    // 确定对应的链（ETH 对应 Ethereum 主链，MATIC 对应 Polygon）
    let chain: ChainEnum | null = null
    if (currency === Currency.Eth) {
      chain = ChainEnum.Ethereum
    } else if (currency === Currency.Matic) {
      chain = ChainEnum.Polygon
    } else {
      return null
    }
    if (!chain) {
      return null
    }

    const { getLocalToken, getLocalHistoricalPrice } = await import('./localDataService.js')
    // 仅 chain：按链查原生币价，不传 address
    // 1) Try native token (market.price.value)
    const localToken = getLocalToken(chain)
    let price = extractPriceFromLocalToken(localToken)
    if (price != null && !isNativePriceInReasonableRange(price, chain)) {
      getLogger().debug(
        `Currency: Rejecting local native token price (out of range) for ${currency} on ${chain}`,
        {
          price,
        },
      )
      price = null
    }

    // 2) Fallback: try wrapped native (WPOL etc.) when native has no/zero price
    if (price == null && !AddressValidator.isSolana(chain)) {
      const wrappedAddress = getWrappedNativeAddressByChain(chain).toLowerCase()
      if (wrappedAddress) {
        const wrappedToken = getLocalToken(chain, wrappedAddress)
        price = extractPriceFromLocalToken(wrappedToken)
        if (price != null && !isNativePriceInReasonableRange(price, chain)) {
          price = null
        }
        if (price != null) {
          getLogger().debug(
            `Currency: Fetched ${currency} price ${price} USD from wrapped token (${chain})`,
          )
          return price
        }
      }
    }

    // 3) Fallback: use latest from historicalPrice.json (native or wrapped addresses)
    if (price == null && !AddressValidator.isSolana(chain)) {
      const wrappedAddr = getWrappedNativeAddressByChain(chain)?.toLowerCase()
      const nativeVariants = AddressValidator.getNativeVariants(chain)
        .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
        .map((a) => a.toLowerCase())
      const historicalAddresses = [...new Set([wrappedAddr, ...nativeVariants].filter(Boolean))]

      for (const addr of historicalAddresses) {
        const historicalData = getLocalHistoricalPrice(chain, addr)
        if (!historicalData?.length) {
          continue
        }
        const sorted = [...historicalData].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
        const latest = sorted[0]
        const latestPrice =
          typeof latest.price === 'number' ? latest.price : parseFloat(String(latest.price ?? ''))
        if (
          !isNaN(latestPrice) &&
          isFinite(latestPrice) &&
          latestPrice > 0 &&
          isNativePriceInReasonableRange(latestPrice, chain)
        ) {
          getLogger().debug(
            `Currency: Fetched ${currency} price ${latestPrice} USD from historicalPrice.json (${addr})`,
          )
          return latestPrice
        }
      }
    }

    // 4) Fallback: derive from local pool stablecoin / WETH pairs (POL/WPOL often have price 0 in token list)
    if (price == null) {
      const poolPrice = await getNativeUsdPriceFromLocalPools(chain)
      if (poolPrice != null && isNativePriceInReasonableRange(poolPrice, chain)) {
        getLogger().debug(
          `Currency: Fetched ${currency} price ${poolPrice} USD from local pools (${chain})`,
        )
        return poolPrice
      }
    }

    if (price != null) {
      getLogger().debug(`Currency: Fetched ${currency} price ${price} USD from local data source`)
      return price
    }
    getLogger().debug(`Currency: Price not found in local data for ${currency} on ${chain}`)
    return null
  } catch (error) {
    getLogger().debug(`Currency: Error fetching ${currency} price from local data`, {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Get bundle (global ETH price in USD).
 * Uniswap Data API semantic: convert uses only bundle.ethPriceUSD + derivedETH (no Router/pool).
 * ✅ 仅使用现有计算逻辑（本地/市场数据），不注入默认值；无市场价时 return null，convert 会 PRICE_NOT_AVAILABLE。
 * ✅ TTL 来自 currencyServiceConfig.bundleCacheTTLMs（默认由 CacheTTL.BUNDLE 提供，env 可覆盖）
 * ✅ 缓存键使用 CacheKeyBuilder.CURRENCY_ETH_BUNDLE_KEY（currency:ETH），与 schema/前端一致
 */
export async function getBundle(): Promise<{ ethPriceUSD: string } | null> {
  const cached = getCached<{ ethPriceUSD: string }>(CURRENCY_ETH_BUNDLE_KEY)
  if (cached != null) {
    return cached
  }
  const ethPrice = await getRateToUsd(Currency.Eth)
  const bundleCacheTtlMs = Math.max(1000, config.bundleCacheTTLMs)
  if (ethPrice != null && Number.isFinite(ethPrice) && ethPrice > 0) {
    const bundle = { ethPriceUSD: String(ethPrice) }
    setCached(CURRENCY_ETH_BUNDLE_KEY, bundle, bundleCacheTtlMs)
    return bundle
  }
  return null
}

/**
 * Get price in USD for a chain's native token or a token by chain + address
 * 按链（+ 可选地址）获取原生货币或代币的 USD 单价
 *
 * ✅ 仅用现有计算逻辑（本地/市场数据）；无价格时 return null，不注入默认值。
 *
 * @param chain - Chain enum (ETHEREUM = 主链 1)
 * @param address - Optional; undefined / '' / 0x0000... 均视为该链原生货币
 * @returns Price in USD per unit, or null if not found (non-native with no price)
 */
function isStablecoinAddress(chain: ChainEnum, address: string | undefined | null): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  const addrs = STABLECOIN_ADDRESSES[chain]
  if (!addrs) {
    return false
  }
  const lower = address.toLowerCase()
  return Object.values(addrs).some((a) => a?.toLowerCase() === lower)
}

export async function getPriceInUsdFromChainAndAddress(
  chain: ChainEnum,
  address?: string | null,
): Promise<number | null> {
  try {
    const { getLocalTokenForLookup } = await import('./localDataService.js')
    const { AddressValidator } = await import('../utils/validation.js')
    // ✅ 仅 chain 时只传 chain；有 address 时传 (chain, address)
    const localToken = getLocalTokenForLookup(chain, address ?? undefined)
    if (localToken) {
      const priceValue = localToken.market?.price?.value ?? localToken.price
      if (priceValue !== null && priceValue !== undefined) {
        const price = typeof priceValue === 'number' ? priceValue : parseFloat(String(priceValue))
        if (Number.isFinite(price) && price > 0) {
          // ✅ 原生币：本地价格若明显不合理（如 ETH 被写成 306 而非 3060），不采用，回退到外部 API
          if (AddressValidator.isChainOnlyForLookup(address)) {
            if (!isNativePriceInReasonableRange(price, chain)) {
              getLogger().debug(
                `Currency: Rejecting local native price (out of range), will try fallback`,
                {
                  chain,
                  price,
                },
              )
              // 不 return，继续走下方 getExchangeRate 回退
            } else {
              return price
            }
          } else if (isStablecoinAddress(chain, address ?? undefined)) {
            // ✅ 稳定币：超出 0.5–2 USD 视为错误数据，不使用本地值，回退到 $1 锚定（与 USD spot / convert 一致）
            if (!isStablecoinPriceInReasonableRange(price)) {
              getLogger().debug(
                `Currency: Rejecting local stablecoin price (out of range), will try peg fallback`,
                {
                  chain,
                  address: address ?? '',
                  price,
                },
              )
            } else {
              return price
            }
          } else {
            return price
          }
        }
      }
    } else {
      // 按实际查询参数记录：只传 chain 时为 undefined，不写成 null
      const addressLabel =
        address === undefined ? '(not provided)' : address === null ? 'null' : String(address)
      getLogger().debug(
        `Currency: Local token not found for chain=${chain} address=${addressLabel}`,
      )
    }

    // ✅ 市场环境自动回退：当请求为原生币且本地无价格（或本地价格被拒）时，使用 getExchangeRate（CoinGecko）实时市场价
    // 支持多链：按链原生符号映射到 Currency（ETH 链 → Currency.Eth，POL 链 → Currency.Matic），L2 的 ETH 与主网同价
    if (AddressValidator.isChainOnlyForLookup(address)) {
      let currency: Currency | null = null
      try {
        const chainId = getChainId(chain)
        const nativeSymbol = getNativeSymbolForChainId(
          chainId as Parameters<typeof getNativeSymbolForChainId>[0],
        )
        if (nativeSymbol === 'ETH') {
          currency = Currency.Eth
        } else if (nativeSymbol === 'POL') {
          currency = Currency.Matic
        }
      } catch {
        if (chain === ChainEnum.Ethereum) {
          currency = Currency.Eth
        } else if (chain === ChainEnum.Polygon) {
          currency = Currency.Matic
        }
      }
      if (currency) {
        const priceUsd = await getExchangeRate(currency, Currency.Usd, undefined, false)
        if (priceUsd != null && Number.isFinite(priceUsd) && priceUsd > 0) {
          getLogger().debug(
            `Currency: Using market price for ${currency} from fallback (e.g. CoinGecko)`,
            {
              chain,
              priceUsd,
            },
          )
          return priceUsd
        }
      }
    }

    // ✅ 已知稳定币（USDC/USDT/DAI 等）：无本地价或价被拒时按 $1 锚定，供 USD spot quote / convert derivedETH 闭环
    if (address && isStablecoinAddress(chain, address)) {
      getLogger().debug(`Currency: Using $1 peg for stablecoin (USD spot / convert)`, {
        chain,
        address,
      })
      return 1
    }

    return null
  } catch (error) {
    getLogger().debug(`Currency: getPriceInUsdFromChainAndAddress error`, {
      chain,
      address: address ?? 'native',
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Get fiat currency to USD exchange rate (helper function)
 *
 * ✅ 获取法币到 USD 的汇率（优先使用缓存，支持递归调用自动获取）
 * Get fiat currency to USD exchange rate (prioritize cache, support recursive calls for automatic retrieval)
 *
 * @param fiatCurrency - Fiat currency
 * @param useRecursiveCall - Whether to use recursive call to getExchangeRate (default: false, only use cache)
 * @param serviceConfig - Service configuration for recursive calls
 * @returns Exchange rate (1 fiatCurrency = X USD), or null if not available
 */
async function getFiatToUsdRate(
  fiatCurrency: Currency,
  useRecursiveCall: boolean = false,
  serviceConfig?: Partial<CurrencyServiceConfig>,
): Promise<number | null> {
  // 检查缓存
  // Check cache
  const cacheKey = CacheKeys.exchangeRate({
    fromCurrency: fiatCurrency,
    toCurrency: Currency.Usd,
  })
  const cachedRate = getCached<number>(cacheKey)

  if (cachedRate !== null && cachedRate !== undefined && cachedRate > 0) {
    getLogger().debug(
      `Currency: Fiat to USD rate from cache: ${fiatCurrency} -> USD = ${cachedRate}`,
    )
    return cachedRate
  }

  // 如果允许递归调用且缓存中没有，尝试通过反向缓存计算
  // If recursive call is allowed and cache is empty, try to calculate from reverse cache
  if (useRecursiveCall) {
    const reverseCacheKey = CacheKeys.exchangeRate({
      fromCurrency: Currency.Usd,
      toCurrency: fiatCurrency,
    })
    const reverseCachedRate = getCached<number>(reverseCacheKey)

    if (reverseCachedRate !== null && reverseCachedRate !== undefined && reverseCachedRate > 0) {
      // 如果 1 USD = X fiatCurrency，那么 1 fiatCurrency = 1/X USD
      // If 1 USD = X fiatCurrency, then 1 fiatCurrency = 1/X USD
      const rate = 1 / reverseCachedRate
      getLogger().debug(
        `Currency: Fiat to USD rate calculated from reverse cache: ${fiatCurrency} -> USD = ${rate} (1 / ${reverseCachedRate})`,
      )
      return rate
    }
  }

  // 优先使用默认法币汇率，避免无谓的 CoinGecko 调用与 "falling back to API" 日志（convert/预热走本地）
  const defaultRate = DEFAULT_FIAT_TO_USD[fiatCurrency]
  if (defaultRate != null && defaultRate > 0) {
    getLogger().debug(
      `Currency: Using default fiat-to-USD rate for ${fiatCurrency} = ${defaultRate}`,
    )
    return defaultRate
  }

  // 无默认值时再尝试 API（例如未来新增法币且未加入 DEFAULT_FIAT_TO_USD）
  if (useRecursiveCall) {
    try {
      const rate = await getExchangeRate(fiatCurrency, Currency.Usd, serviceConfig, true)
      if (rate !== null && rate > 0) {
        getLogger().debug(`Currency: Fiat to USD rate from API: ${fiatCurrency} -> USD = ${rate}`)
        return rate
      }
    } catch (error) {
      getLogger().debug(`Currency: Error in API call for fiat to USD rate: ${fiatCurrency}`, {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return null
}

/**
 * 获取「1 单位该货币 = X USD」的汇率，供 convert 以 USD 为锚点算法使用。
 * USD 返回 1；ETH/MATIC 返回 null（由调用方走 derivedETH 路径）；其余法币优先缓存/API，否则用 DEFAULT_FIAT_TO_USD。
 */
export async function getFiatUsdPerUnit(currency: Currency): Promise<number | null> {
  if (currency === Currency.Usd) {
    return 1
  }
  if (currency === Currency.Eth || currency === Currency.Matic) {
    return null
  }
  return getFiatToUsdRate(currency, true, config)
}

/**
 * 统一工具：按 Currency 执行实际实现，返回「1 单位该货币 = X USD」。
 * USD 固定 1；ETH/MATIC 走 getCryptoPriceFromLocalData + getPriceInUsdFromChainAndAddress（含 CoinGecko 回退）；法币走 getFiatToUsdRate。
 * 供需要「任意货币兑 USD 实际汇率」的调用方使用（如 NFT 换算、bundle 等）。
 */
export async function getRateToUsd(currency: Currency): Promise<number | null> {
  if (currency === Currency.Usd) {
    return 1
  }
  if (currency === Currency.Eth) {
    const fromLocal = await getCryptoPriceFromLocalData(Currency.Eth)
    if (fromLocal != null && fromLocal > 0) {
      return fromLocal
    }
    return getPriceInUsdFromChainAndAddress(ChainEnum.Ethereum)
  }
  if (currency === Currency.Matic) {
    const fromLocal = await getCryptoPriceFromLocalData(Currency.Matic)
    if (fromLocal != null && fromLocal > 0) {
      return fromLocal
    }
    return getPriceInUsdFromChainAndAddress(ChainEnum.Polygon)
  }
  return getFiatToUsdRate(currency, true, config)
}

/**
 * Get exchange rate from local data source
 *
 * ✅ 优先从本地数据源自动计算汇率
 * ✅ 支持所有通过 USD 中转的转换路径
 * ✅ 支持法币汇率的自动计算（通过缓存和递归调用）
 * Priority: Calculate exchange rate from local data source automatically
 * Supports all conversion paths via USD as intermediate currency
 * Supports automatic fiat exchange rate calculation (via cache and recursive calls)
 *
 * 支持的转换路径：
 * 1. 相同货币：直接返回 1
 * 2. 加密货币 ↔ USD：直接从本地数据获取价格
 * 3. 加密货币 ↔ 加密货币：通过 USD 中转计算
 * 4. 加密货币 ↔ 法币：通过 USD 中转计算（自动获取法币到 USD 的汇率）
 * 5. 法币 ↔ USD：通过缓存或递归调用获取
 * 6. 法币 ↔ 法币：通过 USD 中转自动计算
 *
 * Supported conversion paths:
 * 1. Same currency: return 1 directly
 * 2. Crypto ↔ USD: get price directly from local data
 * 3. Crypto ↔ Crypto: calculate via USD as intermediate
 * 4. Crypto ↔ Fiat: calculate via USD as intermediate (automatically get fiat-to-USD rate)
 * 5. Fiat ↔ USD: get via cache or recursive call
 * 6. Fiat ↔ Fiat: automatically calculate via USD as intermediate
 *
 * @param fromCurrency - Source currency
 * @param toCurrency - Target currency
 * @param allowRecursiveCall - Whether to allow recursive calls to getExchangeRate (default: false)
 * @returns Exchange rate, or null if not available from local data
 */
async function getExchangeRateFromLocalData(
  fromCurrency: Currency,
  toCurrency: Currency,
  allowRecursiveCall: boolean = false,
  serviceConfig?: Partial<CurrencyServiceConfig>,
): Promise<number | null> {
  // ✅ 相同货币，直接返回 1
  // Same currency, return 1 directly
  if (fromCurrency === toCurrency) {
    getLogger().debug(
      `Currency: Same currency conversion ${fromCurrency} -> ${toCurrency}, rate = 1`,
    )
    return 1
  }

  const supportedCrypto =
    serviceConfig?.supportedCryptoCurrencies ?? config.supportedCryptoCurrencies ?? []
  const isCryptoCurrency = (currency: Currency): boolean =>
    (currency === Currency.Eth && supportedCrypto.includes('ETH')) ||
    (currency === Currency.Matic && supportedCrypto.includes('MATIC'))
  const isFiatCurrency = (currency: Currency): boolean =>
    currency !== Currency.Usd && !isCryptoCurrency(currency)

  const fromIsCrypto = isCryptoCurrency(fromCurrency)
  const toIsCrypto = isCryptoCurrency(toCurrency)
  const fromIsFiat = isFiatCurrency(fromCurrency)
  const toIsFiat = isFiatCurrency(toCurrency)

  // ✅ 路径 1: 加密货币到 USD 的转换
  // Path 1: Crypto to USD conversion
  if (fromIsCrypto && toCurrency === Currency.Usd) {
    const cryptoPrice = await getCryptoPriceFromLocalData(fromCurrency)
    if (cryptoPrice !== null) {
      // 1 crypto = cryptoPrice USD, so rate = cryptoPrice
      getLogger().debug(
        `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${cryptoPrice} (direct from local data)`,
      )
      return cryptoPrice
    }
  }

  // ✅ 路径 2: USD 到加密货币的转换
  // Path 2: USD to crypto conversion
  if (fromCurrency === Currency.Usd && toIsCrypto) {
    const cryptoPrice = await getCryptoPriceFromLocalData(toCurrency)
    if (cryptoPrice !== null && cryptoPrice > 0) {
      // 1 USD = 1/cryptoPrice crypto, so rate = 1/cryptoPrice
      const rate = 1 / cryptoPrice
      // 验证计算结果有效
      // Validate calculation result
      if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
        getLogger().debug(
          `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (cryptoPrice: ${cryptoPrice})`,
        )
        return null
      }
      getLogger().debug(
        `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (1 / ${cryptoPrice} from local data)`,
      )
      return rate
    }
  }

  // ✅ 路径 3: 加密货币之间的转换（通过 USD 中转）
  // Path 3: Crypto to crypto conversion (via USD as intermediate)
  if (fromIsCrypto && toIsCrypto) {
    const fromPrice = await getCryptoPriceFromLocalData(fromCurrency)
    const toPrice = await getCryptoPriceFromLocalData(toCurrency)

    if (fromPrice !== null && fromPrice > 0 && toPrice !== null && toPrice > 0) {
      // 1 fromCurrency = fromPrice USD
      // 1 toCurrency = toPrice USD
      // 1 fromCurrency = fromPrice / toPrice toCurrency
      const rate = fromPrice / toPrice
      // 验证计算结果有效
      // Validate calculation result
      if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
        getLogger().debug(
          `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (fromPrice: ${fromPrice}, toPrice: ${toPrice})`,
        )
        return null
      }
      getLogger().debug(
        `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (via USD: ${fromPrice} / ${toPrice})`,
      )
      return rate
    }
  }

  // ✅ 路径 4: 法币到 USD 的转换（自动计算）
  // Path 4: Fiat to USD conversion (automatic calculation)
  if (fromIsFiat && toCurrency === Currency.Usd) {
    const fiatToUsdRate = await getFiatToUsdRate(fromCurrency, allowRecursiveCall, serviceConfig)
    if (fiatToUsdRate !== null) {
      getLogger().debug(
        `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${fiatToUsdRate} (fiat to USD, from cache or recursive)`,
      )
      return fiatToUsdRate
    }
  }

  // ✅ 路径 5: USD 到法币的转换（自动计算）
  // Path 5: USD to fiat conversion (automatic calculation)
  if (fromCurrency === Currency.Usd && toIsFiat) {
    // 尝试从缓存获取 USD 到法币的汇率
    // Try to get USD to fiat rate from cache
    const usdToFiatCacheKey = CacheKeys.exchangeRate({
      fromCurrency: Currency.Usd,
      toCurrency,
    })
    const usdToFiatRate = getCached<number>(usdToFiatCacheKey)

    if (usdToFiatRate !== null && usdToFiatRate !== undefined && usdToFiatRate > 0) {
      getLogger().debug(
        `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${usdToFiatRate} (USD to fiat, from cache)`,
      )
      return usdToFiatRate
    }

    // 如果允许递归调用，尝试通过法币到 USD 的汇率计算
    // If recursive call is allowed, try to calculate from fiat-to-USD rate
    if (allowRecursiveCall) {
      const fiatToUsdRate = await getFiatToUsdRate(toCurrency, false, serviceConfig) // 避免无限递归
      if (fiatToUsdRate !== null && fiatToUsdRate > 0) {
        // 如果 1 fiatCurrency = X USD，那么 1 USD = 1/X fiatCurrency
        // If 1 fiatCurrency = X USD, then 1 USD = 1/X fiatCurrency
        const rate = 1 / fiatToUsdRate
        // 验证计算结果有效
        // Validate calculation result
        if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
          getLogger().debug(
            `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (fiatToUsdRate: ${fiatToUsdRate})`,
          )
          return null
        }
        getLogger().debug(
          `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (USD to fiat, calculated from fiat-to-USD: 1 / ${fiatToUsdRate})`,
        )
        return rate
      }
    }
  }

  // ✅ 路径 6: 加密货币到法币的转换（通过 USD 中转，自动计算）
  // Path 6: Crypto to fiat conversion (via USD as intermediate, automatic calculation)
  if (fromIsCrypto && toIsFiat) {
    const cryptoPrice = await getCryptoPriceFromLocalData(fromCurrency)
    if (cryptoPrice !== null) {
      // 自动获取法币到 USD 的汇率
      // Automatically get fiat-to-USD rate
      const fiatToUsdRate = await getFiatToUsdRate(toCurrency, allowRecursiveCall, serviceConfig)

      if (fiatToUsdRate !== null && fiatToUsdRate > 0) {
        // 1 fromCurrency = cryptoPrice USD
        // 1 USD = 1/fiatToUsdRate toCurrency
        // 1 fromCurrency = cryptoPrice * (1/fiatToUsdRate) toCurrency = cryptoPrice / fiatToUsdRate toCurrency
        const rate = cryptoPrice / fiatToUsdRate
        // 验证计算结果有效
        // Validate calculation result
        if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
          getLogger().debug(
            `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (cryptoPrice: ${cryptoPrice}, fiatToUsdRate: ${fiatToUsdRate})`,
          )
          return null
        }
        getLogger().debug(
          `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (via USD: ${cryptoPrice} / ${fiatToUsdRate}, automatic)`,
        )
        return rate
      }
    }
  }

  // ✅ 路径 7: 法币到加密货币的转换（通过 USD 中转，自动计算）
  // Path 7: Fiat to crypto conversion (via USD as intermediate, automatic calculation)
  if (fromIsFiat && toIsCrypto) {
    const cryptoPrice = await getCryptoPriceFromLocalData(toCurrency)
    if (cryptoPrice !== null) {
      // 自动获取法币到 USD 的汇率
      // Automatically get fiat-to-USD rate
      const fiatToUsdRate = await getFiatToUsdRate(fromCurrency, allowRecursiveCall, serviceConfig)

      if (fiatToUsdRate !== null && fiatToUsdRate > 0) {
        // 1 fromCurrency = fiatToUsdRate USD
        // 1 USD = 1/cryptoPrice toCurrency
        // 1 fromCurrency = fiatToUsdRate * (1/cryptoPrice) toCurrency = fiatToUsdRate / cryptoPrice toCurrency
        const rate = fiatToUsdRate / cryptoPrice
        // 验证计算结果有效
        // Validate calculation result
        if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
          getLogger().debug(
            `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (fiatToUsdRate: ${fiatToUsdRate}, cryptoPrice: ${cryptoPrice})`,
          )
          return null
        }
        getLogger().debug(
          `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (via USD: ${fiatToUsdRate} / ${cryptoPrice}, automatic)`,
        )
        return rate
      }
    }
  }

  // ✅ 路径 8: 法币到法币的转换（通过 USD 中转，自动计算）
  // Path 8: Fiat to fiat conversion (via USD as intermediate, automatic calculation)
  if (fromIsFiat && toIsFiat) {
    // 自动获取两个法币到 USD 的汇率
    // Automatically get both fiat-to-USD rates
    const fromToUsdRate = await getFiatToUsdRate(fromCurrency, allowRecursiveCall, serviceConfig)
    const toToUsdRate = await getFiatToUsdRate(toCurrency, allowRecursiveCall, serviceConfig)

    // 方法 1: 如果两个法币到 USD 的汇率都可用，直接计算
    // Method 1: If both fiat-to-USD rates are available, calculate directly
    if (fromToUsdRate !== null && fromToUsdRate > 0 && toToUsdRate !== null && toToUsdRate > 0) {
      // 1 fromCurrency = fromToUsdRate USD
      // 1 toCurrency = toToUsdRate USD
      // 1 fromCurrency = fromToUsdRate / toToUsdRate toCurrency
      const rate = fromToUsdRate / toToUsdRate
      // 验证计算结果有效
      // Validate calculation result
      if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
        getLogger().debug(
          `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (fromToUsdRate: ${fromToUsdRate}, toToUsdRate: ${toToUsdRate})`,
        )
        return null
      }
      getLogger().debug(
        `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (via USD: ${fromToUsdRate} / ${toToUsdRate}, automatic)`,
      )
      return rate
    }

    // 方法 2: 如果只有 fromCurrency -> USD 可用，尝试使用 USD -> toCurrency 的缓存
    // Method 2: If only fromCurrency -> USD is available, try to use USD -> toCurrency cache
    if (fromToUsdRate !== null && fromToUsdRate > 0) {
      const usdToToCacheKey = CacheKeys.exchangeRate({
        fromCurrency: Currency.Usd,
        toCurrency,
      })
      const usdToToRate = getCached<number>(usdToToCacheKey)

      if (usdToToRate !== null && usdToToRate !== undefined && usdToToRate > 0) {
        // 1 fromCurrency = fromToUsdRate USD
        // 1 USD = usdToToRate toCurrency
        // 1 fromCurrency = fromToUsdRate * usdToToRate toCurrency
        const rate = fromToUsdRate * usdToToRate
        // 验证计算结果有效
        // Validate calculation result
        if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
          getLogger().debug(
            `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (fromToUsdRate: ${fromToUsdRate}, usdToToRate: ${usdToToRate})`,
          )
          return null
        }
        getLogger().debug(
          `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (via USD: ${fromToUsdRate} * ${usdToToRate}, from cache)`,
        )
        return rate
      }
    }

    // 方法 3: 如果只有 toCurrency -> USD 可用，尝试使用 USD -> fromCurrency 的缓存（反向计算）
    // Method 3: If only toCurrency -> USD is available, try to use USD -> fromCurrency cache (reverse calculation)
    if (toToUsdRate !== null && toToUsdRate > 0) {
      const usdToFromCacheKey = CacheKeys.exchangeRate({
        fromCurrency: Currency.Usd,
        toCurrency: fromCurrency,
      })
      const usdToFromRate = getCached<number>(usdToFromCacheKey)

      if (usdToFromRate !== null && usdToFromRate !== undefined && usdToFromRate > 0) {
        // 1 toCurrency = toToUsdRate USD
        // 1 USD = usdToFromRate fromCurrency
        // 1 toCurrency = toToUsdRate * usdToFromRate fromCurrency
        // 因此：1 fromCurrency = 1 / (toToUsdRate * usdToFromRate) toCurrency
        // Therefore: 1 fromCurrency = 1 / (toToUsdRate * usdToFromRate) toCurrency
        const denominator = toToUsdRate * usdToFromRate
        if (denominator <= 0 || !isFinite(denominator) || isNaN(denominator)) {
          getLogger().debug(
            `Currency: Invalid denominator for ${fromCurrency} -> ${toCurrency}: ${denominator} (toToUsdRate: ${toToUsdRate}, usdToFromRate: ${usdToFromRate})`,
          )
          return null
        }
        const rate = 1 / denominator
        // 验证计算结果有效
        // Validate calculation result
        if (isNaN(rate) || !isFinite(rate) || rate <= 0) {
          getLogger().debug(
            `Currency: Invalid rate calculated for ${fromCurrency} -> ${toCurrency}: ${rate} (denominator: ${denominator})`,
          )
          return null
        }
        getLogger().debug(
          `Currency: Local calculation ${fromCurrency} -> ${toCurrency}: ${rate} (via USD reverse: 1 / (${toToUsdRate} * ${usdToFromRate}), from cache)`,
        )
        return rate
      }
    }
  }

  // ✅ 对于其他情况，本地数据源不可用，返回 null 以回退到 CoinGecko API
  // For other cases, local data source is not available, return null to fallback to CoinGecko API
  getLogger().debug(
    `Currency: Local data not available for ${fromCurrency} -> ${toCurrency}, will fallback to API`,
  )
  return null
}

/**
 * Get exchange rate between two currencies
 *
 * ✅ 优先使用本地数据源自动计算
 * ✅ 如果本地数据不可用，回退到 CoinGecko API
 *
 * Priority: Local data source > CoinGecko API
 *
 * @param fromCurrency - Source currency
 * @param toCurrency - Target currency
 * @param serviceConfig - Service configuration
 * @param skipLocalData - Skip local data calculation (used to avoid infinite recursion)
 */
async function getExchangeRate(
  fromCurrency: Currency,
  toCurrency: Currency,
  serviceConfig?: Partial<CurrencyServiceConfig>,
  skipLocalData: boolean = false,
): Promise<number | null> {
  // Use provided config or default config
  const effectiveConfig = serviceConfig ? { ...config, ...serviceConfig } : config

  // Same currency, return 1
  if (fromCurrency === toCurrency) {
    return 1
  }

  // Use unified cache key builder
  const cacheKey = CacheKeys.exchangeRate({
    fromCurrency,
    toCurrency,
  })

  // Check cache if enabled (using unified cache system)
  if (effectiveConfig.enableCache) {
    const cached = getCached<number>(cacheKey)
    if (cached !== null && cached !== undefined) {
      // Always log cache hits to help debug
      getLogger().debug(`Currency: Cache HIT for ${cacheKey}`, {
        fromCurrency,
        toCurrency,
        cachedRate: cached,
        cacheKey,
      })
      return cached
    }
  }

  // Store cached value for potential fallback (even if expired)
  // Note: Unified cache system handles expiration automatically
  const expiredCached = effectiveConfig.enableCache ? getCached<number>(cacheKey) : undefined

  try {
    // ✅ 优先级 1: 尝试从本地数据源自动计算汇率（允许递归调用以获取法币汇率）
    // Priority 1: Try to automatically calculate exchange rate from local data source (allow recursive calls for fiat rates)
    // 注意：如果 skipLocalData 为 true，跳过本地数据计算，直接使用 API（避免无限递归）
    // Note: If skipLocalData is true, skip local data calculation and use API directly (avoid infinite recursion)
    let localRate: number | null = null
    if (!skipLocalData) {
      localRate = await getExchangeRateFromLocalData(
        fromCurrency,
        toCurrency,
        true,
        effectiveConfig,
      )
    }
    if (localRate !== null) {
      getLogger().debug(
        `Currency: ✅ Using local data source (automatic calculation) for ${fromCurrency} to ${toCurrency}`,
        {
          fromCurrency,
          toCurrency,
          rate: localRate,
          cacheKey,
          source: 'local_data',
          calculation: 'automatic',
        },
      )

      // 缓存结果（使用统一的缓存系统）
      // Cache result (using unified cache system)
      if (effectiveConfig.enableCache) {
        const ttl = getTTLByKeySync(cacheKey)
        setCached(cacheKey, localRate, ttl)
        getLogger().debug(
          `Currency: Cached local calculation result for ${cacheKey} (TTL: ${ttl}ms)`,
        )
      }

      return localRate
    }

    // ✅ 优先级 2: 如果本地数据不可用，回退到 CoinGecko API
    // Priority 2: If local data unavailable, fallback to CoinGecko API
    getLogger().debug(
      `Currency: ⚠️ Local data not available for ${fromCurrency} to ${toCurrency}, falling back to CoinGecko API`,
      {
        fromCurrency,
        toCurrency,
        cacheKey,
        source: 'coingecko_api',
        reason: 'local_data_unavailable',
      },
    )
    // Rate limiting protection（使用 config.minApiCallInterval，并在等待后更新 lastApiCallTimeMs）
    if (effectiveConfig.enableRateLimitProtection) {
      const now = getCurrentTimestamp()
      const timeSinceLastCall = now - lastApiCallTimeMs
      if (timeSinceLastCall < effectiveConfig.minApiCallInterval) {
        await new Promise((resolve) =>
          setTimeout(resolve, effectiveConfig.minApiCallInterval - timeSinceLastCall),
        )
      }
      lastApiCallTimeMs = getCurrentTimestamp()
    }

    // CoinGecko 货币 id，与 schema.ts enum Currency 一一对应（26 项）
    const currencyIds: Record<Currency, string> = {
      [Currency.Ars]: 'ars',
      [Currency.Aud]: 'aud',
      [Currency.Brl]: 'brl',
      [Currency.Cad]: 'cad',
      [Currency.Cny]: 'cny',
      [Currency.Cop]: 'cop',
      [Currency.Eth]: 'ethereum',
      [Currency.Eur]: 'eur',
      [Currency.Gbp]: 'gbp',
      [Currency.Hkd]: 'hkd',
      [Currency.Idr]: 'idr',
      [Currency.Inr]: 'inr',
      [Currency.Jpy]: 'jpy',
      [Currency.Krw]: 'krw',
      [Currency.Matic]: getCoinGeckoNativeTokenId(ChainEnum.Polygon) ?? 'polygon-ecosystem-token',
      [Currency.Mxn]: 'mxn',
      [Currency.Ngn]: 'ngn',
      [Currency.Nzd]: 'nzd',
      [Currency.Pkr]: 'pkr',
      [Currency.Rub]: 'rub',
      [Currency.Sgd]: 'sgd',
      [Currency.Thb]: 'thb',
      [Currency.Try]: 'try',
      [Currency.Uah]: 'uah',
      [Currency.Usd]: 'usd',
      [Currency.Vnd]: 'vnd',
    }

    const fromId = currencyIds[fromCurrency]
    const toId = currencyIds[toCurrency]

    if (!fromId || !toId) {
      if (effectiveConfig.enableDetailedLogging) {
        getLogger().warn(`Currency: Unsupported currency pair ${fromCurrency} to ${toCurrency}`)
      }
      return null
    }

    // For ETH, we need to use a different approach
    if (fromCurrency === Currency.Eth || toCurrency === Currency.Eth) {
      // Get ETH price in the target fiat currency
      const apiKey = effectiveConfig.apiKey || process.env.COINGECKO_API_KEY
      const apiKeyParam = apiKey ? `?x_cg_demo_api_key=${apiKey}` : ''
      const targetCurrency =
        fromCurrency === Currency.Eth ? toCurrency.toLowerCase() : fromCurrency.toLowerCase()
      const url = `https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=${targetCurrency}${apiKeyParam}`

      const response = await retryWithBackoff(
        () =>
          axios.get<CoinGeckoSimplePriceResponse>(
            url,
            buildCoinGeckoAxiosConfig(url, effectiveConfig),
          ),
        {
          maxAttempts: effectiveConfig.maxRetryAttempts,
          initialDelay: effectiveConfig.retryInitialDelay,
          maxDelay: effectiveConfig.retryMaxDelay,
          onRetry: (attempt, error) => {
            if (effectiveConfig.enableDetailedLogging) {
              getLogger().debug(
                `Currency: Retrying exchange rate fetch (attempt ${attempt}/${effectiveConfig.maxRetryAttempts})`,
                {
                  fromCurrency,
                  toCurrency,
                  error: error instanceof Error ? error.message : String(error),
                },
              )
            }
          },
        },
      )

      const data = response.data
      const ethPrice = data?.ethereum?.[targetCurrency]

      if (!ethPrice) {
        if (effectiveConfig.enableDetailedLogging) {
          getLogger().warn(
            `Currency: No exchange rate found for ${Currency.Eth} to ${targetCurrency}`,
          )
        }
        return null
      }

      // If converting from ETH, divide by price; if converting to ETH, multiply by price
      const rate = fromCurrency === Currency.Eth ? ethPrice : 1 / ethPrice

      // Cache the result if enabled (using unified cache system)
      if (effectiveConfig.enableCache) {
        const ttl = getTTLByKeySync(cacheKey)
        setCached(cacheKey, rate, ttl)
      }

      return rate
    }

    // For fiat-to-fiat conversions (non-USD pairs), use CoinGecko's exchange rate API
    // Note: CoinGecko doesn't directly support all fiat pairs, so we convert via USD
    // Example: EUR -> GBP: EUR -> USD -> GBP
    if (fromCurrency !== Currency.Usd && toCurrency !== Currency.Usd) {
      // Convert fromCurrency -> USD -> toCurrency
      // fromToUsd: 1 fromCurrency = X USD (e.g., 1 EUR = 1.196 USD)
      // usdToTo: 1 USD = Y toCurrency (e.g., 1 USD = 0.79 GBP)
      // Final rate: 1 fromCurrency = X * Y toCurrency (e.g., 1 EUR = 1.196 * 0.79 = 0.945 GBP)
      const fromToUsd = await getExchangeRate(fromCurrency, Currency.Usd, effectiveConfig)
      const usdToTo = await getExchangeRate(Currency.Usd, toCurrency, effectiveConfig)

      if (fromToUsd === null || usdToTo === null) {
        if (effectiveConfig.enableDetailedLogging) {
          getLogger().warn(
            `Currency: Failed to get exchange rate for fiat-to-fiat conversion ${fromCurrency} to ${toCurrency}`,
            {
              hasFromToUsd: fromToUsd !== null,
              hasUsdToTo: usdToTo !== null,
            },
          )
        }
        return null
      }

      const rate = fromToUsd * usdToTo

      // Validate rate is reasonable
      if (rate <= 0 || !isFinite(rate) || isNaN(rate)) {
        getLogger().warn(
          `Currency: Invalid exchange rate calculated for fiat-to-fiat ${fromCurrency} to ${toCurrency}`,
          {
            rate,
            fromToUsd,
            usdToTo,
          },
        )
        return null
      }

      // Log calculation details for debugging
      if (effectiveConfig.enableDetailedLogging) {
        getLogger().debug(
          `Currency: Fiat-to-fiat exchange rate calculated for ${fromCurrency} to ${toCurrency}`,
          {
            fromCurrency,
            toCurrency,
            fromToUsd,
            usdToTo,
            calculatedRate: rate,
            formula: `${fromToUsd} * ${usdToTo} = ${rate}`,
          },
        )
      }

      // Cache the result if enabled (using unified cache system)
      if (effectiveConfig.enableCache) {
        const ttl = getTTLByKeySync(cacheKey)
        setCached(cacheKey, rate, ttl)
      }

      return rate
    }

    // For USD conversions with fiat currencies, use CoinGecko's exchange rates API
    // For fiat-to-fiat (non-USD), we already handled above
    // For crypto-to-USD or USD-to-crypto, use simple price API
    const fromIsNativeCrypto = isNativeCryptoCurrency(fromCurrency)
    const toIsNativeCrypto = isNativeCryptoCurrency(toCurrency)

    // Handle crypto <-> USD conversions
    if (
      (fromCurrency === Currency.Usd && toIsNativeCrypto) ||
      (fromIsNativeCrypto && toCurrency === Currency.Usd)
    ) {
      const cryptoCurrency = fromCurrency === Currency.Usd ? toCurrency : fromCurrency
      if (!isNativeCryptoCurrency(cryptoCurrency)) {
        if (effectiveConfig.enableDetailedLogging) {
          getLogger().warn(`Currency: Unsupported crypto currency for CoinGecko ${cryptoCurrency}`)
        }
        return null
      }
      const coinIds = getCoinGeckoNativeTokenIds(nativeChainForCryptoCurrency(cryptoCurrency))

      const price = await fetchCoinGeckoSimpleUsdPrice(coinIds, effectiveConfig)

      if (price == null) {
        if (effectiveConfig.enableDetailedLogging) {
          getLogger().warn(`Currency: No exchange rate found for ${cryptoCurrency} to usd`)
        }
        return null
      }

      // If converting from USD to crypto, divide by price; if converting from crypto to USD, multiply by price
      const rate = fromCurrency === Currency.Usd ? 1 / price : price

      // Cache the result if enabled (using unified cache system)
      if (effectiveConfig.enableCache) {
        const ttl = getTTLByKeySync(cacheKey)
        setCached(cacheKey, rate, ttl)
      }

      return rate
    }

    // For fiat-to-fiat with USD, use CoinGecko's exchange rates API
    // This handles cases like EUR -> USD, GBP -> USD, etc.
    if (
      (fromCurrency === Currency.Usd && !toIsNativeCrypto) ||
      (!fromIsNativeCrypto && toCurrency === Currency.Usd)
    ) {
      // Use CoinGecko's exchange rates endpoint for fiat currencies
      const fiatCurrency = fromCurrency === Currency.Usd ? toCurrency : fromCurrency
      const apiKey = effectiveConfig.apiKey || process.env.COINGECKO_API_KEY
      const apiKeyParam = apiKey ? `&x_cg_demo_api_key=${apiKey}` : ''
      const url = `https://api.coingecko.com/api/v3/exchange_rates${apiKeyParam}`

      // ✅ 货币转换 API 响应数据结构
      interface CoinGeckoExchangeRate {
        value?: number
        name?: string
        unit?: string
      }

      interface CoinGeckoExchangeRatesResponse {
        rates?: {
          [currency: string]: CoinGeckoExchangeRate
        }
        [key: string]: unknown
      }

      const response = await retryWithBackoff(
        () =>
          axios.get<CoinGeckoExchangeRatesResponse>(
            url,
            buildCoinGeckoAxiosConfig(url, effectiveConfig),
          ),
        {
          maxAttempts: effectiveConfig.maxRetryAttempts,
          initialDelay: effectiveConfig.retryInitialDelay,
          maxDelay: effectiveConfig.retryMaxDelay,
          onRetry: (attempt, error) => {
            if (effectiveConfig.enableDetailedLogging) {
              getLogger().debug(
                `Currency: Retrying exchange rate fetch (attempt ${attempt}/${effectiveConfig.maxRetryAttempts})`,
                {
                  fromCurrency,
                  toCurrency,
                  error: error instanceof Error ? error.message : String(error),
                },
              )
            }
          },
        },
      )

      const rates = response.data?.rates
      if (!rates) {
        getLogger().warn(`Currency: No rates found in CoinGecko exchange_rates API response`, {
          fromCurrency,
          toCurrency,
        })
        return null
      }

      // CoinGecko exchange_rates API returns rates relative to BTC
      // USD rate = 1 BTC in USD, EUR rate = 1 BTC in EUR
      // To convert USD to EUR: (EUR rate) / (USD rate) = (1 BTC / EUR) / (1 BTC / USD) = USD / EUR
      const usdRate = rates.usd?.value // 1 BTC = X USD
      const fiatRate = rates[fiatCurrency.toLowerCase()]?.value // 1 BTC = Y EUR (or other fiat)

      if (!usdRate || !fiatRate) {
        // Always log this warning to help debug issues
        getLogger().warn(`Currency: No exchange rate found for ${fromCurrency} to ${toCurrency}`, {
          hasUsdRate: !!usdRate,
          hasFiatRate: !!fiatRate,
          usdRate,
          fiatRate,
          fiatCurrency,
          fromCurrency,
          toCurrency,
          availableRates: Object.keys(rates),
          responseData: JSON.stringify(Object.keys(rates).slice(0, 10)),
        })
        return null
      }

      // Calculate rate: if converting from USD to EUR, rate = EUR_rate / USD_rate
      // This gives us: 1 USD = (EUR_rate / USD_rate) EUR
      // Example: If 1 BTC = 87791.99 USD and 1 BTC = 73407.36 EUR
      // Then 1 USD = 73407.36 / 87791.99 = 0.836151 EUR
      // If converting from EUR to USD, rate = USD_rate / EUR_rate
      // Example: 1 EUR = 87791.99 / 73407.36 = 1.196 USD
      const rate = fromCurrency === Currency.Usd ? fiatRate / usdRate : usdRate / fiatRate

      // Validate rate is reasonable (should be between 0.01 and 100 for most fiat pairs)
      if (rate <= 0 || !isFinite(rate) || isNaN(rate)) {
        getLogger().warn(
          `Currency: Invalid exchange rate calculated for ${fromCurrency} to ${toCurrency}`,
          {
            rate,
            usdRate,
            fiatRate,
            fromCurrency,
            toCurrency,
            fiatCurrency,
          },
        )
        return null
      }

      // Log calculation details for debugging (always log to help debug)
      getLogger().debug(`Currency: Exchange rate calculated for ${fromCurrency} to ${toCurrency}`, {
        fromCurrency,
        toCurrency,
        fiatCurrency,
        usdRate,
        fiatRate,
        calculatedRate: rate,
        formula:
          fromCurrency === Currency.Usd
            ? `${fiatRate} / ${usdRate} = ${rate}`
            : `${usdRate} / ${fiatRate} = ${rate}`,
      })

      // Cache the result if enabled (using unified cache system)
      if (effectiveConfig.enableCache) {
        const ttl = getTTLByKeySync(cacheKey)
        setCached(cacheKey, rate, ttl)
      }

      return rate
    }

    // Fallback: return null if we can't handle this conversion
    if (effectiveConfig.enableDetailedLogging) {
      getLogger().warn(`Currency: Unsupported currency conversion ${fromCurrency} to ${toCurrency}`)
    }
    return null
  } catch (error) {
    if (effectiveConfig.enableDetailedLogging) {
      if (axios.isAxiosError(error)) {
        getLogger().debug(
          `Currency: CoinGecko API error for ${fromCurrency} to ${toCurrency}, trying expired cache as fallback:`,
          {
            status: error.response?.status,
            message: error.message,
          },
        )
      } else {
        getLogger().debug(
          `Currency: Error fetching exchange rate for ${fromCurrency} to ${toCurrency}, trying expired cache as fallback:`,
          {
            error: error instanceof Error ? error.message : String(error),
          },
        )
      }
    }

    // Fallback: Use expired cache data if available and enabled
    // Note: Unified cache system handles expiration, but we can still use expired data as fallback
    if (
      effectiveConfig.useExpiredCacheFallback &&
      expiredCached !== null &&
      expiredCached !== undefined
    ) {
      if (effectiveConfig.enableDetailedLogging) {
        getLogger().debug(`Currency: Using expired cache as fallback for ${cacheKey}`, {
          fromCurrency,
          toCurrency,
          rate: expiredCached,
          cacheKey,
        })
      }
      return expiredCached
    }

    return null
  }
}

/**
 * Convert amount from one currency to another
 */
export async function convertCurrency(
  fromAmount: { currency: Currency; value: number },
  toCurrency: Currency,
  serviceConfig?: Partial<CurrencyServiceConfig>,
): Promise<{ value: number; currency: Currency } | null> {
  const effectiveConfig = serviceConfig ? { ...config, ...serviceConfig } : config

  try {
    if (fromAmount.value === 0) {
      return {
        value: 0,
        currency: toCurrency,
      }
    }

    const rate = await getExchangeRate(fromAmount.currency, toCurrency, effectiveConfig)

    if (rate === null) {
      // Always log failures to help debug
      getLogger().warn(
        `Currency: Failed to get exchange rate for ${fromAmount.currency} to ${toCurrency}`,
      )
      return null
    }

    // Always log conversion details to help debug
    getLogger().debug(
      `Currency: Converting ${fromAmount.value} ${fromAmount.currency} to ${toCurrency}`,
      {
        fromAmount: fromAmount.value,
        fromCurrency: fromAmount.currency,
        toCurrency,
        rate,
        convertedValue: fromAmount.value * rate,
      },
    )

    const convertedValue = fromAmount.value * rate

    return {
      value: convertedValue,
      currency: toCurrency,
    }
  } catch (error) {
    getLogger().error('Currency: Error converting currency:', error)
    return null
  }
}

/**
 * Clear expired cache entries
 * Note: Unified cache system handles expiration automatically via CacheCleanupManager
 * This function is kept for backward compatibility but delegates to unified cleanup
 */
export function cleanupCurrencyCache(): void {
  // Unified cache system handles cleanup automatically
  // This function is kept for backward compatibility
  getLogger().debug('Currency: Cleanup delegated to unified CacheCleanupManager')
}

/**
 * Clear all currency cache entries (useful for debugging or forced refresh)
 * Uses unified cache cleanup by key pattern
 */
export function clearCurrencyCache(): void {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- 避免与 currency 模块图循环依赖
  const { cleanupByKeyPattern } = require('../utils/CacheCleanupManager.js')
  const cleared = cleanupByKeyPattern('exchangeRate:*')
  getLogger().debug('Currency: All exchange rate cache entries cleared', { cleared })
}

// 使用统一的清理管理器（延迟初始化，避免循环依赖）
// 测试环境下跳过，避免 Jest 中动态 import 触发 ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING_FLAG
let cleanupManagerInitialized = false
export async function initializeCurrencyCleanup(): Promise<void> {
  if (typeof process !== 'undefined' && process.env.NODE_ENV === 'test') {
    return
  }
  if (!cleanupManagerInitialized && typeof setInterval !== 'undefined') {
    const { cacheCleanupManager } = await import('../utils/CacheCleanupManager.js')

    // 注册 Currency 清理策略（清理间隔与 config.cacheTTL 一致：TTL/2）
    const cleanupIntervalMs = Math.max(60_000, Math.floor(config.cacheTTL / 2))
    cacheCleanupManager.registerStrategy('currency', {
      interval: cleanupIntervalMs,
      cleanupFn: cleanupCurrencyCache,
      description: `Currency 缓存清理（间隔 ${cleanupIntervalMs / 60_000} 分钟，TTL=${
        config.cacheTTL / 60_000
      } 分钟）`,
    })

    cleanupManagerInitialized = true
  }
}

// 延迟初始化（使用 config.cleanupInitialDelayMs）；测试环境不调度，避免 Jest 无法退出
if (
  typeof setInterval !== 'undefined' &&
  typeof process !== 'undefined' &&
  process.env.NODE_ENV !== 'test'
) {
  setTimeout(initializeCurrencyCleanup, config.cleanupInitialDelayMs)
}

// ============================================================================
// 规范化转换：复用 quoteService.calculations，供返回前端的金额/价格使用
// ============================================================================

/** 将链上最小单位金额转为人类可读字符串，供返回前端的 API 使用 */
export function normalizeTokenAmountForDisplay(rawAmount: string, decimals: number): string {
  return formatRawAmountToDisplay(rawAmount, decimals)
}

/**
 * Bridge Service
 *
 * Fetches cross-chain bridge quotes from bridge providers
 * Supports multiple bridge providers with fallback mechanism
 *
 * ✅ 与前端完全一致：占位符地址使用 chainAddresses.NATIVE_ADDRESS_FOR_TRADING_API
 *   前端 packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts 中
 *   NATIVE_ADDRESS_FOR_TRADING_API = '0x0000...'，请求中 native 代币使用该值；未提供 userAddress 时亦用此占位符。
 */

import { getLogger } from '../utils/logger.js'
import { BigNumber } from '@ethersproject/bignumber'
import axios, { AxiosError, type AxiosRequestConfig, type AxiosResponse } from 'axios'
import { BridgeQuoteUnavailableError } from '../constants/bridgeQuote.js'
import { applyOutboundProxyToAxiosConfig } from '../utils/outboundHttpProxy.js'
import { raceAgainstDeadline } from '../utils/rpcOperationTimeout.js'
import type { Maybe } from '../constants/chainAddresses.js'
import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  getChainFromChainId,
  getWrappedNativeAddressByChain,
} from '../constants/chainAddresses.js'
import {
  getAcrossSwapTargetAddresses,
  isKnownAcrossSwapTarget,
  parseAcrossSwapCalldata,
  resolveSpokePoolAddress,
} from '../routes/tradingApi/contracts/bridgeContractEncoding.js'
import { getBridgedTokenAddress } from '../utils/bridgeInfo.js'
import { getErrorMessage } from './error-helpers.js'

function buildBridgeProviderAxiosConfig(url: string, config: AxiosRequestConfig): AxiosRequestConfig {
  return applyOutboundProxyToAxiosConfig(url, config)
}

function isTransientBridgeProviderError(error: unknown): boolean {
  if (!(error instanceof AxiosError)) {
    return false
  }
  const code = error.code
  if (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNABORTED' ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN'
  ) {
    return true
  }
  const status = error.response?.status
  return status === 429 || status === 502 || status === 503 || status === 504
}

async function axiosGetBridgeProvider(
  url: string,
  config: AxiosRequestConfig,
): Promise<AxiosResponse> {
  const maxAttempts = Math.max(1, parseInt(process.env.BRIDGE_HTTP_RETRY_COUNT || '2', 10) || 2)
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await axios.get(url, buildBridgeProviderAxiosConfig(url, config))
    } catch (error) {
      lastError = error
      if (attempt < maxAttempts && isTransientBridgeProviderError(error)) {
        getLogger().debug('bridgeService', 'axiosGetBridgeProvider', 'Transient error, retrying', {
          url,
          attempt,
          error: getErrorMessage(error),
        })
        await new Promise((resolve) => setTimeout(resolve, 350))
        continue
      }
      throw error
    }
  }
  throw lastError
}

/**
 * 当需要用到某桥接提供方的 SpokePool 合约地址时，从此处取（多链 deployed-addresses 表）。
 * When a bridge provider contract address is needed, use resolveSpokePoolAddress for the origin chain.
 */
export function getBridgeProviderContractAddress(
  providerName: string,
  chainId?: number,
): string | undefined {
  if (providerName.toLowerCase() === 'across') {
    if (chainId != null) {
      return resolveSpokePoolAddress(chainId)
    }
    return resolveSpokePoolAddress(1)
  }
  return undefined
}

/**
 * 可执行的桥接交易（来自 Across 等提供商的 swapTx）
 */
export interface BridgeTransactionPayload {
  to: string
  data: string
  value?: string
  chainId: number
  gasLimit?: string
  gas?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
}

/**
 * Bridge Quote Response
 */
export interface BridgeQuoteResponse {
  /** 输出代币数量（考虑桥接费用和汇率） */
  outputAmount: string
  /** 桥接费用（以输入代币计价） */
  bridgeFee?: string
  /** 桥接提供商名称 */
  provider?: string
  /** 预估完成时间（毫秒） */
  estimatedFillTimeMs?: number
  /** 可执行交易（Across /swap/approval 返回的 swapTx，用于 POST /v1/swap 闭环） */
  transaction?: BridgeTransactionPayload
}

/**
 * Bridge Provider Configuration
 */
interface BridgeProviderConfig {
  /** 提供商名称 */
  name: string
  /** API 端点 URL */
  apiUrl?: string
  /** API Key（如果需要） */
  apiKey?: string
  /** 是否启用 */
  enabled: boolean
  /** 超时时间（毫秒） */
  timeout?: number
}

/**
 * Bridge Service Configuration
 */
interface BridgeServiceConfig {
  /** 是否启用桥接服务 */
  enabled: boolean
  /** 桥接提供商列表 */
  providers: BridgeProviderConfig[]
  /** 默认超时时间（毫秒） */
  defaultTimeout: number
  /** 是否使用占位符作为回退 */
  usePlaceholderFallback: boolean
  /** 是否优先使用本地数据源 */
  enableLocalDataPriority: boolean
  /** 默认桥接费用（BPS，基点，例如 10 = 0.1%） */
  defaultBridgeFeeBps: number
  /** 默认桥接完成时间（毫秒） */
  defaultBridgeFillTimeMs: number
}

/**
 * Overall budget for trying all bridge providers (must stay under Trading API quote deadline ~8.5s).
 * Sequential Socket+LiFi+Across per-provider timeouts can otherwise exceed withServiceDeadline
 * and surface as InternalServerError instead of BridgeQuoteUnavailable.
 */
function getBridgeQuoteOverallBudgetMs(): number {
  const parsed = Number.parseInt(process.env.BRIDGE_QUOTE_OVERALL_TIMEOUT_MS || '6000', 10)
  if (!Number.isFinite(parsed) || parsed < 1000) {
    return 6000
  }
  return Math.min(parsed, 8000)
}

function capBridgeProviderTimeoutMs(timeoutMs: number): number {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1) {
    return getBridgeQuoteOverallBudgetMs()
  }
  return Math.min(timeoutMs, getBridgeQuoteOverallBudgetMs())
}

/**
 * 加载桥接服务配置
 */
export function loadBridgeServiceConfig(): BridgeServiceConfig {
  const enabled = process.env.BRIDGE_SERVICE_ENABLED?.trim().toLowerCase() === 'true'
  const defaultTimeout = parseInt(process.env.BRIDGE_SERVICE_TIMEOUT || '5000', 10)

  // 配置桥接提供商
  const providers: BridgeProviderConfig[] = [
    {
      name: 'socket',
      apiUrl: process.env.SOCKET_API_URL || 'https://api.socket.tech/v2/quote',
      apiKey: process.env.SOCKET_API_KEY,
      enabled: process.env.SOCKET_ENABLED?.trim().toLowerCase() === 'true',
      timeout: capBridgeProviderTimeoutMs(parseInt(process.env.SOCKET_TIMEOUT || '5000', 10)),
    },
    {
      name: 'lifi',
      apiUrl: process.env.LIFI_API_URL || 'https://li.quest/v1/quote',
      apiKey: process.env.LIFI_API_KEY,
      enabled: process.env.LIFI_ENABLED?.trim().toLowerCase() === 'true',
      timeout: capBridgeProviderTimeoutMs(parseInt(process.env.LIFI_TIMEOUT || '5000', 10)),
    },
    {
      name: 'stargate',
      apiUrl: process.env.STARGATE_API_URL,
      apiKey: process.env.STARGATE_API_KEY,
      // Opt-in: no default API URL; avoid treating unset env as enabled (unlike Socket/LI.FI).
      enabled: process.env.STARGATE_ENABLED?.trim().toLowerCase() === 'true',
      timeout: capBridgeProviderTimeoutMs(parseInt(process.env.STARGATE_TIMEOUT || '5000', 10)),
    },
    {
      name: 'across',
      apiUrl: process.env.ACROSS_API_URL || 'https://app.across.to/api',
      apiKey: process.env.ACROSS_INTEGRATOR_ID,
      enabled: process.env.ACROSS_ENABLED?.trim().toLowerCase() === 'true',
      // Default under the 6s overall budget. An 8s axios timeout lets indicative_quote + quote
      // both lose raceAgainstDeadline while Across is still in flight (yarn-dev diary 12:56).
      timeout: capBridgeProviderTimeoutMs(parseInt(process.env.ACROSS_TIMEOUT || '5000', 10)),
    },
  ]

  return {
    enabled,
    providers: providers.filter((p) => p.enabled),
    defaultTimeout: capBridgeProviderTimeoutMs(defaultTimeout),
    usePlaceholderFallback: process.env.BRIDGE_USE_PLACEHOLDER_FALLBACK?.trim().toLowerCase() === 'true',
    enableLocalDataPriority: process.env.BRIDGE_ENABLE_LOCAL_DATA_PRIORITY?.trim().toLowerCase() === 'true',
    defaultBridgeFeeBps: parseInt(process.env.BRIDGE_DEFAULT_FEE_BPS || '10', 10), // 默认 0.1%
    defaultBridgeFillTimeMs: parseInt(process.env.BRIDGE_DEFAULT_FILL_TIME_MS || '300000', 10), // 默认 5 分钟
  }
}

export function buildAcrossSwapApprovalAuth(config: {
  bearerToken?: string | null
  integratorId?: string | null
}): { headers: Record<string, string>; integratorId?: string } {
  const headers: Record<string, string> = {}
  const bearer = config.bearerToken?.trim()
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`
  }
  const integratorId = config.integratorId?.trim() || undefined
  return { headers, integratorId }
}

function isNativeTradingApiAddress(address: string): boolean {
  return address.toLowerCase() === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
}

const acrossQuoteCache = new Map<string, BridgeQuoteResponse>()
/** Coalesce parallel indicative_quote + quote Across calls for the same key. */
const acrossQuoteInflight = new Map<string, Promise<BridgeQuoteResponse | null>>()

export function clearBridgeTransactionCache(): void {
  acrossQuoteCache.clear()
  acrossQuoteInflight.clear()
}

function acrossQuoteCacheKey(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  userAddress?: string | null,
): string {
  return [
    tokenIn.toLowerCase(),
    tokenInChainId,
    tokenOut.toLowerCase(),
    tokenOutChainId,
    amount,
    (userAddress ?? '').toLowerCase(),
  ].join(':')
}

/**
 * 验证以太坊地址格式
 */
function isValidEthereumAddress(address: Maybe<string>): boolean {
  if (!address || typeof address !== 'string') {
    return false
  }
  // 检查是否为有效的以太坊地址格式（0x 开头，42 字符，十六进制）
  return /^0x[a-fA-F0-9]{40}$/.test(address)
}

/**
 * 规范化用户地址（如果提供则验证，否则使用与前端一致的占位符）
 * 与前端 Trading API 的 NATIVE_ADDRESS_FOR_TRADING_API 同一值，供 Socket/LiFi 等 API 的 userAddress 参数。
 */
function normalizeUserAddress(userAddress?: string | null): string {
  if (userAddress && isValidEthereumAddress(userAddress)) {
    return userAddress.toLowerCase()
  }
  return NATIVE_ADDRESS_FOR_TRADING_API
}

/**
 * 将请求中的代币地址规范化为桥接提供商 API 所需格式。
 * 当前端传入 NATIVE_ADDRESS_FOR_TRADING_API (0x0000...) 表示原生币时，转为该链的 wrapped native 地址（如 WETH），
 * 与前端 tradingApi 的 getTokenAddressFromChainForTradingApi / getTokenAddressForApi 语义一致。
 * 跨链时若地址来自源链，通过 bridgeInfo 解析为目标链的等效地址（如 L1 USDC -> L2 USDC）。
 */
async function normalizeTokenAddressForProvider(
  tokenAddress: string,
  chainId: number
): Promise<string> {
  const { currencyFromChainIdAndAddress, isNativeCurrency } = await import('../graphql/utils/currencyResolver.js')
  const chain = getChainFromChainId(chainId)
  if (!chain) {return tokenAddress}
  const currency = currencyFromChainIdAndAddress(chainId, tokenAddress)
  if (currency !== null && isNativeCurrency(currency)) {
    return currency.wrapped?.address ?? getWrappedNativeAddressByChain(chain)
  }
  return tokenAddress
}

/**
 * 跨链桥接时，将 tokenOut 解析为目标链的 canonical 地址。
 * 若 frontend 传入 L1 地址（如 USDC mainnet）但 tokenOutChainId 为目标链（如 42161），
 * 通过 bridgeInfo 解析为 L2 地址（USDC Arbitrum）。
 */
async function resolveTokenOutForBridgeApi(
  tokenOut: string,
  tokenInChainId: number,
  tokenOutChainId: number
): Promise<string> {
  if (tokenInChainId === tokenOutChainId) {return tokenOut}
  const resolved = await getBridgedTokenAddress(tokenOut, tokenInChainId, tokenOutChainId)
  return resolved ?? tokenOut
}

/**
 * 跨链桥接时，将 tokenIn 解析为源链的 canonical 地址。
 * 若 frontend 传入 L2 地址（如 USDC Arbitrum）但 tokenInChainId 为源链（如 1），
 * 通过 bridgeInfo 解析为 L1 地址（USDC mainnet）。
 */
async function resolveTokenInForBridgeApi(
  tokenIn: string,
  tokenInChainId: number,
  tokenOutChainId: number
): Promise<string> {
  if (tokenInChainId === tokenOutChainId) {return tokenIn}
  const resolved = await getBridgedTokenAddress(tokenIn, tokenOutChainId, tokenInChainId)
  return resolved ?? tokenIn
}

/**
 * 从 Socket API 获取桥接报价
 *
 * @param tokenIn - 输入代币地址
 * @param tokenInChainId - 输入代币链 ID
 * @param tokenOut - 输出代币地址
 * @param tokenOutChainId - 输出代币链 ID
 * @param amount - 输入代币数量
 * @param config - 桥接提供商配置
 * @param userAddress - 可选的用户地址（如果未提供，使用占位符地址）
 * @returns BridgeQuoteResponse 或 null
 */
async function fetchQuoteFromSocket(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  config: BridgeProviderConfig,
  userAddress?: string | null
): Promise<BridgeQuoteResponse | null> {
  if (!config.apiUrl) {
    return null
  }

  // ✅ 跨链时通过 bridgeInfo 解析 L1↔L2 地址；前端传入 NATIVE 时转为 wrapped native 以匹配提供商 API
  const [resolvedTokenIn, resolvedTokenOut] = await Promise.all([
    resolveTokenInForBridgeApi(tokenIn, tokenInChainId, tokenOutChainId),
    resolveTokenOutForBridgeApi(tokenOut, tokenInChainId, tokenOutChainId),
  ])
  const [fromTokenAddress, toTokenAddress] = await Promise.all([
    normalizeTokenAddressForProvider(resolvedTokenIn, tokenInChainId),
    normalizeTokenAddressForProvider(resolvedTokenOut, tokenOutChainId),
  ])
  const normalizedUserAddress = normalizeUserAddress(userAddress)

  try {
    const response = await axiosGetBridgeProvider(config.apiUrl, {
      params: {
        fromChainId: tokenInChainId,
        toChainId: tokenOutChainId,
        fromTokenAddress,
        toTokenAddress,
        fromAmount: amount,
        userAddress: normalizedUserAddress, // ✅ 使用规范化后的地址（占位符或实际地址）
      },
      headers: config.apiKey
        ? {
            'X-API-KEY': config.apiKey,
            'Content-Type': 'application/json',
          }
        : {
            'Content-Type': 'application/json',
          },
      timeout: config.timeout || 5000,
      validateStatus: (status) => status >= 200 && status < 500,
    })

    if (response.status !== 200 || !response.data) {
      getLogger().debug('bridgeService', 'fetchQuoteFromSocket', 'Invalid response', {
        status: response.status,
        tokenInChainId,
        tokenOutChainId,
      })
      return null
    }

    const data = response.data
    // Socket API 响应格式：{ toAmount: string, ... }
    const outputAmount = data.toAmount || data.quote?.toAmount || null

    if (!outputAmount) {
      getLogger().debug('bridgeService', 'fetchQuoteFromSocket', 'No output amount in response', {
        tokenInChainId,
        tokenOutChainId,
      })
      return null
    }

    return {
      outputAmount: BigNumber.from(outputAmount).toString(),
      bridgeFee: data.bridgeFee ? BigNumber.from(data.bridgeFee).toString() : undefined,
      provider: 'socket',
      estimatedFillTimeMs: data.estimatedFillTimeMs || 300000, // 默认 5 分钟
    }
  } catch (error) {
    // 使用 AxiosError 提供更详细的错误信息
    const errorMessage = error instanceof AxiosError
      ? `HTTP ${error.response?.status || 'unknown'}: ${error.message}${error.response?.data ? ` - ${JSON.stringify(error.response.data)}` : ''}`
      : getErrorMessage(error)

    getLogger().debug('bridgeService', 'fetchQuoteFromSocket', 'Failed to fetch quote', {
      error: errorMessage,
      tokenInChainId,
      tokenOutChainId,
      statusCode: error instanceof AxiosError ? error.response?.status : undefined,
    })
    return null
  }
}

/**
 * 从本地数据源获取桥接报价
 *
 * ✅ 优先级 1: 从本地数据源计算桥接报价
 * ✅ 通过 USD 中转计算跨链汇率
 * ✅ 应用默认桥接费用
 *
 * @param tokenIn - 输入代币地址
 * @param tokenInChainId - 输入代币链 ID
 * @param tokenOut - 输出代币地址
 * @param tokenOutChainId - 输出代币链 ID
 * @param amount - 输入代币数量（字符串格式，wei 单位）
 * @param config - 桥接服务配置
 * @returns BridgeQuoteResponse 或 null（如果本地数据不可用）
 */
async function fetchQuoteFromLocalData(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  config: BridgeServiceConfig
): Promise<BridgeQuoteResponse | null> {
  try {
    // ✅ 获取代币信息（包括 decimals）+ USD 价（local market → getTokenPriceUSDForQuote）
    const { getTokenInfo, getTokenPriceUSDForQuote } = await import('./quoteService.blockchain.js')
    const { AddressValidator } = await import('../graphql/utils/validation.js')
    const { getLocalTokenForLookup } = await import('../graphql/services/localDataService.js')

    // 验证链 ID 并获取 Chain 枚举
    const tokenInChain = AddressValidator.validateChainFromChainIdSafe(tokenInChainId, 'tokenInChainId')
    const tokenOutChain = AddressValidator.validateChainFromChainIdSafe(tokenOutChainId, 'tokenOutChainId')

    if (!tokenInChain || !tokenOutChain) {
      getLogger().debug('bridgeService', 'fetchQuoteFromLocalData', 'Invalid chain IDs', {
        tokenInChainId,
        tokenOutChainId,
      })
      return null
    }

    // ✅ 跨链时通过 bridgeInfo 解析 L1↔L2 地址
    const [resolvedTokenIn, resolvedTokenOut] = await Promise.all([
      resolveTokenInForBridgeApi(tokenIn, tokenInChainId, tokenOutChainId),
      resolveTokenOutForBridgeApi(tokenOut, tokenInChainId, tokenOutChainId),
    ])

    // 透传实际请求参数：resolvedTokenIn/Out 为前端解析后的 token，不转 getNativeAddress
    const tokenInInfo = await getTokenInfo(resolvedTokenIn, tokenInChainId)
    const tokenOutInfo = await getTokenInfo(resolvedTokenOut, tokenOutChainId)

    const tokenInLocal = getLocalTokenForLookup(tokenInChain, resolvedTokenIn)
    const tokenOutLocal = getLocalTokenForLookup(tokenOutChain, resolvedTokenOut)

    // CLASSIC-aligned: prefer local market, then getTokenPriceUSDForQuote (derivedETH / gateway).
    const resolveUsd = async (
      chainId: number,
      tokenAddress: string,
      local: { market?: { price?: { value?: number } }; price?: number | string } | null | undefined,
    ): Promise<number | null> => {
      const raw = local?.market?.price?.value ?? local?.price
      if (raw != null) {
        const n = typeof raw === 'number' ? raw : parseFloat(String(raw))
        if (Number.isFinite(n) && n > 0) {
          return n
        }
      }
      return getTokenPriceUSDForQuote(chainId, tokenAddress)
    }

    const [priceIn, priceOut] = await Promise.all([
      resolveUsd(tokenInChainId, resolvedTokenIn, tokenInLocal),
      resolveUsd(tokenOutChainId, resolvedTokenOut, tokenOutLocal),
    ])

    if (
      priceIn == null ||
      priceOut == null ||
      !Number.isFinite(priceIn) ||
      !Number.isFinite(priceOut) ||
      priceIn <= 0 ||
      priceOut <= 0
    ) {
      getLogger().debug('bridgeService', 'fetchQuoteFromLocalData', 'Price not found for local-first bridge', {
        tokenIn: resolvedTokenIn,
        tokenOut: resolvedTokenOut,
        hasTokenInPrice: priceIn != null,
        hasTokenOutPrice: priceOut != null,
      })
      return null
    }

    // ✅ 计算汇率（通过 USD 中转）
    // 1 tokenIn = priceIn USD
    // 1 tokenOut = priceOut USD
    // 所以：1 tokenIn = (priceIn / priceOut) tokenOut
    const exchangeRate = priceIn / priceOut

    if (isNaN(exchangeRate) || !isFinite(exchangeRate) || exchangeRate <= 0) {
      getLogger().debug('bridgeService', 'fetchQuoteFromLocalData', 'Invalid exchange rate', {
        exchangeRate,
        priceIn,
        priceOut,
      })
      return null
    }

    // ✅ 计算输出金额（考虑 decimals）
    // amount 是输入代币的最小单位（wei），需要转换为实际数量
    // 1. 将输入金额转换为实际数量（除以 10^decimals）
    // 2. 乘以汇率得到输出代币的实际数量
    // 3. 乘以 10^decimals 得到输出代币的最小单位（wei）
    const inputAmount = BigNumber.from(amount)

    // 计算输入代币的实际数量（使用高精度计算）
    // 为了避免精度损失，我们使用 BigNumber 进行整数运算
    // 将汇率转换为整数（乘以 10^18 以保持精度）
    const exchangeRateScaled = BigNumber.from(Math.floor(exchangeRate * 1e18))

    // 计算输出金额（考虑 decimals 差异）
    // outputAmount = (inputAmount * exchangeRateScaled * 10^(tokenOutDecimals - tokenInDecimals)) / 10^18
    const decimalsDiff = tokenOutInfo.decimals - tokenInInfo.decimals
    let outputAmount: BigNumber

    if (decimalsDiff === 0) {
      // decimals 相同，直接计算
      outputAmount = inputAmount.mul(exchangeRateScaled).div(BigNumber.from(10).pow(18))
    } else if (decimalsDiff > 0) {
      // 输出代币 decimals 更大，需要乘以 10^diff
      outputAmount = inputAmount
        .mul(exchangeRateScaled)
        .mul(BigNumber.from(10).pow(decimalsDiff))
        .div(BigNumber.from(10).pow(18))
    } else {
      // 输出代币 decimals 更小，需要除以 10^|diff|
      outputAmount = inputAmount
        .mul(exchangeRateScaled)
        .div(BigNumber.from(10).pow(18 - decimalsDiff))
    }

    // ✅ 应用桥接费用（默认 0.1%，可配置）
    const bridgeFeeBps = config.defaultBridgeFeeBps || 10 // 默认 0.1%
    const bridgeFeeMultiplier = BigNumber.from(10000 - bridgeFeeBps)
    const finalOutputAmount = outputAmount.mul(bridgeFeeMultiplier).div(10000)

    // ✅ 计算桥接费用（以输入代币计价）
    const bridgeFee = inputAmount.mul(bridgeFeeBps).div(10000)

    getLogger().info('bridgeService', 'fetchQuoteFromLocalData', 'Bridge quote calculated from local data', {
      tokenIn: resolvedTokenIn,
      tokenOut: resolvedTokenOut,
      tokenInChainId,
      tokenOutChainId,
      inputAmount: amount,
      outputAmount: finalOutputAmount.toString(),
      exchangeRate,
      priceIn,
      priceOut,
      bridgeFeeBps,
      bridgeFee: bridgeFee.toString(),
      provider: 'local_data',
    })

    return {
      outputAmount: finalOutputAmount.toString(),
      bridgeFee: bridgeFee.toString(),
      provider: 'local_data',
      estimatedFillTimeMs: config.defaultBridgeFillTimeMs || 300000, // 默认 5 分钟
    }
  } catch (error) {
    getLogger().debug('bridgeService', 'fetchQuoteFromLocalData', 'Failed to fetch quote from local data', {
      error: getErrorMessage(error),
      tokenInChainId,
      tokenOutChainId,
    })
    return null
  }
}

/**
 * 从 LI.FI API 获取桥接报价
 *
 * @param tokenIn - 输入代币地址
 * @param tokenInChainId - 输入代币链 ID
 * @param tokenOut - 输出代币地址
 * @param tokenOutChainId - 输出代币链 ID
 * @param amount - 输入代币数量
 * @param config - 桥接提供商配置
 * @param userAddress - 可选的用户地址（如果未提供，使用占位符地址）
 * @returns BridgeQuoteResponse 或 null
 */
async function fetchQuoteFromLifi(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  config: BridgeProviderConfig,
  userAddress?: string | null
): Promise<BridgeQuoteResponse | null> {
  if (!config.apiUrl) {
    return null
  }

  // ✅ 跨链时通过 bridgeInfo 解析 L1↔L2 地址；前端传入 NATIVE 时转为 wrapped native 以匹配提供商 API
  const [resolvedTokenIn, resolvedTokenOut] = await Promise.all([
    resolveTokenInForBridgeApi(tokenIn, tokenInChainId, tokenOutChainId),
    resolveTokenOutForBridgeApi(tokenOut, tokenInChainId, tokenOutChainId),
  ])
  const [fromToken, toToken] = await Promise.all([
    normalizeTokenAddressForProvider(resolvedTokenIn, tokenInChainId),
    normalizeTokenAddressForProvider(resolvedTokenOut, tokenOutChainId),
  ])
  const normalizedUserAddress = normalizeUserAddress(userAddress)

  try {
    const response = await axiosGetBridgeProvider(config.apiUrl, {
      params: {
        fromChain: tokenInChainId,
        toChain: tokenOutChainId,
        fromToken,
        toToken,
        fromAmount: amount,
        fromAddress: normalizedUserAddress, // ✅ 使用规范化后的地址（占位符或实际地址）
      },
      headers: config.apiKey
        ? {
            'x-lifi-api-key': config.apiKey,
            'Content-Type': 'application/json',
          }
        : {
            'Content-Type': 'application/json',
          },
      timeout: config.timeout || 5000,
      validateStatus: (status) => status >= 200 && status < 500,
    })

    if (response.status !== 200 || !response.data) {
      getLogger().debug('bridgeService', 'fetchQuoteFromLifi', 'Invalid response', {
        status: response.status,
        tokenInChainId,
        tokenOutChainId,
      })
      return null
    }

    const data = response.data
    // LI.FI API 响应格式：{ estimate: { toAmount: string }, ... }
    const outputAmount = data.estimate?.toAmount || data.toAmount || null

    if (!outputAmount) {
      getLogger().debug('bridgeService', 'fetchQuoteFromLifi', 'No output amount in response', {
        tokenInChainId,
        tokenOutChainId,
      })
      return null
    }

    return {
      outputAmount: BigNumber.from(outputAmount).toString(),
      bridgeFee: data.estimate?.feeCosts?.[0]?.amount
        ? BigNumber.from(data.estimate.feeCosts[0].amount).toString()
        : undefined,
      provider: 'lifi',
      estimatedFillTimeMs: data.estimate?.estimatedDuration || 300000, // 默认 5 分钟
    }
  } catch (error) {
    // 使用 AxiosError 提供更详细的错误信息
    const errorMessage = error instanceof AxiosError
      ? `HTTP ${error.response?.status || 'unknown'}: ${error.message}${error.response?.data ? ` - ${JSON.stringify(error.response.data)}` : ''}`
      : getErrorMessage(error)

    getLogger().debug('bridgeService', 'fetchQuoteFromLifi', 'Failed to fetch quote', {
      error: errorMessage,
      tokenInChainId,
      tokenOutChainId,
      statusCode: error instanceof AxiosError ? error.response?.status : undefined,
    })
    return null
  }
}

/** Default fill time for Across (mainnet ~2s; use 3s as fallback). */
const ACROSS_DEFAULT_FILL_TIME_SEC = 3

/**
 * Accept Across swapTx only when `to` matches deployed SpokePool/periphery on the origin chain.
 * Returns undefined when the API points at an unknown contract (quote amounts may still be used).
 */
function acceptAcrossSwapTransaction(
  transaction: BridgeTransactionPayload,
): BridgeTransactionPayload | undefined {
  const originChainId = transaction.chainId
  if (!isKnownAcrossSwapTarget(originChainId, transaction.to)) {
    const knownTargets = getAcrossSwapTargetAddresses(originChainId)
    // Put swapTxTo in the message — Playwright diary printf omits unstructured meta.
    getLogger().warn(
      'bridgeService',
      'acceptAcrossSwapTransaction',
      `Rejecting Across swapTx: unknown contract target originChainId=${originChainId} swapTxTo=${transaction.to} known=${knownTargets.join(',')}`,
      {
        originChainId,
        swapTxTo: transaction.to,
        expectedSpokePool: resolveSpokePoolAddress(originChainId),
        knownTargets,
      },
    )
    return undefined
  }

  const parsed = parseAcrossSwapCalldata(transaction.data)
  if (parsed) {
    getLogger().debug('bridgeService', 'acceptAcrossSwapTransaction', 'Parsed Across swapTx calldata', {
      originChainId,
      functionName: parsed.functionName,
      signature: parsed.signature,
      innerCalls: parsed.innerCalls?.map((c) => c.functionName),
    })
  } else {
    getLogger().debug('bridgeService', 'acceptAcrossSwapTransaction', 'Across swapTx calldata could not be parsed', {
      originChainId,
      swapTxTo: transaction.to,
    })
  }

  return transaction
}

/**
 * 从 Across API 获取桥接报价
 * 使用 GET /swap/approval；Ethereum 主网 deposit 目标合约地址与 ACROSS_ETHEREUM_SPOKE_POOL 一致。
 *
 * Parallel indicative_quote + quote share one in-flight promise and cache late successes so
 * a timed-out waiter still warms the next request (yarn-dev diary 12:56).
 *
 * @see https://docs.across.to/reference/api-reference
 */
async function fetchQuoteFromAcross(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  config: BridgeProviderConfig,
  userAddress?: string | null
): Promise<BridgeQuoteResponse | null> {
  const cacheKey = acrossQuoteCacheKey(
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    userAddress,
  )
  const cached = acrossQuoteCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const inflight = acrossQuoteInflight.get(cacheKey)
  if (inflight) {
    return inflight
  }

  const pending = fetchQuoteFromAcrossUncached(
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    config,
    userAddress,
    cacheKey,
  ).finally(() => {
    acrossQuoteInflight.delete(cacheKey)
  })
  acrossQuoteInflight.set(cacheKey, pending)
  return pending
}

async function fetchQuoteFromAcrossUncached(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  config: BridgeProviderConfig,
  userAddress: string | null | undefined,
  cacheKey: string,
): Promise<BridgeQuoteResponse | null> {
  const baseUrl = config.apiUrl?.replace(/\/$/, '')
  if (!baseUrl) {
    return null
  }

  const [resolvedTokenIn, resolvedTokenOut] = await Promise.all([
    resolveTokenInForBridgeApi(tokenIn, tokenInChainId, tokenOutChainId),
    resolveTokenOutForBridgeApi(tokenOut, tokenInChainId, tokenOutChainId),
  ])
  const inputToken = isNativeTradingApiAddress(tokenIn)
    ? NATIVE_ADDRESS_FOR_TRADING_API
    : await normalizeTokenAddressForProvider(resolvedTokenIn, tokenInChainId)
  const outputToken = isNativeTradingApiAddress(tokenOut)
    ? NATIVE_ADDRESS_FOR_TRADING_API
    : await normalizeTokenAddressForProvider(resolvedTokenOut, tokenOutChainId)
  const depositor = normalizeUserAddress(userAddress)

  const auth = buildAcrossSwapApprovalAuth({
    bearerToken: process.env.ACROSS_API_KEY,
    integratorId: process.env.ACROSS_INTEGRATOR_ID ?? config.apiKey,
  })

  try {
    const response = await axiosGetBridgeProvider(`${baseUrl}/swap/approval`, {
      params: {
        tradeType: 'exactInput',
        amount,
        inputToken,
        outputToken,
        originChainId: tokenInChainId,
        destinationChainId: tokenOutChainId,
        depositor,
        recipient: depositor,
        slippage: 'auto',
        ...(auth.integratorId && { integratorId: auth.integratorId }),
      },
      headers: auth.headers,
      timeout: capBridgeProviderTimeoutMs(config.timeout ?? 5000),
      validateStatus: (status) => status >= 200 && status < 500,
    })

    if (response.status !== 200 || !response.data) {
      getLogger().debug('bridgeService', 'fetchQuoteFromAcross', 'Invalid response', {
        status: response.status,
        tokenInChainId,
        tokenOutChainId,
      })
      return null
    }

    const data = response.data
    const expectedOutput =
      data.expectedOutputAmount ?? data.minOutputAmount ?? data.steps?.bridge?.outputAmount
    if (!expectedOutput) {
      getLogger().debug('bridgeService', 'fetchQuoteFromAcross', 'No output amount in response', {
        tokenInChainId,
        tokenOutChainId,
      })
      return null
    }

    const bridgeFeeAmount =
      data.fees?.total?.amount ??
      data.fees?.bridge?.amount ??
      data.steps?.bridge?.fees?.amount
    const expectedFillTimeSec =
      typeof data.expectedFillTime === 'number'
        ? data.expectedFillTime
        : parseInt(String(data.expectedFillTime ?? ACROSS_DEFAULT_FILL_TIME_SEC), 10) || ACROSS_DEFAULT_FILL_TIME_SEC

    const swapTx = data.swapTx as {
      to?: string
      data?: string
      value?: string
      chainId?: number
      gas?: string
      maxFeePerGas?: string
      maxPriorityFeePerGas?: string
    } | undefined
    const rawTransaction: BridgeTransactionPayload | undefined =
      swapTx?.to && swapTx?.data
        ? {
            to: swapTx.to,
            data: swapTx.data,
            value: swapTx.value,
            chainId: swapTx.chainId ?? tokenInChainId,
            gasLimit: swapTx.gas,
            gas: swapTx.gas,
            maxFeePerGas: swapTx.maxFeePerGas,
            maxPriorityFeePerGas: swapTx.maxPriorityFeePerGas,
          }
        : undefined
    const transaction = rawTransaction ? acceptAcrossSwapTransaction(rawTransaction) : undefined

    const quote: BridgeQuoteResponse = {
      outputAmount: BigNumber.from(expectedOutput).toString(),
      bridgeFee: bridgeFeeAmount ? BigNumber.from(bridgeFeeAmount).toString() : undefined,
      provider: 'across',
      estimatedFillTimeMs: expectedFillTimeSec * 1000,
      transaction,
    }
    acrossQuoteCache.set(cacheKey, quote)
    return quote
  } catch (error) {
    const errorMessage =
      error instanceof AxiosError
        ? `HTTP ${error.response?.status ?? 'unknown'}: ${error.message}${error.response?.data ? ` - ${JSON.stringify(error.response.data)}` : ''}`
        : getErrorMessage(error)
    getLogger().debug('bridgeService', 'fetchQuoteFromAcross', 'Failed to fetch quote', {
      error: errorMessage,
      tokenInChainId,
      tokenOutChainId,
      statusCode: error instanceof AxiosError ? error.response?.status : undefined,
    })
    return null
  }
}

/** Fire-and-forget Across fetch so local-first responses still warm swapTx cache. */
function warmAcrossQuoteInBackground(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  userAddress: string | null | undefined,
  providers: BridgeProviderConfig[],
): void {
  const across = providers.find((p) => p.name.toLowerCase() === 'across')
  if (!across) {
    return
  }
  void fetchQuoteFromAcross(
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    across,
    userAddress,
  ).catch(() => undefined)
}

/**
 * 获取桥接报价（从多个提供商尝试，使用第一个成功的）
 *
 * @param tokenIn - 输入代币地址
 * @param tokenInChainId - 输入代币链 ID
 * @param tokenOut - 输出代币地址
 * @param tokenOutChainId - 输出代币链 ID
 * @param amount - 输入代币数量
 * @param userAddress - 可选的用户地址（如果未提供，使用占位符地址）
 * @returns BridgeQuoteResponse 或 null（如果所有提供商都失败）
 */
export async function getBridgeQuote(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  userAddress?: string | null
): Promise<BridgeQuoteResponse | null> {
  const config = loadBridgeServiceConfig()

  // 如果桥接服务未启用，返回 null
  if (!config.enabled) {
    getLogger().debug('bridgeService', 'getBridgeQuote', 'Bridge service disabled')
    return null
  }

  // ✅ 优先级 1: 如果启用了本地数据优先，先尝试从本地数据源获取
  // Priority 1: If local data priority is enabled, try local data source first
  if (config.enableLocalDataPriority) {
    const localQuote = await fetchQuoteFromLocalData(
      tokenIn,
      tokenInChainId,
      tokenOut,
      tokenOutChainId,
      amount,
      config
    )

    if (localQuote) {
      getLogger().info('bridgeService', 'getBridgeQuote', 'Bridge quote fetched from local data source (priority 1)', {
        tokenInChainId,
        tokenOutChainId,
        inputAmount: amount,
        outputAmount: localQuote.outputAmount,
        bridgeFee: localQuote.bridgeFee,
        provider: 'local_data',
      })
      // Return local-first under the 6s budget; warm Across so a later quote can use swapTx.
      warmAcrossQuoteInBackground(
        tokenIn,
        tokenInChainId,
        tokenOut,
        tokenOutChainId,
        amount,
        userAddress,
        config.providers,
      )
      return localQuote
    }

    getLogger().debug('bridgeService', 'getBridgeQuote', 'Local data not available, trying external providers', {
      tokenInChainId,
      tokenOutChainId,
    })
  }

  // 如果没有可用的提供商，返回 null
  if (config.providers.length === 0) {
    getLogger().debug('bridgeService', 'getBridgeQuote', 'No bridge providers configured')
    return null
  }

  // ✅ 优先级 2: 尝试从外部提供商获取报价（按顺序）
  // Priority 2: Try external providers (in order)
  for (const provider of config.providers) {
    try {
      let quote: BridgeQuoteResponse | null = null

      switch (provider.name.toLowerCase()) {
        case 'socket':
          quote = await fetchQuoteFromSocket(
            tokenIn,
            tokenInChainId,
            tokenOut,
            tokenOutChainId,
            amount,
            provider,
            userAddress // ✅ 传递用户地址参数
          )
          break
        case 'lifi':
          quote = await fetchQuoteFromLifi(
            tokenIn,
            tokenInChainId,
            tokenOut,
            tokenOutChainId,
            amount,
            provider,
            userAddress // ✅ 传递用户地址参数
          )
          break
        case 'across':
          quote = await fetchQuoteFromAcross(
            tokenIn,
            tokenInChainId,
            tokenOut,
            tokenOutChainId,
            amount,
            provider,
            userAddress
          )
          break
        default:
          getLogger().debug('bridgeService', 'getBridgeQuote', 'Unknown provider', {
            provider: provider.name,
          })
          continue
      }

      if (quote) {
        const providerContractAddress = getBridgeProviderContractAddress(provider.name, tokenInChainId)
        getLogger().info('bridgeService', 'getBridgeQuote', 'Bridge quote fetched successfully', {
          provider: provider.name,
          ...(providerContractAddress && { providerContractAddress }),
          tokenInChainId,
          tokenOutChainId,
          inputAmount: amount,
          outputAmount: quote.outputAmount,
          bridgeFee: quote.bridgeFee,
        })
        return quote
      }
    } catch (error) {
      getLogger().debug('bridgeService', 'getBridgeQuote', 'Provider failed', {
        provider: provider.name,
        error: getErrorMessage(error),
      })
      // 继续尝试下一个提供商
      continue
    }
  }

  // 所有提供商都失败
  getLogger().warn('bridgeService', 'getBridgeQuote', 'All bridge providers failed', {
    tokenInChainId,
    tokenOutChainId,
    providersCount: config.providers.length,
  })
  return null
}

/**
 * 获取桥接报价（带占位符回退）
 *
 * ✅ 占位符回退会考虑 decimals 差异，确保输出金额正确
 * Placeholder fallback considers decimals difference to ensure correct output amount
 *
 * @param tokenIn - 输入代币地址
 * @param tokenInChainId - 输入代币链 ID
 * @param tokenOut - 输出代币地址
 * @param tokenOutChainId - 输出代币链 ID
 * @param amount - 输入代币数量
 * @param userAddress - 可选的用户地址（如果未提供，使用占位符地址）
 * @returns BridgeQuoteResponse（如果桥接服务失败，返回考虑 decimals 的占位符）
 */
export async function getBridgeQuoteWithFallback(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  userAddress?: string | null
): Promise<BridgeQuoteResponse> {
  const config = loadBridgeServiceConfig()

  // Cap provider fan-out under Trading API request deadline so we throw BridgeQuoteUnavailable
  // (not InternalServerError from withServiceDeadline) when providers are slow/unavailable.
  let quote: BridgeQuoteResponse | null = null
  try {
    quote = await raceAgainstDeadline(
      getBridgeQuote(tokenIn, tokenInChainId, tokenOut, tokenOutChainId, amount, userAddress),
      getBridgeQuoteOverallBudgetMs(),
      'bridge quote overall timeout',
    )
  } catch (error) {
    getLogger().warn('bridgeService', 'getBridgeQuoteWithFallback', 'Bridge quote budget exceeded or failed', {
      error: getErrorMessage(error),
      tokenInChainId,
      tokenOutChainId,
      budgetMs: getBridgeQuoteOverallBudgetMs(),
    })
    quote = null
  }

  if (quote) {
    return quote
  }

  // ✅ 如果桥接服务失败且允许使用占位符回退，返回考虑 decimals 的占位符
  // If bridge service fails and placeholder fallback is allowed, return placeholder considering decimals
  if (config.usePlaceholderFallback) {
    try {
      // ✅ 获取代币信息以考虑 decimals 差异
      // Get token info to consider decimals difference
      const { getTokenInfo } = await import('./quoteService.blockchain.js')
      const [tokenInInfo, tokenOutInfo] = await Promise.all([
        getTokenInfo(tokenIn, tokenInChainId),
        getTokenInfo(tokenOut, tokenOutChainId),
      ])

      const inputAmount = BigNumber.from(amount)
      const decimalsDiff = tokenOutInfo.decimals - tokenInInfo.decimals

      // ✅ 计算输出金额（考虑 decimals 差异）
      // Calculate output amount (considering decimals difference)
      let outputAmount: BigNumber

      if (decimalsDiff === 0) {
        // decimals 相同，直接使用 1:1
        outputAmount = inputAmount
      } else if (decimalsDiff > 0) {
        // 输出代币 decimals 更大，需要乘以 10^diff
        outputAmount = inputAmount.mul(BigNumber.from(10).pow(decimalsDiff))
      } else {
        // 输出代币 decimals 更小，需要除以 10^|diff|
        outputAmount = inputAmount.div(BigNumber.from(10).pow(-decimalsDiff))
      }

      getLogger().info('bridgeService', 'getBridgeQuoteWithFallback', 'Using placeholder fallback (1:1 with decimals adjustment)', {
        tokenInChainId,
        tokenOutChainId,
        inputAmount: amount,
        outputAmount: outputAmount.toString(),
        tokenInDecimals: tokenInInfo.decimals,
        tokenOutDecimals: tokenOutInfo.decimals,
        decimalsDiff,
      })

      return {
        outputAmount: outputAmount.toString(), // ✅ 考虑 decimals 的 1:1 占位符
        provider: 'placeholder',
        estimatedFillTimeMs: config.defaultBridgeFillTimeMs || 300000, // 使用配置的默认时间
      }
    } catch (error) {
      // 如果获取代币信息失败，使用简单的 1:1 占位符（不考虑 decimals）
      getLogger().warn('bridgeService', 'getBridgeQuoteWithFallback', 'Failed to get token info for placeholder, using simple 1:1', {
        error: getErrorMessage(error),
        tokenInChainId,
        tokenOutChainId,
      })

      return {
        outputAmount: amount, // 简单的 1:1 占位符（不考虑 decimals）
        provider: 'placeholder',
        estimatedFillTimeMs: config.defaultBridgeFillTimeMs || 300000,
      }
    }
  }

  // 如果不允许占位符回退，抛出错误（与 Trading API BridgeQuoteUnavailable 契约一致）
  throw new BridgeQuoteUnavailableError()
}

/**
 * 获取桥接可执行交易（用于 POST /v1/swap 闭环）
 * 调用 Across /swap/approval 获取 swapTx，转换为前端可用的 TransactionRequest。
 * 文档要求不缓存该接口响应，每次创建 swap 时重新请求。
 *
 * @returns TransactionRequest 形状的对象，或 null（Across 不可用/未返回 swapTx 时回退占位）
 */
export async function getBridgeTransactionRequest(
  tokenIn: string,
  tokenInChainId: number,
  tokenOut: string,
  tokenOutChainId: number,
  amount: string,
  userAddress: string
): Promise<{
  to: string
  from: string
  data: string
  value: string
  chainId: number
  gasLimit?: string
  gasPrice?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
} | null> {
  const config = loadBridgeServiceConfig()
  if (!config.enabled) {
    return null
  }

  const acrossConfig = config.providers.find((p) => p.name === 'across')
  if (!acrossConfig?.apiUrl) {
    return null
  }

  const quote = await fetchQuoteFromAcross(
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    acrossConfig,
    userAddress
  )

  if (!quote?.transaction) {
    getLogger().debug('bridgeService', 'getBridgeTransactionRequest', 'No transaction in Across response', {
      tokenInChainId,
      tokenOutChainId,
    })
    return null
  }

  const tx = quote.transaction
  if (!isKnownAcrossSwapTarget(tx.chainId, tx.to)) {
    getLogger().warn('bridgeService', 'getBridgeTransactionRequest', 'Across transaction failed target validation', {
      tokenInChainId,
      tokenOutChainId,
      chainId: tx.chainId,
      to: tx.to,
      expectedSpokePool: resolveSpokePoolAddress(tx.chainId),
    })
    return null
  }

  const from = userAddress || '0x0000000000000000000000000000000000000000'
  const value =
    tx.value !== undefined && tx.value !== ''
      ? tx.value
      : '0'

  const result = {
    to: tx.to,
    from,
    data: tx.data,
    value,
    chainId: tx.chainId,
    ...(tx.gasLimit && { gasLimit: tx.gasLimit }),
    ...(tx.gas && !tx.gasLimit && { gasLimit: tx.gas }),
    ...(tx.maxFeePerGas && { maxFeePerGas: tx.maxFeePerGas }),
    ...(tx.maxPriorityFeePerGas && { maxPriorityFeePerGas: tx.maxPriorityFeePerGas }),
  }

  getLogger().info('bridgeService', 'getBridgeTransactionRequest', 'Bridge transaction from Across', {
    tokenInChainId,
    tokenOutChainId,
    to: tx.to,
    chainId: tx.chainId,
  })

  return result
}


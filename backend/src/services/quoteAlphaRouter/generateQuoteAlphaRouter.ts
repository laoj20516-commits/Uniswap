/**
 * 使用 @uniswap/smart-order-router AlphaRouter 生成 CLASSIC URA 报价。
 * 非 CLASSIC 路由类型委托给内置 generateQuote（与 slice 多 configs 行为一致）。
 *
 * Trading API 上多策略 `gasEstimates` 与 EIP-1559/legacy 费用计算集中在
 * `routes/tradingApi/services/gasEstimates.ts`（在拿到 `TransactionRequest` 后由 swap/approval 等调用），
 * 不在本模块内实现。
 */

import { BigNumber } from '@ethersproject/bignumber'
import {
  AlphaRouter,
  INTENT,
  StaticGasPriceProvider,
  SwapType,
} from '@uniswap/smart-order-router'
import type { AlphaRouterConfig, SwapOptions } from '@uniswap/smart-order-router'
import { DEFAULT_ROUTING_CONFIG_BY_CHAIN } from '@uniswap/smart-order-router/build/main/routers/alpha-router/config.js'
import { ChainId, CurrencyAmount, Percent, TradeType } from '@laotl5342/sdk-core'
import { Protocol } from '@laotl5342/router-sdk'
import { UniversalRouterVersion } from '@uniswap/universal-router-sdk'
import { getChainFromChainId, UNCONNECTED_ADDRESS } from '../../constants/chainAddresses.js'
import { currencyFromChainAndAddress } from '../../graphql/utils/currencyResolver.js'
import { getRpcProviderByChainId } from '../../utils/rpc.js'
import { getLogger } from '../../utils/logger.js'
import { computeClassicMarketPrice, generateQuote, sanitizeRouteTokenDecimals } from '../quoteService.js'
import { computeMidPriceFormatted } from '../quoteService.calculations.js'
import { computeClassicPortionFields } from '../quoteService.portion.js'
import { generateLimitOrderQuote, generateQuoteId } from '../quoteService.orderUtils.js'
import { generateRequestId } from '../hash-helpers.js'
import type { QuoteRequest, URAQuoteResponse, ClassicQuoteData, RoutingType } from '../quoteService.types.js'
import { getBackendRouteCachingProvider } from './backendRouteCache.js'
import { sorSwapRouteToUraRoute } from './sorSwapRouteToUraRoute.js'

/** 按链缓存默认 gas provider 的 AlphaRouter；带 gasPriceWei 覆盖时用独立 key，与 routing-api E2E 一致 */
const alphaRouterByKey = new Map<string, AlphaRouter>()
const DEFAULT_ALPHA_ROUTER_TIMEOUT_MS = 8000

/** 与 `UNISWAP_V2_POOLS_JSON_PATH` 一致；显式传入便于在 backend 侧发现配置（AlphaRouter 内部也会读该 env）。 */
function localV2PoolsJsonPathFromEnv(): string | undefined {
  const p = process.env.UNISWAP_V2_POOLS_JSON_PATH?.trim()
  return p || undefined
}
const STABLECOIN_ADDRESS_SET_BY_CHAIN: Record<number, Set<string>> = {
  1: new Set([
    '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', // USDC
    '0xdac17f958d2ee523a2206206994597c13d831ec7', // USDT
    '0x6b175474e89094c44da98b954eedeac495271d0f', // DAI
  ]),
}

function alphaRouterCacheKey(chainId: number, gasPriceWeiOverride?: string): string {
  const g = typeof gasPriceWeiOverride === 'string' ? gasPriceWeiOverride.trim() : ''
  return g ? `c:${chainId}:gas:${g}` : `c:${chainId}`
}

function parseRequestGasPriceWeiOverride(raw: string | undefined): BigNumber | null {
  if (raw === undefined) {
    return null
  }
  const s = raw.trim()
  if (!s) {
    return null
  }
  try {
    const bn = BigNumber.from(s)
    if (bn.lt(0)) {
      return null
    }
    return bn
  } catch {
    return null
  }
}

function getAlphaRouter(chainId: number, gasPriceWeiOverride?: string): AlphaRouter {
  const gasBn = parseRequestGasPriceWeiOverride(gasPriceWeiOverride)
  const key = alphaRouterCacheKey(chainId, gasBn != null ? gasPriceWeiOverride!.trim() : undefined)
  let r = alphaRouterByKey.get(key)
  if (!r) {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      throw new Error(`AlphaRouter: no RPC provider for chainId ${chainId}`)
    }
    const localV2PoolsJsonPath = localV2PoolsJsonPathFromEnv()
    const routeCachingProvider = getBackendRouteCachingProvider()
    r = new AlphaRouter({
      chainId: chainId as ChainId,
      provider,
      ...(localV2PoolsJsonPath ? { localV2PoolsJsonPath } : {}),
      ...(gasBn ? { gasPriceProvider: new StaticGasPriceProvider(gasBn) } : {}),
      ...(routeCachingProvider ? { routeCachingProvider } : {}),
    })
    alphaRouterByKey.set(key, r)
  }
  return r
}

function getClassicConfig(request: QuoteRequest) {
  return request.configs?.find(
    (c) => c && typeof c === 'object' && 'routingType' in c && (c as { routingType: string }).routingType === 'CLASSIC',
  ) as { protocols?: Protocol[] } | undefined
}

function protocolsForAlpha(classic: { protocols?: Protocol[] } | undefined): Protocol[] {
  const p = classic?.protocols
  if (p && p.length > 0) {return p}
  return [Protocol.V2, Protocol.V3, Protocol.MIXED]
}

function normalizeAddressLower(address: string): string {
  return address.trim().toLowerCase()
}

function isStablecoinPair(chainId: number, tokenIn: string, tokenOut: string): boolean {
  const stableSet = STABLECOIN_ADDRESS_SET_BY_CHAIN[chainId]
  if (!stableSet) {return false}
  return stableSet.has(normalizeAddressLower(tokenIn)) && stableSet.has(normalizeAddressLower(tokenOut))
}

function isAlphaRouterTimeoutError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('AlphaRouter: route timeout after ')
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeoutPromise = new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timeout after ${timeoutMs}ms`)), timeoutMs)
    })
    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (timer) {clearTimeout(timer)}
  }
}

function getSwapperFromRequest(request: QuoteRequest): string {
  const config = request.configs?.[0]
  const swapper =
    (config && typeof config === 'object' && 'swapper' in config && (config as { swapper?: string }).swapper) ||
    (config && typeof config === 'object' && 'recipient' in config && (config as { recipient?: string }).recipient) ||
    UNCONNECTED_ADDRESS
  return swapper
}

function sorIntentRoutingOverlay(request: QuoteRequest): Partial<AlphaRouterConfig> {
  if (request.intent === 'pricing') {
    return { intent: INTENT.PRICING, useCachedRoutes: true, optimisticCachedRoutes: true }
  }
  return { intent: INTENT.QUOTE, useCachedRoutes: true, optimisticCachedRoutes: true }
}

function parseDebugRoutingForAlphaRouter(request: QuoteRequest): Partial<AlphaRouterConfig> {
  const secret = process.env.UNICORN_SECRET?.trim()
  const reqSecret = typeof request.unicornSecret === 'string' ? request.unicornSecret.trim() : ''
  if (!request.debugRoutingConfig?.trim() || !secret || reqSecret !== secret) {
    return {}
  }
  try {
    const parsed: unknown = JSON.parse(request.debugRoutingConfig)
    if (parsed == null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    return parsed as Partial<AlphaRouterConfig>
  } catch {
    return {}
  }
}

function parseClassicSlippagePercent(slippageTolerance: string): Percent {
  const slippagePer10k = Math.round(parseFloat(slippageTolerance) * 100)
  return new Percent(slippagePer10k, 10_000)
}

function classicGetSwapOptionsForSor(
  request: QuoteRequest,
  options?: { universalRouterVersion?: '1.2' | '2.0' },
): SwapOptions | undefined {
  const raw = request.classicSlippageTolerance?.trim()
  if (!raw) {
    return undefined
  }
  const version =
    options?.universalRouterVersion === '1.2' ? UniversalRouterVersion.V1_2 : UniversalRouterVersion.V2_0
  const deadlineStr = request.classicDeadline?.trim()
  const deadlineSec = deadlineStr ? parseInt(deadlineStr, 10) : 360
  const deadlineOrPreviousBlockhash =
    Number.isFinite(deadlineSec) && deadlineSec > 0
      ? Math.floor(Date.now() / 1000) + deadlineSec
      : Math.floor(Date.now() / 1000) + 360
  return {
    type: SwapType.UNIVERSAL_ROUTER,
    version,
    deadlineOrPreviousBlockhash,
    recipient: request.classicRecipient?.trim() ?? '',
    slippageTolerance: parseClassicSlippagePercent(raw),
  }
}

/** 与 quoteService.generateQuote LIMIT_ORDER 分支一致，保证 limitPrice 与 classic.amountDecimals / quoteDecimals 对齐 */
function computeLimitPriceFromClassic(
  classic: ClassicQuoteData,
  tradeType: 'EXACT_INPUT' | 'EXACT_OUTPUT',
  tokenInDecimalsFallback: number,
  tokenOutDecimalsFallback: number,
): BigNumber {
  const parseLimitDecimals = (raw: string | undefined, fallback: number): number => {
    if (raw === undefined || raw === '') {
      return fallback
    }
    const n = parseInt(String(raw), 10)
    if (!Number.isFinite(n) || n < 0 || n > 255) {
      return fallback
    }
    return n
  }
  const amountBN = BigNumber.from(classic.amount)
  const quoteBN = BigNumber.from(classic.quote)
  const dIn = parseLimitDecimals(classic.amountDecimals, tokenInDecimalsFallback)
  const dOut = parseLimitDecimals(classic.quoteDecimals, tokenOutDecimalsFallback)
  if (tradeType === 'EXACT_INPUT') {
    const den = amountBN.mul(BigNumber.from(10).pow(dOut))
    return den.isZero() ? BigNumber.from(0) : quoteBN.mul(BigNumber.from(10).pow(dIn)).div(den)
  }
  const den = quoteBN.mul(BigNumber.from(10).pow(dOut))
  return den.isZero() ? BigNumber.from(0) : amountBN.mul(BigNumber.from(10).pow(dIn)).div(den)
}

export async function generateQuoteAlphaRouter(
  request: QuoteRequest,
  options?: { universalRouterVersion?: '1.2' | '2.0' },
): Promise<URAQuoteResponse> {
  const routingType = (request.configs?.[0]?.routingType ?? 'CLASSIC') as RoutingType
  const classicCfg = getClassicConfig(request)
  const intent = request.intent

  // 限价页「市价」：前端在 REACT_APP_QUOTE_LIMIT_MARKET_PRICE_FORCE_LIMIT_ORDER 下只发 configs[0].routingType=LIMIT_ORDER，
  // 但仍需要经典现货 route 供 executionPrice；若此处委托 local generateQuote，易与自研 route/精度不一致（如 USDC 展示天文数字）。
  const limitMarketPriceUsesSor =
    intent === 'limit_market_price' && routingType === 'LIMIT_ORDER'

  if (routingType !== 'CLASSIC' && !limitMarketPriceUsesSor) {
    getLogger().info('quoteAlphaRouter', 'Non-CLASSIC routing; delegating to local generateQuote', { routingType })
    return generateQuote(request, options)
  }

  const {
    tokenIn,
    tokenInChainId,
    tokenOut,
    tokenOutChainId,
    amount,
    type,
  } = request

  if (tokenInChainId !== tokenOutChainId) {
    getLogger().warn('quoteAlphaRouter', 'Cross-chain not supported by AlphaRouter mode; using local generateQuote')
    return generateQuote(request, options)
  }

  const chain = getChainFromChainId(tokenInChainId)
  if (!chain) {
    return generateQuote(request, options)
  }

  const buildSorClassicQuote = async (): Promise<{
    classic: ClassicQuoteData
    tokenInDecimals: number
    tokenOutDecimals: number
  }> => {
    const currencyIn = currencyFromChainAndAddress(chain, tokenIn)
    const currencyOut = currencyFromChainAndAddress(chain, tokenOut)
    if (!currencyIn || !currencyOut) {
      throw new Error('AlphaRouter: could not resolve currencyIn/currencyOut')
    }

    const isExactIn = type === 'EXACT_INPUT'
    const tradeType = isExactIn ? TradeType.EXACT_INPUT : TradeType.EXACT_OUTPUT
    const amountCurrency = isExactIn ? currencyIn : currencyOut
    const amountCA = CurrencyAmount.fromRawAmount(amountCurrency, amount)

    const hasExplicitProtocols = !!(classicCfg?.protocols && classicCfg.protocols.length > 0)
    const sorProtocols = hasExplicitProtocols
      ? protocolsForAlpha(classicCfg)
      : isStablecoinPair(tokenInChainId, tokenIn, tokenOut)
        ? [Protocol.V3]
        : protocolsForAlpha(classicCfg)
    const routingConfig: AlphaRouterConfig = {
      ...DEFAULT_ROUTING_CONFIG_BY_CHAIN(tokenInChainId as ChainId),
      ...sorIntentRoutingOverlay(request),
      protocols: sorProtocols,
      ...parseDebugRoutingForAlphaRouter(request),
    }

    const router = getAlphaRouter(tokenInChainId, request.gasPriceWei)
    const swapOpts = classicGetSwapOptionsForSor(request, options)
    const timeoutMs = Number.parseInt(process.env.ALPHA_ROUTER_TIMEOUT_MS ?? `${DEFAULT_ALPHA_ROUTER_TIMEOUT_MS}`, 10)
    const boundedTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_ALPHA_ROUTER_TIMEOUT_MS
    const swapRoute = await withTimeout(
      router.route(
        amountCA,
        isExactIn ? currencyOut : currencyIn,
        tradeType,
        swapOpts,
        routingConfig,
      ),
      boundedTimeoutMs,
      'AlphaRouter: route',
    )

    if (!swapRoute) {
      throw new Error('AlphaRouter: no route')
    }

    const {
      quote: qAmt,
      quoteGasAdjusted,
      trade,
      estimatedGasUsed,
      estimatedGasUsedQuoteToken,
      estimatedGasUsedUSD,
      gasPriceWei,
      blockNumber,
      hitsCachedRoute,
    } = swapRoute

    const typeParam = isExactIn ? 'exactIn' : 'exactOut'
    const { route: rawRoute, routeString } = sorSwapRouteToUraRoute(swapRoute, tokenInChainId, typeParam)
    const route = sanitizeRouteTokenDecimals(rawRoute)

    const quoteOut = qAmt.quotient.toString()
    const quoteGasAdjustedStr = quoteGasAdjusted.quotient.toString()

    const tokenInDecimals = currencyIn.wrapped.decimals
    const tokenOutDecimals = currencyOut.wrapped.decimals

    /** 与 quoteService.multihop / buildRouteAndQuote 一致：quote 字段为「非指定侧」的 raw，quoteDecimals 为其代币精度 */
    const amountDecimalsStr = String(isExactIn ? tokenInDecimals : tokenOutDecimals)
    const quoteDecimalsStr = String(isExactIn ? tokenOutDecimals : tokenInDecimals)

    let priceImpact = 0
    try {
      priceImpact = Number(trade.priceImpact.toFixed(4))
    } catch {
      /* ignore */
    }

    const requestId = generateRequestId('req')
    const quoteId = generateQuoteId(requestId)

    const midPriceFormatted = isExactIn
      ? computeMidPriceFormatted(amount, quoteOut, tokenInDecimals, tokenOutDecimals)
      : computeMidPriceFormatted(quoteOut, amount, tokenInDecimals, tokenOutDecimals)

    const marketPrice = isExactIn
      ? computeClassicMarketPrice({
          amount,
          quote: quoteOut,
          tokenInChainId,
          tokenOutChainId,
          tokenIn,
          tokenOut,
          tokenInDecimals,
          tokenOutDecimals,
        })
      : computeClassicMarketPrice({
          amount: quoteOut,
          quote: amount,
          tokenInChainId,
          tokenOutChainId,
          tokenIn,
          tokenOut,
          tokenInDecimals,
          tokenOutDecimals,
        })

    const swapper =
      (classicCfg && 'recipient' in classicCfg && (classicCfg as { recipient?: string }).recipient) ||
      (classicCfg && 'swapper' in classicCfg && (classicCfg as { swapper?: string }).swapper) ||
      undefined

    const slippageNum =
      classicCfg && 'slippageTolerance' in classicCfg && (classicCfg as { slippageTolerance?: number }).slippageTolerance != null
        ? Number((classicCfg as { slippageTolerance?: number }).slippageTolerance)
        : undefined

    const portionFields = computeClassicPortionFields(
      isExactIn ? quoteOut : amount,
      tokenOutDecimals,
    )

    const blockNumberStr =
      blockNumber == null ? '0' : (blockNumber as { toString: () => string }).toString()

    const classic: ClassicQuoteData = {
      requestId,
      quoteId,
      blockNumber: blockNumberStr,
      ...(hitsCachedRoute === true || hitsCachedRoute === false ? { hitsCachedRoutes: hitsCachedRoute } : {}),
      amount,
      amountDecimals: amountDecimalsStr,
      quote: quoteOut,
      quoteDecimals: quoteDecimalsStr,
      quoteGasAdjusted: quoteGasAdjustedStr,
      quoteGasAdjustedDecimals: quoteDecimalsStr,
      route,
      routeString,
      gasUseEstimate: estimatedGasUsed.toString(),
      gasUseEstimateUSD: estimatedGasUsedUSD.toExact(),
      gasPriceWei: gasPriceWei.toString(),
      gasUseEstimateQuote: estimatedGasUsedQuoteToken.quotient.toString(),
      gasUseEstimateQuoteDecimals: String(tokenOutDecimals),
      ...(midPriceFormatted != null ? { midPriceFormatted } : {}),
      ...(marketPrice != null ? { marketPrice } : {}),
      input: { token: tokenIn, amount: isExactIn ? amount : quoteOut },
      output: { token: tokenOut, amount: isExactIn ? quoteOut : amount, recipient: swapper },
      swapper,
      chainId: tokenInChainId,
      slippage: slippageNum,
      tradeType: type,
      gasFee: estimatedGasUsed.toString(),
      gasFeeUSD: estimatedGasUsedUSD.toExact(),
      gasFeeQuote: estimatedGasUsedQuoteToken.quotient.toString(),
      gasPrice: gasPriceWei.toString(),
      maxFeePerGas: gasPriceWei.toString(),
      maxPriorityFeePerGas: gasPriceWei.toString(),
      txFailureReasons: [],
      priceImpact,
      aggregatedOutputs: [{ token: tokenOut, amount: isExactIn ? quoteOut : amount }],
      ...portionFields,
    }

    return { classic, tokenInDecimals, tokenOutDecimals }
  }

  try {
    const { classic, tokenInDecimals, tokenOutDecimals } = await buildSorClassicQuote()

    if (limitMarketPriceUsesSor) {
      const swapper = getSwapperFromRequest(request)
      const limitPrice = computeLimitPriceFromClassic(classic, type, tokenInDecimals, tokenOutDecimals)
      try {
        const limitOrderQuote = await generateLimitOrderQuote(request, classic, swapper, limitPrice.toString(), {
          syncAmountsWithClassic: true,
        })
        getLogger().info('quoteAlphaRouter', 'limit_market_price: LIMIT_ORDER built from SOR classic (generateLimitOrderQuote)', {
          requestId: classic.requestId,
          quoteId: limitOrderQuote.quoteId,
          limitPrice: limitPrice.toString(),
          tokenInChainId,
        })
        return {
          routing: 'LIMIT_ORDER',
          quote: limitOrderQuote,
          classicRouteEndpointsUseWrappedNative: true,
          allQuotes: [
            {
              routing: 'CLASSIC',
              quote: classic,
              classicRouteEndpointsUseWrappedNative: true,
              allQuotes: [],
            },
          ],
        }
      } catch (enc: unknown) {
        getLogger().warn('quoteAlphaRouter', 'SOR classic OK but generateLimitOrderQuote failed; falling back to local generateQuote', {
          error: enc instanceof Error ? enc.message : String(enc),
          stack: enc instanceof Error ? enc.stack : undefined,
        })
        return generateQuote(request, options)
      }
    }

    return {
      routing: 'CLASSIC',
      quote: classic,
      allQuotes: [],
    }
  } catch (e: unknown) {
    if (isAlphaRouterTimeoutError(e)) {
      getLogger().warn('quoteAlphaRouter', 'SOR timed out; falling back to local generateQuote', {
        error: e instanceof Error ? e.message : String(e),
        stack: e instanceof Error ? e.stack : undefined,
      })
      return generateQuote(request, options)
    }
    if (limitMarketPriceUsesSor) {
      getLogger().warn('quoteAlphaRouter', 'SOR failed for limit_market_price; falling back to local generateQuote', {
        error: e instanceof Error ? e.message : String(e),
        stack: e instanceof Error ? e.stack : undefined,
      })
      return generateQuote(request, options)
    }
    throw e
  }
}

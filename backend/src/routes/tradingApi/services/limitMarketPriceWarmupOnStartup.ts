/**
 * Warm URA POST /api/quote LIMIT_ORDER market-price for Playwright Limit tab (ETH→USDC).
 *
 * Production closed loop (no alternate shapes):
 * 1. FE `useMarketPriceAndFee` → `useRoutingAPITrade(EXACT_INPUT, 1 native, USDC, …, LimitMarketPrice)`
 * 2. FE body `tokenIn: SwapRouterNativeAssets.ETH` (`'ETH'`) — see `currencyAddressForSwapQuote`
 * 3. Backend `index` apiQuote normalizes native symbols → `getNativeAddress(chain)` (`DEFAULT_NATIVE_ADDRESS` /
 *    `0xeeee…eeee`) before `generateUnifiedRoutingQuote` — warmup calls the **post-ingress** request shape
 * 4. `configs: [{ routingType: LIMIT_ORDER }]` via {@link buildRoutingConfigForUnifiedQuote}
 * 5. Response `LimitOrderQuoteData.input/output.decimals` are {@link TokenInRouteDecimals} (`string`);
 *    native `input.token` is `DEFAULT_NATIVE_ADDRESS` (not Trading API `0x000…0`, not the request symbol)
 * 6. Display mid: {@link normalizeLimitMidPriceApiString} (LimitForm / `waitForLimitOrderMarketPriceQuote`)
 *
 * Diary 20260809-191331: cold first Limit `/api/quote` ~40s Slow / FE waitForResponse miss.
 */
import {
  buildRoutingConfigForUnifiedQuote,
  parseTokenInRouteDecimals,
} from '@uniswap/trading-api-route-types'
import { normalizeLimitMidPriceApiString } from 'utilities/src/tradingApi/limitMidPriceDisplay.js'
import {
  DEFAULT_NATIVE_ADDRESS,
  getChainFromChainId,
  getNativeAddress,
} from '../../../constants/chainAddresses.js'
import { generateUnifiedRoutingQuote } from '../../../services/generateUnifiedRoutingQuote.js'
import type {
  LimitOrderQuoteData,
  QuoteRequest,
  URAQuoteResponse,
} from '../../../services/quoteService.types.js'
import { getLogger } from '../../../utils/logger.js'

/** Same mainnet USDC as Limit.e2e / `currencyAddressForSwapQuote(USDC)`. */
const E2E_USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
/** WBTC mainnet — Limit tab `limitQuoteA` (EXACT_OUTPUT 1 native) cold path in tier-C dev. */
const WARMUP_WBTC_MAINNET = '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'
const E2E_MAINNET_CHAIN_ID = 1
/** 1 native unit — `useMarketPriceAndFee` `baseCurrencyAmount` (10 ** nativeDecimals). */
const E2E_ONE_NATIVE_RAW = '1000000000000000000'

/**
 * Post-ingress URA native for mainnet — same as `index` apiQuote after `'ETH'` → `getNativeAddress`.
 * Must not use Trading API `0x000…0` or leave the FE symbol `'ETH'` on this service call.
 */
function e2eMainnetNativeTokenInForUnifiedQuote(): string {
  const chain = getChainFromChainId(E2E_MAINNET_CHAIN_ID)
  if (chain == null) {
    throw new Error(`limitMarketPriceWarmup: unknown chainId ${E2E_MAINNET_CHAIN_ID}`)
  }
  return getNativeAddress(chain)
}

function buildLimitMarketPriceQuoteRequest(): QuoteRequest {
  return {
    tokenIn: e2eMainnetNativeTokenInForUnifiedQuote(),
    tokenInChainId: E2E_MAINNET_CHAIN_ID,
    tokenOut: E2E_USDC_MAINNET,
    tokenOutChainId: E2E_MAINNET_CHAIN_ID,
    amount: E2E_ONE_NATIVE_RAW,
    type: 'EXACT_INPUT',
    intent: 'limit_market_price',
    configs: [buildRoutingConfigForUnifiedQuote({ routingType: 'LIMIT_ORDER' })],
  }
}

/**
 * `useMarketPriceAndFee` when sell is WBTC / buy is ETH: EXACT_OUTPUT 1 native, LIMIT_ORDER.
 * Matches FE `limitQuoteA` (TradeType.EXACT_OUTPUT, baseCurrencyAmount, inputCurrency).
 */
function buildWbtcToEthLimitMarketPriceQuoteRequest(): QuoteRequest {
  return {
    tokenIn: WARMUP_WBTC_MAINNET,
    tokenInChainId: E2E_MAINNET_CHAIN_ID,
    tokenOut: e2eMainnetNativeTokenInForUnifiedQuote(),
    tokenOutChainId: E2E_MAINNET_CHAIN_ID,
    amount: E2E_ONE_NATIVE_RAW,
    type: 'EXACT_OUTPUT',
    intent: 'limit_market_price',
    configs: [buildRoutingConfigForUnifiedQuote({ routingType: 'LIMIT_ORDER' })],
  }
}

function shouldWarmTierCLimitMarketPriceOnStartup(): boolean {
  if (process.env.DISABLE_SWAP_WARMUP === 'true') {
    return false
  }
  if (process.env.LIMIT_MARKET_PRICE_WARMUP === 'false') {
    return false
  }
  if (process.env.LIMIT_MARKET_PRICE_WARMUP === 'true') {
    return true
  }
  return process.env.LOCAL_DATA_TIER?.trim().toUpperCase() === 'C'
}

function assertLimitOrderMarketPriceQuote(ura: URAQuoteResponse): {
  quote: LimitOrderQuoteData
  midPriceFormatted: string
} {
  if (ura.routing !== 'LIMIT_ORDER') {
    throw new Error(`expected LIMIT_ORDER, got ${String(ura.routing)}`)
  }
  const quote = ura.quote as LimitOrderQuoteData
  // Official TokenInRoute / LimitOrderQuoteData wire: decimals are strings.
  if (typeof quote.input?.decimals !== 'string' || typeof quote.output?.decimals !== 'string') {
    throw new Error(
      `LIMIT_ORDER input/output.decimals must be TokenInRouteDecimals (string), got input=${typeof quote.input?.decimals} output=${typeof quote.output?.decimals}`,
    )
  }
  parseTokenInRouteDecimals(quote.input.decimals)
  parseTokenInRouteDecimals(quote.output.decimals)

  const mid = normalizeLimitMidPriceApiString(quote.midPriceFormatted)
  if (mid == null || mid === '0') {
    throw new Error('LIMIT_ORDER missing display midPriceFormatted')
  }
  return { quote, midPriceFormatted: mid }
}

function assertE2eNativeSellLimitOrderMarketPriceQuote(ura: URAQuoteResponse): {
  quote: LimitOrderQuoteData
  midPriceFormatted: string
} {
  const result = assertLimitOrderMarketPriceQuote(ura)
  const inputToken = result.quote.input?.token?.trim().toLowerCase()
  if (inputToken !== DEFAULT_NATIVE_ADDRESS.toLowerCase()) {
    throw new Error(
      `LIMIT_ORDER input.token must be DEFAULT_NATIVE_ADDRESS (${DEFAULT_NATIVE_ADDRESS}), got ${String(result.quote.input?.token)}`,
    )
  }
  return result
}

/**
 * Primes the same `generateUnifiedRoutingQuote` path as live POST `/api/quote` Limit market mid.
 * Failures propagate — soft-fail would leave the first browser Limit quote cold (E2E degrade).
 */
export async function warmupE2eLimitMarketPriceQuote(): Promise<void> {
  if (process.env.PLAYWRIGHT_E2E !== '1' && process.env.IS_E2E_TEST !== 'true') {
    return
  }

  const startMs = Date.now()
  const request = buildLimitMarketPriceQuoteRequest()
  // ETH→USDC EXACT_INPUT only: when sell is native, `limitQuoteA` is skipToken (same currency).
  const ura = await generateUnifiedRoutingQuote(request)
  const { midPriceFormatted } = assertE2eNativeSellLimitOrderMarketPriceQuote(ura)

  getLogger().info('tradingApiWarmup: E2E Limit market-price LIMIT_ORDER warmed', {
    chainId: E2E_MAINNET_CHAIN_ID,
    tokenIn: request.tokenIn,
    tokenOut: request.tokenOut,
    midPriceFormatted,
    durationMs: Date.now() - startMs,
  })
}

/**
 * Tier-C dev closed loop: warm Limit tab market mid before first browser `/api/quote`.
 * Covers native→USDC (EXACT_INPUT) and WBTC→ETH (EXACT_OUTPUT) — same shapes as `useMarketPriceAndFee`.
 */
export async function warmupTierCLimitMarketPriceOnStartup(): Promise<void> {
  if (!shouldWarmTierCLimitMarketPriceOnStartup()) {
    return
  }

  const startMs = Date.now()

  const nativeToUsdcRequest = buildLimitMarketPriceQuoteRequest()
  const nativeToUsdcUra = await generateUnifiedRoutingQuote(nativeToUsdcRequest)
  assertLimitOrderMarketPriceQuote(nativeToUsdcUra)

  const wbtcToEthRequest = buildWbtcToEthLimitMarketPriceQuoteRequest()
  const wbtcToEthUra = await generateUnifiedRoutingQuote(wbtcToEthRequest)
  const { midPriceFormatted: wbtcMid } = assertLimitOrderMarketPriceQuote(wbtcToEthUra)

  getLogger().info('tradingApiWarmup: tier-C limit market-price paths warmed', {
    chainId: E2E_MAINNET_CHAIN_ID,
    nativeToUsdc: {
      tokenIn: nativeToUsdcRequest.tokenIn,
      tokenOut: nativeToUsdcRequest.tokenOut,
      type: nativeToUsdcRequest.type,
    },
    wbtcToEth: {
      tokenIn: wbtcToEthRequest.tokenIn,
      tokenOut: wbtcToEthRequest.tokenOut,
      type: wbtcToEthRequest.type,
      midPriceFormatted: wbtcMid,
    },
    durationMs: Date.now() - startMs,
  })
}

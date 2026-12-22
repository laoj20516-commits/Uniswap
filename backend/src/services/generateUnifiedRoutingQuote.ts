/**
 * Shared quote dispatch: official proxy-first (byte parity) → SOR → local closed loop.
 * Local-first (Tier C without API key) escalates empty V4/MIXED classics to AlphaRouter —
 * production routing-api parity for exotic pairs (e.g. ETH↔apxUSD via USDC).
 *
 * USD spot (`isUSDQuote`): Trading API synthesizes amounts from USD/derivedETH prices —
 * never AlphaRouter / pool routing (same as official gateway behavior).
 */

import { isBridgeQuoteUnavailableError } from '../routes/tradingApi/bridgeQuoteErrors.js'
import { getLogger } from '../utils/logger.js'
import {
  getSorEscalationTimeoutMs,
  MIN_SOR_ESCALATION_BUDGET_MS,
} from './config/quoteDataSourceConfig.js'
import {
  classicQuoteDataHasExecutableCalldata,
  classicUraResponseHasNoRoute,
  classicUraResponseLacksExecutableCalldata,
  isV4OnlyClassicRequest,
  shouldEscalateEmptyLocalClassicToSor,
  shouldPropagateSorFailureWithoutLocalFallback,
} from './escalateLocalClassicToSor.js'
import { isClassicUraResponse } from './uraQuoteGuards.js'
import { getUnifiedRoutingQuoteFallbackProvider } from './officialQuoteParity.js'
import { generateQuoteAlphaRouter } from './quoteAlphaRouter/generateQuoteAlphaRouter.js'
import { generateQuote } from './quoteService.js'
import type { QuoteRequest, URAQuoteResponse } from './quoteService.types.js'
import {
  getUnifiedRoutingQuoteProvider,
  type UnifiedRoutingQuoteProvider,
} from './unifiedRoutingQuoteMode.js'

function noRouteFoundError(): Error {
  return Object.assign(new Error('No route found'), { code: 'NO_ROUTE' })
}

function requiresExecutableCalldata(options?: GenerateUnifiedRoutingQuoteOptions): boolean {
  return options?.requireExecutableCalldata !== false
}

/**
 * Production Trading API: `isUSDQuote` is price-reference synthesis only (Buy / useUSDCPrice).
 * Skip SOR and executable-calldata escalation entirely.
 */
function generateUsdSpotLocalQuote(
  request: QuoteRequest,
  options?: GenerateUnifiedRoutingQuoteOptions,
): Promise<URAQuoteResponse> | null {
  if (request.isUSDQuote !== true) {
    return null
  }
  return generateQuote(request, {
    universalRouterVersion: options?.universalRouterVersion,
    deadlineAt: options?.deadlineAt,
  })
}

/**
 * Swap-path guard: reject only **CLASSIC** hops that cannot be executed (create_swap 500).
 * LIMIT_ORDER / DUTCH / BRIDGE successes must not be treated as "lacks classic calldata"
 * (`classicUraResponseLacksExecutableCalldata` is true for any non-classic URA shape).
 */
function shouldRejectNonExecutableLocalClassic(
  local: URAQuoteResponse,
  needCalldata: boolean,
  request: QuoteRequest,
): boolean {
  if (!needCalldata || request.isUSDQuote === true) {
    return false
  }
  if (!isClassicUraResponse(local)) {
    return false
  }
  return classicUraResponseLacksExecutableCalldata(local)
}

/**
 * After AlphaRouter failure: keep local classic only when it can recover (V2/V3/MIXED).
 * Never swallow BridgeQuoteUnavailable (re-running bridge blows Trading API deadline → InternalServerError).
 * Never replace V4-only / cross-chain failures with empty local classics.
 */
function shouldKeepLocalFallbackAfterSorError(request: QuoteRequest, error: unknown): boolean {
  if (isBridgeQuoteUnavailableError(error)) {
    return false
  }
  if (shouldPropagateSorFailureWithoutLocalFallback(request)) {
    return false
  }
  return true
}

async function generateLocalClassicWithSorEscalation(
  request: QuoteRequest,
  options?: GenerateUnifiedRoutingQuoteOptions,
): Promise<URAQuoteResponse> {
  const usdSpot = generateUsdSpotLocalQuote(request, options)
  if (usdSpot) {
    return usdSpot
  }
  const needCalldata = requiresExecutableCalldata(options)
  const local = await generateQuote(request, {
    universalRouterVersion: options?.universalRouterVersion,
    deadlineAt: options?.deadlineAt,
  })
  if (!shouldEscalateEmptyLocalClassicToSor(request, local, { requireExecutableCalldata: needCalldata })) {
    if (shouldRejectNonExecutableLocalClassic(local, needCalldata, request)) {
      throw noRouteFoundError()
    }
    return local
  }
  /** Cap calldata-only escalation so mixed-V4 encode gaps do not burn the full Trading API SLA. */
  const calldataEscalationCapMs = (() => {
    const raw = Number.parseInt(process.env.QUOTE_CALLDATA_ESCALATION_MAX_MS ?? '4000', 10)
    return Number.isFinite(raw) && raw > 0 ? raw : 4000
  })()
  let sorTimeoutMs = getSorEscalationTimeoutMs(options?.deadlineAt)
  if (
    needCalldata &&
    classicUraResponseLacksExecutableCalldata(local) &&
    !classicUraResponseHasNoRoute(local)
  ) {
    sorTimeoutMs = Math.min(sorTimeoutMs, calldataEscalationCapMs)
  }
  if (sorTimeoutMs < MIN_SOR_ESCALATION_BUDGET_MS) {
    getLogger().warn(
      'quoteService',
      'generateUnifiedRoutingQuote',
      'Skipping AlphaRouter escalation; remaining quote deadline budget too small',
      {
        sorTimeoutMs,
        minBudgetMs: MIN_SOR_ESCALATION_BUDGET_MS,
        tokenIn: request.tokenIn,
        tokenOut: request.tokenOut,
        tokenInChainId: request.tokenInChainId,
        v4Only: isV4OnlyClassicRequest(request),
        localLacksCalldata: classicUraResponseLacksExecutableCalldata(local),
        needCalldata,
      },
    )
    if (
      (isV4OnlyClassicRequest(request) ||
        shouldRejectNonExecutableLocalClassic(local, needCalldata, request)) &&
      request.isUSDQuote !== true
    ) {
      throw noRouteFoundError()
    }
    return local
  }
  try {
    const sor = await generateQuoteAlphaRouter(request, {
      ...options,
      skipLocalFallback: true,
      routeTimeoutMs: sorTimeoutMs,
    })
    const sorHasRoute = !classicUraResponseHasNoRoute(sor)
    const sorExecutable =
      sorHasRoute &&
      isClassicUraResponse(sor) &&
      (!needCalldata || classicQuoteDataHasExecutableCalldata(sor.quote))
    if (sorExecutable) {
      getLogger().info(
        'quoteService',
        'generateUnifiedRoutingQuote',
        needCalldata && classicUraResponseLacksExecutableCalldata(local)
          ? 'Escalated non-executable local classic to AlphaRouter (calldata closed loop)'
          : 'Escalated empty local classic to AlphaRouter (V4/MIXED production path)',
        {
          tokenIn: request.tokenIn,
          tokenOut: request.tokenOut,
          tokenInChainId: request.tokenInChainId,
        },
      )
      return sor
    }
    getLogger().warn(
      'quoteService',
      'generateUnifiedRoutingQuote',
      'AlphaRouter escalation also returned empty/non-executable route',
      {
        tokenIn: request.tokenIn,
        tokenOut: request.tokenOut,
        tokenInChainId: request.tokenInChainId,
        isUSDQuote: request.isUSDQuote === true,
        intent: request.intent,
        v4Only: isV4OnlyClassicRequest(request),
        needCalldata,
      },
    )
    if (isV4OnlyClassicRequest(request) && request.isUSDQuote !== true) {
      throw noRouteFoundError()
    }
  } catch (err) {
    if (isBridgeQuoteUnavailableError(err) || (err instanceof Error && (err as { code?: string }).code === 'NO_ROUTE')) {
      throw err
    }
    const errorMessage = err instanceof Error ? err.message : String(err)
    if (isV4OnlyClassicRequest(request) && request.isUSDQuote !== true) {
      getLogger().error(
        'quoteService',
        'generateUnifiedRoutingQuote',
        `AlphaRouter escalation failed for V4-only; not keeping empty local (${errorMessage})`,
        {
          error: errorMessage,
          tokenIn: request.tokenIn,
          tokenOut: request.tokenOut,
          tokenInChainId: request.tokenInChainId,
        },
      )
      throw err
    }
    getLogger().warn(
      'quoteService',
      'generateUnifiedRoutingQuote',
      `AlphaRouter escalation failed; keeping local classic (${errorMessage})`,
      {
        error: errorMessage,
        tokenIn: request.tokenIn,
        tokenOut: request.tokenOut,
        tokenInChainId: request.tokenInChainId,
        localLacksCalldata: classicUraResponseLacksExecutableCalldata(local),
        needCalldata,
      },
    )
  }
  // Swap path: never ship classic hops that create_swap cannot execute.
  // Indicative / amount-only: local amounts without calldata are acceptable.
  // Non-classic (LIMIT_ORDER / DUTCH / BRIDGE) already succeeded above — do not reject.
  if (shouldRejectNonExecutableLocalClassic(local, needCalldata, request)) {
    throw noRouteFoundError()
  }
  return local
}

export type GenerateUnifiedRoutingQuoteOptions = {
  universalRouterVersion?: '1.2' | '2.0' | '2.2.0'
  /**
   * `performance.now()` deadline from Trading API `withServiceDeadline`.
   * Caps AlphaRouter escalation so it cannot outlive the HTTP quote SLA (~8.5s).
   */
  deadlineAt?: number
  /**
   * Default true (POST /v1/quote swap). Indicative sets false — needs amounts only,
   * must not burn the quote SLA escalating mixed V4 locals to SOR for calldata.
   */
  requireExecutableCalldata?: boolean
}

/**
 * Local quote path after official proxy unavailable (or when provider is alpha-router / local).
 */
export async function generateUnifiedRoutingQuote(
  request: QuoteRequest,
  options?: GenerateUnifiedRoutingQuoteOptions,
): Promise<URAQuoteResponse> {
  const usdSpot = generateUsdSpotLocalQuote(request, options)
  if (usdSpot) {
    return usdSpot
  }
  const provider = getUnifiedRoutingQuoteProvider()
  if (provider === 'proxy-official') {
    return generateUnifiedRoutingQuoteAfterOfficialFallback(request, options)
  }
  return generateUnifiedRoutingQuoteWithProvider(request, provider, options)
}

/** Closed loop: alpha-router (SOR) → local generateQuote on failure. */
export async function generateUnifiedRoutingQuoteAfterOfficialFallback(
  request: QuoteRequest,
  options?: GenerateUnifiedRoutingQuoteOptions,
): Promise<URAQuoteResponse> {
  const usdSpot = generateUsdSpotLocalQuote(request, options)
  if (usdSpot) {
    return usdSpot
  }
  const fallback = getUnifiedRoutingQuoteFallbackProvider()
  if (fallback === 'alpha-router') {
    try {
      return await generateQuoteAlphaRouter(request, options)
    } catch (err) {
      if (!shouldKeepLocalFallbackAfterSorError(request, err)) {
        throw err
      }
      getLogger().warn('quoteService', 'generateUnifiedRoutingQuoteAfterOfficialFallback', 'alpha-router failed; falling back to local generateQuote', {
        error: err instanceof Error ? err.message : String(err),
        tokenIn: request.tokenIn,
        tokenOut: request.tokenOut,
        tokenInChainId: request.tokenInChainId,
      })
    }
  }
  return generateLocalClassicWithSorEscalation(request, options)
}

export async function generateUnifiedRoutingQuoteWithProvider(
  request: QuoteRequest,
  provider: UnifiedRoutingQuoteProvider,
  options?: GenerateUnifiedRoutingQuoteOptions,
): Promise<URAQuoteResponse> {
  const usdSpot = generateUsdSpotLocalQuote(request, options)
  if (usdSpot) {
    return usdSpot
  }
  if (provider === 'alpha-router') {
    try {
      return await generateQuoteAlphaRouter(request, options)
    } catch (err) {
      if (!shouldKeepLocalFallbackAfterSorError(request, err)) {
        throw err
      }
      getLogger().warn('quoteService', 'generateUnifiedRoutingQuoteWithProvider', 'alpha-router failed; falling back to local generateQuote', {
        error: err instanceof Error ? err.message : String(err),
      })
      return generateLocalClassicWithSorEscalation(request, options)
    }
  }
  if (provider === 'proxy-official') {
    return generateUnifiedRoutingQuoteAfterOfficialFallback(request, options)
  }
  return generateLocalClassicWithSorEscalation(request, options)
}

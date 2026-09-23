/**
 * Production-aligned escalation: local generateQuote cannot price V4/mixed paths
 * (e.g. WETH→USDC V3 + USDC→apxUSD V4). AlphaRouter/SOR is the authoritative finder —
 * same stack as packages/routing-api — so escalate empty classic routes when V4/MIXED
 * is in the protocol set instead of returning NOT_FOUND.
 *
 * Also escalate classics that found hops but lack executable calldata (local UR encoder
 * does not support mixed V4+V2/V3). Returning those as 200 breaks create_swap (500).
 */

import { classicProtocolFlagsFromConfigProtocols } from './classicRoutingProtocols.js'
import { isLocalAnvilForkExclusiveQuoteMode, shouldUseLocalGenerateQuoteWithoutSor } from './config/quoteDataSourceConfig.js'
import { alignRoutingTypeForCrossChainSwap } from './resolveCrossChainQuoteRouting.js'
import type { ClassicQuoteData, QuoteRequest, URAQuoteResponse } from './quoteService.types.js'
import { isClassicUraResponse } from './uraQuoteGuards.js'

function getClassicConfigProtocols(request: QuoteRequest): string[] | undefined {
  const cfg = request.configs?.[0]
  if (cfg == null || typeof cfg !== 'object' || !('protocols' in cfg)) {
    return undefined
  }
  const protocols = (cfg as { protocols?: string[] }).protocols
  return Array.isArray(protocols) ? protocols : undefined
}

/** True when CLASSIC configs request only V4 (no V2/V3/MIXED local fallback path). */
export function isV4OnlyClassicRequest(request: QuoteRequest): boolean {
  return classicProtocolFlagsFromConfigProtocols(getClassicConfigProtocols(request)).v4Only
}

/**
 * Cross-chain quotes are BRIDGE-only after alignment; local classic fallback cannot recover.
 * Also true when protocols are V4-only — empty local generateQuote is not a production substitute for SOR.
 */
export function shouldPropagateSorFailureWithoutLocalFallback(request: QuoteRequest): boolean {
  if (request.tokenInChainId !== request.tokenOutChainId) {
    return true
  }
  return isV4OnlyClassicRequest(request)
}

/** True when classic URA response has no executable hop path (frontend NOT_FOUND). */
export function classicUraResponseHasNoRoute(response: URAQuoteResponse): boolean {
  if (response.routing !== 'CLASSIC') {
    return false
  }
  // CLASSIC discriminant without classic payload = unusable for swap → treat as no route.
  if (!isClassicUraResponse(response)) {
    return true
  }
  const { route } = response.quote
  if (route.length === 0) {
    return true
  }
  return !route.some((path) => Array.isArray(path) && path.length > 0)
}

/**
 * Swap-ready classic needs v4Router, universalRouter, or SwapRouter02 methodParameters
 * (same contract as `swapService.buildTransactionFromClassicQuote`).
 */
export function classicQuoteDataHasExecutableCalldata(quote: ClassicQuoteData): boolean {
  if (quote.v4Router?.calldata && quote.v4Router.routerAddress) {
    return true
  }
  if (
    quote.universalRouter?.routerAddress &&
    quote.universalRouter.commands &&
    Array.isArray(quote.universalRouter.inputs)
  ) {
    return true
  }
  if (
    quote.methodParameters?.calldata &&
    typeof quote.methodParameters.calldata === 'string' &&
    quote.methodParameters.calldata !== '0x'
  ) {
    return true
  }
  return false
}

/** Route hops present but create_swap would 500 (mixed V4 encode gap, etc.). */
export function classicUraResponseLacksExecutableCalldata(response: URAQuoteResponse): boolean {
  if (!isClassicUraResponse(response)) {
    return true
  }
  if (classicUraResponseHasNoRoute(response)) {
    return false
  }
  return !classicQuoteDataHasExecutableCalldata(response.quote)
}

export type EscalateLocalClassicOptions = {
  /**
   * When true (default for POST /v1/quote swap), escalate / reject classics that have hops
   * but no UR/methodParameters/v4Router (create_swap would 500).
   * Indicative / amount-only pricing sets false — amounts without calldata are OK.
   */
  requireExecutableCalldata?: boolean
}

/**
 * Escalate local classic → AlphaRouter when:
 * - empty route + V4/MIXED protocols (production exotic-pair path), or
 * - hops present but no executable calldata **and** `requireExecutableCalldata` (swap path).
 *
 * Skipped for USD spot (`isUSDQuote`) — that path intentionally synthesizes amounts
 * without pool routes / calldata.
 *
 * Anvil exclusive local-first: still escalate **non-executable** swap routes; empty-route
 * escalation remains skipped for Anvil SLA.
 */
export function shouldEscalateEmptyLocalClassicToSor(
  request: QuoteRequest,
  response: URAQuoteResponse,
  options?: EscalateLocalClassicOptions,
): boolean {
  // Production Trading API: isUSDQuote skips pool search; empty route / no calldata is expected.
  if (request.isUSDQuote === true) {
    return false
  }
  const requested = request.configs?.[0]?.routingType ?? 'CLASSIC'
  const aligned = alignRoutingTypeForCrossChainSwap(
    requested,
    request.tokenInChainId,
    request.tokenOutChainId,
  )
  // Only same-chain CLASSIC (after cross-chain→BRIDGE alignment) may escalate to SOR.
  if (aligned !== 'CLASSIC') {
    return false
  }

  const requireExecutableCalldata = options?.requireExecutableCalldata !== false
  const noRoute = classicUraResponseHasNoRoute(response)
  const lacksCalldata =
    requireExecutableCalldata && classicUraResponseLacksExecutableCalldata(response)

  if (!noRoute && !lacksCalldata) {
    return false
  }

  const anvilLocalFirst =
    isLocalAnvilForkExclusiveQuoteMode() && shouldUseLocalGenerateQuoteWithoutSor()

  // Non-executable with hops (swap path): escalate including Anvil — otherwise create_swap 500.
  if (lacksCalldata) {
    return true
  }

  // Empty route: Anvil local-first keeps SLA (no SOR multicall storm).
  if (anvilLocalFirst) {
    return false
  }

  const flags = classicProtocolFlagsFromConfigProtocols(getClassicConfigProtocols(request))
  return flags.allowsV4 || flags.tokens.includes('MIXED')
}

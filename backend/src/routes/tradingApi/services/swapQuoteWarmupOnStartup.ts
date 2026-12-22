/**
 * Warm POST /v1/quote swap paths before first browser request (tier C production closed loop).
 *
 * Production paths: CLASSIC (AMM / FASTEST preview) and DUTCH_V2 (BEST_PRICE + UNISWAPX_V2)
 * with CLASSIC fallback within one HTTP deadline.
 * Cold first swap after listen can exceed QUOTE_REQUEST_DEADLINE_MS when graphPool / tokenInfo /
 * UniswapX encode are still cold — same class of issue as limitMarketPriceWarmup for E2E Limit tab.
 *
 * Runs when LOCAL_DATA_TIER=C (default in .env.defaults) unless DISABLE_SWAP_WARMUP or
 * SWAP_QUOTE_WARMUP=false. E2E Limit warmup remains Playwright-only; this primes the Swap tab.
 */
import { buildRoutingConfigForUnifiedQuote } from '@uniswap/trading-api-route-types'
import {
  DEFAULT_NATIVE_ADDRESS,
  getChainFromChainId,
  getNativeAddress,
} from '../../../constants/chainAddresses.js'
import { generateUnifiedRoutingQuote } from '../../../services/generateUnifiedRoutingQuote.js'
import type { QuoteRequest, URAQuoteResponse } from '../../../services/quoteService.types.js'
import { getLogger } from '../../../utils/logger.js'
import { getMonotonicMs, elapsedMonotonicMs } from '../../../services/time-helpers/index.js'

/** Same mainnet USDC as swap E2E / default Swap form. */
const WARMUP_USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
/** WBTC mainnet — Limit / USD pricing warmup pair. */
const WARMUP_WBTC_MAINNET = '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'
const WARMUP_MAINNET_CHAIN_ID = 1
/** 1 native unit — common display / quote scale on Swap. */
const WARMUP_ONE_NATIVE_RAW = '1000000000000000000'

function shouldWarmSwapQuoteOnStartup(): boolean {
  if (process.env.DISABLE_SWAP_WARMUP === 'true') {
    return false
  }
  if (process.env.SWAP_QUOTE_WARMUP === 'false') {
    return false
  }
  if (process.env.SWAP_QUOTE_WARMUP === 'true') {
    return true
  }
  return process.env.LOCAL_DATA_TIER?.trim().toUpperCase() === 'C'
}

function mainnetNativeTokenInForUnifiedQuote(): string {
  const chain = getChainFromChainId(WARMUP_MAINNET_CHAIN_ID)
  if (chain == null) {
    throw new Error(`swapQuoteWarmup: unknown chainId ${WARMUP_MAINNET_CHAIN_ID}`)
  }
  return getNativeAddress(chain)
}

function buildSwapClassicWarmupRequest(): QuoteRequest {
  return {
    tokenIn: mainnetNativeTokenInForUnifiedQuote(),
    tokenInChainId: WARMUP_MAINNET_CHAIN_ID,
    tokenOut: WARMUP_USDC_MAINNET,
    tokenOutChainId: WARMUP_MAINNET_CHAIN_ID,
    amount: WARMUP_ONE_NATIVE_RAW,
    type: 'EXACT_INPUT',
    configs: [buildRoutingConfigForUnifiedQuote({ routingType: 'CLASSIC' })],
  }
}

function buildSwapDutchV2WarmupRequest(): QuoteRequest {
  return {
    tokenIn: mainnetNativeTokenInForUnifiedQuote(),
    tokenInChainId: WARMUP_MAINNET_CHAIN_ID,
    tokenOut: WARMUP_USDC_MAINNET,
    tokenOutChainId: WARMUP_MAINNET_CHAIN_ID,
    amount: WARMUP_ONE_NATIVE_RAW,
    type: 'EXACT_INPUT',
    configs: [buildRoutingConfigForUnifiedQuote({ routingType: 'DUTCH_V2' })],
  }
}

/** Mainnet `spotPriceStablecoinAmount` scale (100k USDC) — `useStablecoinPrice` EXACT_OUTPUT. */
function buildUsdSpotPricingWarmupRequest(): QuoteRequest {
  return {
    tokenIn: WARMUP_WBTC_MAINNET,
    tokenInChainId: WARMUP_MAINNET_CHAIN_ID,
    tokenOut: WARMUP_USDC_MAINNET,
    tokenOutChainId: WARMUP_MAINNET_CHAIN_ID,
    amount: '100000000000',
    type: 'EXACT_OUTPUT',
    intent: 'pricing',
    isUSDQuote: true,
    configs: [buildRoutingConfigForUnifiedQuote({ routingType: 'CLASSIC' })],
  }
}

function assertWarmupQuoteHasOutputs(ura: URAQuoteResponse, label: string): void {
  if (ura.routing === 'CLASSIC') {
    const quote = ura.quote as { quote?: string; amount?: string }
    if (!quote?.amount || !quote?.quote) {
      throw new Error(`${label}: CLASSIC quote missing amount/quote`)
    }
    return
  }
  if (ura.routing === 'DUTCH_V2' || ura.routing === 'DUTCH_V3') {
    const orderInfo = (ura.quote as { orderInfo?: { outputs?: unknown[] } })?.orderInfo
    if (!orderInfo?.outputs?.length) {
      throw new Error(`${label}: ${ura.routing} quote missing order outputs`)
    }
    return
  }
  throw new Error(`${label}: unexpected routing ${String(ura.routing)}`)
}

/**
 * Primes generateUnifiedRoutingQuote for Swap (CLASSIC + DUTCH_V2 / UniswapX paths).
 * Failures are non-fatal in dev — log and continue listen (E2E Limit warmup is stricter).
 */
export async function warmupSwapQuoteOnStartup(): Promise<void> {
  if (!shouldWarmSwapQuoteOnStartup()) {
    return
  }

  const startMark = getMonotonicMs()

  const classicRequest = buildSwapClassicWarmupRequest()
  const classicUra = await generateUnifiedRoutingQuote(classicRequest)
  assertWarmupQuoteHasOutputs(classicUra, 'swapQuoteWarmup CLASSIC')

  const usdSpotRequest = buildUsdSpotPricingWarmupRequest()
  const usdSpotUra = await generateUnifiedRoutingQuote(usdSpotRequest)
  assertWarmupQuoteHasOutputs(usdSpotUra, 'swapQuoteWarmup USD spot')

  let dutchV2Routing: string | undefined
  if (process.env.SWAP_QUOTE_WARMUP_UNISWAPX !== 'false') {
    try {
      const dutchV2Request = buildSwapDutchV2WarmupRequest()
      const dutchV2Ura = await generateUnifiedRoutingQuote(dutchV2Request)
      assertWarmupQuoteHasOutputs(dutchV2Ura, 'swapQuoteWarmup DUTCH_V2')
      dutchV2Routing = dutchV2Ura.routing
    } catch (error) {
      getLogger().warn('tradingApiWarmup: DUTCH_V2 swap quote warmup failed (CLASSIC path still warm)', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  getLogger().info('tradingApiWarmup: tier-C swap quote paths warmed', {
    chainId: WARMUP_MAINNET_CHAIN_ID,
    tokenIn: DEFAULT_NATIVE_ADDRESS,
    tokenOut: WARMUP_USDC_MAINNET,
    classicRouting: classicUra.routing,
    usdSpotRouting: usdSpotUra.routing,
    dutchV2Routing,
    durationMs: elapsedMonotonicMs(startMark),
  })
}

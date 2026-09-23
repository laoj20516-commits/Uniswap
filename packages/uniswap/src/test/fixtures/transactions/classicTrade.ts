import { Pair } from '@laotl5342/v2-sdk'
import { Currency, CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import { FeeAmount, Pool, Route as V3Route } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { UNI, USDC_MAINNET, WBTC } from 'uniswap/src/constants/tokens'
import type {
  BridgeQuoteResponse,
  ClassicQuoteEnvelopeMissingBody,
  ClassicQuoteResponse,
} from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import {
  Routing,
  TradeType as TradingApiTradeType,
} from 'uniswap/src/data/tradingApi/__generated__'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { ClassicTrade } from 'uniswap/src/features/transactions/swap/types/trade'
import {
  getTokenAddressForApi,
  NATIVE_ADDRESS_FOR_TRADING_API,
  toTradingApiSupportedChainId,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'

export const TWENTY_MINUTES_FROM_NOW = Math.floor(Date.now() / 1000) + 60 * 20

/** Real v2-sdk pair for analytics (`instanceof Pair`, `Pair.getAddress`). Mirrors `parseV2PairApi` construction. */
export const MOCK_ANALYTICS_V2_PAIR = new Pair(
  CurrencyAmount.fromRawAmount(UNI[UniverseChainId.Mainnet], '1000000000000000000000'),
  CurrencyAmount.fromRawAmount(WBTC, '100000000'),
)

/** Shared v3 pool for UNI/WBTC classic trade tests (validateTrade, requireAcceptNewTrade, analytics). */
export const MOCK_UNI_WBTC_V3_POOL = new Pool(
  UNI[UniverseChainId.Mainnet],
  WBTC,
  FeeAmount.HIGH,
  '2437312313659959819381354528',
  '10272714736694327408',
  -69633,
)

const ZERO_V4_HOOKS = '0x0000000000000000000000000000000000000000'

/** Real v4-sdk pool for analytics (`instanceof V4Pool`, `pool.poolId`). Mirrors `parseV4PoolApi` construction. */
export const MOCK_ANALYTICS_V4_POOL = new V4Pool(
  UNI[UniverseChainId.Mainnet],
  WBTC,
  FeeAmount.HIGH,
  60,
  ZERO_V4_HOOKS,
  '2437312313659959819381354528',
  '10272714736694327408',
  -69633,
)

/** UNI → WBTC classic trade with configurable leg amounts (default 1000 / 1000). */
export function createMockUniToWbtcClassicTrade(
  outputAmountRaw: string,
  inputAmountRaw = '1000',
  overrides?: CreateMockClassicTradeParams,
): ClassicTrade {
  return createMockClassicTradeFromPool(
    MOCK_UNI_WBTC_V3_POOL,
    UNI[UniverseChainId.Mainnet],
    WBTC,
    inputAmountRaw,
    outputAmountRaw,
    overrides,
  )
}

export type CreateMockClassicTradeParams = {
  quote?: ClassicQuoteResponse
  deadline?: number
  tradeType?: TradeType
  v2Routes?: ConstructorParameters<typeof ClassicTrade>[0]['v2Routes']
  v3Routes?: ConstructorParameters<typeof ClassicTrade>[0]['v3Routes']
  v4Routes?: ConstructorParameters<typeof ClassicTrade>[0]['v4Routes']
  mixedRoutes?: ConstructorParameters<typeof ClassicTrade>[0]['mixedRoutes']
}

/** CLASSIC envelope without `quote` — matches {@link useTrade} `hasTradingApiQuoteBody` guard. */
export function buildClassicQuoteEnvelopeMissingBody(
  overrides: Partial<ClassicQuoteEnvelopeMissingBody> = {},
): ClassicQuoteEnvelopeMissingBody {
  return {
    requestId: 'test-req-missing-quote',
    routing: Routing.CLASSIC,
    permitData: null,
    ...overrides,
  }
}

export function createEmptyClassicQuoteResponse(
  overrides: Partial<NonNullable<ClassicQuoteResponse['quote']>> = {},
): ClassicQuoteResponse {
  return {
    requestId: 'mock-classic',
    routing: Routing.CLASSIC,
    permitData: null,
    quote: {
      chainId: toTradingApiSupportedChainId(UniverseChainId.Mainnet)!,
      route: [],
      quoteId: 'mock',
      blockNumber: '1',
      ...overrides,
    },
  }
}

export function createMockClassicTrade({
  quote = createEmptyClassicQuoteResponse(),
  deadline = TWENTY_MINUTES_FROM_NOW,
  tradeType = TradeType.EXACT_INPUT,
  v2Routes = [],
  v3Routes = [],
  v4Routes = [],
  mixedRoutes = [],
}: CreateMockClassicTradeParams = {}): ClassicTrade {
  return new ClassicTrade({
    quote,
    deadline,
    tradeType,
    v2Routes,
    v3Routes,
    v4Routes,
    mixedRoutes,
  })
}

export function createMockClassicTradeFromPool(
  pool: Pool,
  inputCurrency: Currency,
  outputCurrency: Currency,
  inputAmountRaw: string,
  outputAmountRaw: string,
  overrides?: CreateMockClassicTradeParams,
): ClassicTrade {
  return createMockClassicTrade({
    ...overrides,
    v3Routes: [
      {
        routev3: new V3Route([pool], inputCurrency, outputCurrency),
        inputAmount: CurrencyAmount.fromRawAmount(inputCurrency, inputAmountRaw),
        outputAmount: CurrencyAmount.fromRawAmount(outputCurrency, outputAmountRaw),
      },
    ],
  })
}

/** 1 ETH → 3000 USDC mid price for `useUSDCPrice` / USD spot hook tests. */
export function createMockClassicEthUsdcPriceTrade(
  chainId: UniverseChainId = UniverseChainId.Mainnet,
): ClassicTrade {
  const eth = NativeCurrency.onChain(chainId)
  const usdc = USDC_MAINNET
  const trade = ClassicTrade.fromUsdSpotQuoteLegs({
    quoteResponse: {
      requestId: 'eth-usdc-spot',
      routing: Routing.CLASSIC,
      permitData: null,
      quote: {
        chainId: toTradingApiSupportedChainId(chainId)!,
        route: [],
        quoteId: 'eth-usdc-spot',
        blockNumber: '1',
        input: { amount: '1000000000000000000', token: NATIVE_ADDRESS_FOR_TRADING_API },
        output: { amount: '3000000000', token: usdc.address },
        tradeType: TradingApiTradeType.EXACT_OUTPUT,
      },
    },
    deadline: TWENTY_MINUTES_FROM_NOW,
    currencyIn: eth,
    currencyOut: usdc,
    tradeType: TradeType.EXACT_OUTPUT,
  })
  if (!trade) {
    throw new Error('createMockClassicEthUsdcPriceTrade: failed to build trade')
  }
  return trade
}

/**
 * Router SDK rejects zero-route `ClassicTrade`; `useUSDCPrice` only reads `routing` + `routes[0]`.
 */
export function createMockClassicTradeWithEmptyRoutes(): ClassicTrade {
  return Object.assign(Object.create(ClassicTrade.prototype), {
    routing: Routing.CLASSIC,
    routes: [],
  }) as ClassicTrade
}

/**
 * Minimal `routes` shape for `getRouteAnalyticsData` (pools only; no RouterSDK constructor).
 */
export function createAnalyticsClassicRoutes(
  poolGroups: Array<Array<Pair | Pool | V4Pool>>,
): ClassicTrade['routes'] {
  return poolGroups.map((pools) => ({ pools })) as ClassicTrade['routes']
}

/** Classic trade stub when only `routing` + `routes` are read (e.g. analytics). */
export function createMockClassicTradeAnalyticsStub(routes: ClassicTrade['routes']): ClassicTrade {
  return Object.assign(Object.create(ClassicTrade.prototype), {
    routing: Routing.CLASSIC,
    routes,
  }) as ClassicTrade
}

/**
 * Production-aligned {@link BridgeQuoteResponse} fixture.
 * Shape mirrors backend `generateBridgeQuote` (`quoteService.orderUtils.ts`) and OpenAPI `BridgeQuote`:
 * input/output legs only — no `route`; price is derived client-side as `executionPrice`.
 * @see backend/src/routes/tradingApi/quote.integration.test.ts — `maps internal BRIDGE quote to Trading API BridgeQuote shape`
 */
export function createMockBridgeQuoteResponse({
  currencyIn,
  currencyOut,
  inputAmount = '1000000000000000000',
  outputAmount = '999000000',
  quoteId = 'bridge-quote-id',
  requestId = 'bridge-request-id',
  swapper = '0x0000000000000000000000000000000000000002',
  tradeType = TradingApiTradeType.EXACT_INPUT,
  quoteTimestamp = Math.floor(Date.now() / 1000),
  gasPrice = '30000000000',
  gasUseEstimate = '100000',
  gasFee = '3000000000000000',
  gasFeeUSD,
  estimatedFillTimeMs = 300_000,
  exclusivityDeadline = quoteTimestamp + 5 * 60,
  fillDeadline = quoteTimestamp + 60 * 60,
  portionAmount,
  portionBips = 0,
  portionRecipient = swapper,
}: {
  currencyIn: Currency
  currencyOut: Currency
  inputAmount?: string
  outputAmount?: string
  quoteId?: string
  requestId?: string
  swapper?: string
  tradeType?: TradingApiTradeType
  quoteTimestamp?: number
  gasPrice?: string
  gasUseEstimate?: string
  gasFee?: string
  gasFeeUSD?: string
  estimatedFillTimeMs?: number
  exclusivityDeadline?: number
  fillDeadline?: number
  portionAmount?: string
  portionBips?: number
  portionRecipient?: string
}): BridgeQuoteResponse {
  const inputToken = getTokenAddressForApi(currencyIn) ?? NATIVE_ADDRESS_FOR_TRADING_API
  const outputToken = getTokenAddressForApi(currencyOut) ?? NATIVE_ADDRESS_FOR_TRADING_API
  const sourceChainId = toTradingApiSupportedChainId(currencyIn.chainId) ?? currencyIn.chainId
  const destinationChainId =
    toTradingApiSupportedChainId(currencyOut.chainId) ?? currencyOut.chainId

  return {
    requestId,
    routing: Routing.BRIDGE,
    permitData: null,
    quote: {
      quoteId,
      chainId: sourceChainId,
      destinationChainId,
      swapper,
      input: { amount: inputAmount, token: inputToken },
      output: { amount: outputAmount, token: outputToken, recipient: swapper },
      tradeType,
      quoteTimestamp,
      gasPrice,
      gasUseEstimate,
      gasFee,
      estimatedFillTimeMs,
      exclusivityDeadline,
      fillDeadline,
      ...(gasFeeUSD !== undefined ? { gasFeeUSD } : {}),
      ...(portionAmount !== undefined
        ? { portionAmount, portionBips, portionRecipient }
        : { portionBips, portionAmount: '0', portionRecipient }),
    },
  }
}

/* eslint-disable max-lines */
import { BigNumber } from '@ethersproject/bignumber'
import { Pair, Route as V2Route } from '@laotl5342/v2-sdk'
import { MixedRouteSDK } from '@uniswap/router-sdk'
import { Currency, CurrencyAmount, Token, TradeType } from '@uniswap/sdk-core'
import { parseTokenInRouteDecimals } from '@uniswap/trading-api-route-types'
import { FeeAmount, TickMath, Pool as V3Pool, Route as V3Route } from '@laotl5342/v3-sdk'
import { Pool as V4Pool, Route as V4Route } from '@uniswap/v4-sdk'
import JSBI from 'jsbi'
import { useMemo } from 'react'
import { USDC_OPTIMISM, USDC_OPTIMISM_LEGACY } from 'uniswap/src/constants/tokens'
import { AutoSlippage } from 'uniswap/src/constants/transactions'
import {
  ClassicQuoteResponse,
  DiscriminatedQuoteResponse,
} from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import {
  BridgeQuote,
  ClassicQuote,
  HooksOptions,
  ProtocolItems,
  Quote,
  QuoteRequest,
  QuoteResponse,
  Routing,
  RoutingPreference,
  ChainId as TradingApiChainId,
  TokenInRoute as TradingApiTokenInRoute,
  V2PoolInRoute as TradingApiV2PoolInRoute,
  V3PoolInRoute as TradingApiV3PoolInRoute,
  V4PoolInRoute as TradingApiV4PoolInRoute,
  Urgency,
  V4PoolInRoute,
} from 'uniswap/src/data/tradingApi/__generated__/index'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { isL2ChainId } from 'uniswap/src/features/chains/utils'
import { DynamicConfigs, SwapConfigKey } from 'uniswap/src/features/gating/configs'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useDynamicConfigValue, useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { NativeCurrency } from 'uniswap/src/features/tokens/NativeCurrency'
import { ValueType, getCurrencyAmount } from 'uniswap/src/features/tokens/getCurrencyAmount'
import {
  BridgeTrade,
  ClassicTrade,
  PriorityOrderTrade,
  Trade,
  UniswapXV2Trade,
  UniswapXV3Trade,
} from 'uniswap/src/features/transactions/swap/types/trade'
import {
  DEFAULT_PROTOCOL_OPTIONS,
  FrontendSupportedProtocol,
  useProtocolsForChain,
} from 'uniswap/src/features/transactions/swap/utils/protocols'
import { CurrencyField } from 'uniswap/src/types/currency'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'
import { areCurrencyIdsEqual, currencyId } from 'uniswap/src/utils/currencyId'
import { getLogger } from 'utilities/src/logger/logger'
import { isInterface } from 'utilities/src/platform'

// Type aliases for global types
type Maybe<T> = T | null | undefined

export const NATIVE_ADDRESS_FOR_TRADING_API = '0x0000000000000000000000000000000000000000'
export const SWAP_GAS_URGENCY_OVERRIDE = isInterface ? Urgency.NORMAL : undefined // on Interface, use a normal urgency, else use TradingAPI default

interface TradingApiResponseToTradeArgs {
  currencyIn: Currency
  currencyOut: Currency
  tradeType: TradeType
  deadline: number | undefined
  data: DiscriminatedQuoteResponse | undefined
  isUsdSpotQuote?: boolean
}

export function createSyntheticClassicTradeForUsdSpot({
  data,
  currencyIn,
  currencyOut,
  tradeType,
  deadline,
}: {
  data: ClassicQuoteResponse
  currencyIn: Currency
  currencyOut: Currency
  tradeType: TradeType
  deadline: number
}): ClassicTrade | null {
  return ClassicTrade.fromUsdSpotQuoteLegs({
    quoteResponse: data,
    deadline,
    currencyIn,
    currencyOut,
    tradeType,
  })
}

export function transformTradingApiResponseToTrade(
  params: TradingApiResponseToTradeArgs,
): Trade | null {
  const { currencyIn, currencyOut, tradeType, deadline, data } = params

  switch (data?.routing) {
    case Routing.CLASSIC: {
      if (params.isUsdSpotQuote && deadline) {
        return createSyntheticClassicTradeForUsdSpot({
          data,
          currencyIn,
          currencyOut,
          tradeType,
          deadline,
        })
      }

      const routes = computeRoutes(currencyIn.isNative, currencyOut.isNative, data, {
        currencyIn,
        currencyOut,
      })

      if (!routes || !deadline) {
        return null
      }

      return new ClassicTrade({
        quote: data,
        deadline,
        v2Routes: routes?.flatMap((r) => (r?.routev2 ? { ...r, routev2: r.routev2 } : [])) ?? [],
        v3Routes: routes?.flatMap((r) => (r?.routev3 ? { ...r, routev3: r.routev3 } : [])) ?? [],
        v4Routes: routes?.flatMap((r) => (r?.routev4 ? { ...r, routev4: r.routev4 } : [])) ?? [],
        mixedRoutes:
          routes?.flatMap((r) => (r?.mixedRoute ? { ...r, mixedRoute: r.mixedRoute } : [])) ?? [],
        tradeType,
      })
    }
    case Routing.PRIORITY:
    case Routing.DUTCH_V3:
    case Routing.DUTCH_V2: {
      const { quote } = data
      // UniswapX backend response does not include decimals; local currencies must be passed to UniswapXTrade rather than tokens parsed from the api response.
      // We validate the token addresses match to ensure the trade is valid.
      const currencyOutAddress = getTokenAddressForApi(currencyOut)
      if (
        !areAddressesEqual(
          currencyIn.wrapped.address as Address,
          quote.orderInfo.input.token as Address,
        ) || // UniswapX quotes should use wrapped native as input, rather than the native token
        !currencyOutAddress ||
        !areAddressesEqual(
          currencyOutAddress as Address,
          quote.orderInfo.outputs[0]?.token as Address,
        )
      ) {
        return null
      }

      const isPriority = data.routing === Routing.PRIORITY
      if (isPriority) {
        return new PriorityOrderTrade({ quote: data, currencyIn, currencyOut, tradeType })
      } else if (data.routing === Routing.DUTCH_V2) {
        return new UniswapXV2Trade({ quote: data, currencyIn, currencyOut, tradeType })
      } else {
        return new UniswapXV3Trade({ quote: data, currencyIn, currencyOut, tradeType })
      }
    }
    case Routing.BRIDGE: {
      // Backend: cross-chain + routingPreference BEST_PRICE → QuoteResponse.routing BRIDGE.
      // BridgeQuote has input/output legs only (no route); BridgeTrade uses executionPrice, not routes[].
      // @see backend/src/services/quoteService.orderUtils.ts generateBridgeQuote
      return new BridgeTrade({ quote: data, currencyIn, currencyOut, tradeType })
    }
    default: {
      return null
    }
  }
}

/** Prefer form-side Currency (correct decimals) over route token metadata when addresses match. */
function resolveClassicRouteEndpointCurrency(
  routeToken: TradingApiTokenInRoute,
  formCurrency: Currency | undefined,
  tokenIsNative: boolean,
): Currency {
  if (tokenIsNative) {
    return NativeCurrency.onChain(routeToken.chainId)
  }
  if (formCurrency && routeToken.chainId === formCurrency.chainId && routeToken.address) {
    const routeAddr = routeToken.address as Address
    const formAddr = formCurrency.wrapped.address as Address
    if (areAddressesEqual(routeAddr, formAddr)) {
      return formCurrency
    }
    if (
      formCurrency.chainId === UniverseChainId.Optimism &&
      areOptimismUsdcFamilyAddresses(routeAddr, formAddr)
    ) {
      return formCurrency
    }
  }
  return parseTokenApi(routeToken)
}

/**
 * Transforms a trading API quote into an array of routes that can be used to
 * create a `Trade`.
 */
export function computeRoutes(
  tokenInIsNative: boolean,
  tokenOutIsNative: boolean,
  quoteResponse?: QuoteResponse,
  formCurrencies?: { currencyIn?: Currency; currencyOut?: Currency },
):
  | {
      routev4: V4Route<Currency, Currency> | null
      routev3: V3Route<Currency, Currency> | null
      routev2: V2Route<Currency, Currency> | null
      mixedRoute: MixedRouteSDK<Currency, Currency> | null
      inputAmount: CurrencyAmount<Currency>
      outputAmount: CurrencyAmount<Currency>
    }[]
  | undefined {
  // Only Classic quotes have route data; Uniswap X uses other paths. Use API discriminant.
  if (!quoteResponse?.quote || quoteResponse.routing !== Routing.CLASSIC) {
    return undefined
  }

  const quote = quoteResponse.quote as ClassicQuote

  if (!quote.route || quote.route?.length === 0) {
    return undefined
  }

  const tokenIn = quote.route[0]?.[0]?.tokenIn
  const tokenOut = quote.route[0]?.[quote.route[0]?.length - 1]?.tokenOut

  if (!tokenIn || !tokenOut) {
    throw new Error('Expected both tokenIn and tokenOut to be present')
  }
  if (
    !tokenIn.chainId ||
    tokenOut.chainId === undefined ||
    !tokenIn.address ||
    !tokenOut.address ||
    !tokenIn.decimals ||
    !tokenOut.decimals
  ) {
    throw new Error('Expected all token properties to be present')
  }

  const parsedCurrencyIn = resolveClassicRouteEndpointCurrency(
    tokenIn,
    formCurrencies?.currencyIn,
    tokenInIsNative,
  )

  const parsedCurrencyOut = resolveClassicRouteEndpointCurrency(
    tokenOut,
    formCurrencies?.currencyOut,
    tokenOutIsNative,
  )

  try {
    return quote.route.map((route) => {
      if (route.length === 0) {
        throw new Error('Expected route to have at least one pair or pool')
      }

      const inputAmount = getCurrencyAmount({
        value: route[0]?.amountIn,
        valueType: ValueType.Raw,
        currency: parsedCurrencyIn,
      })
      const outputAmount = getCurrencyAmount({
        value: route[route.length - 1]?.amountOut,
        valueType: ValueType.Raw,
        currency: parsedCurrencyOut,
      })

      if (!inputAmount || !outputAmount) {
        throw new Error('Expected both amountIn and amountOut to be present')
      }

      const isOnlyV2 = isV2OnlyRouteApi(route)
      const isOnlyV3 = isV3OnlyRouteApi(route)
      const isOnlyV4 = isV4OnlyRouteApi(route)

      const v4Routes = route.filter((r): r is V4PoolInRoute => r.type === 'v4-pool')

      return {
        routev4: isOnlyV4
          ? new V4Route(v4Routes.map(parseV4PoolApi), parsedCurrencyIn, parsedCurrencyOut)
          : null,
        routev3: isOnlyV3
          ? new V3Route(
              route.map((p) => parseV3PoolApi(p as TradingApiV3PoolInRoute)),
              parsedCurrencyIn,
              parsedCurrencyOut,
            )
          : null,
        routev2: isOnlyV2
          ? new V2Route(
              route.map((p) => parseV2PairApi(p as TradingApiV2PoolInRoute)),
              parsedCurrencyIn,
              parsedCurrencyOut,
            )
          : null,
        mixedRoute:
          !isOnlyV3 && !isOnlyV2 && !isOnlyV4
            ? new MixedRouteSDK(
                route.map(parseMixedRouteApi) as ConstructorParameters<typeof MixedRouteSDK>[0],
                parsedCurrencyIn,
                parsedCurrencyOut,
              )
            : null,
        inputAmount,
        outputAmount,
      }
    })
  } catch (e) {
    getLogger().error(e, {
      tags: { file: 'tradingApi.ts', function: 'computeRoutes' },
      extra: {
        input: parsedCurrencyIn.isToken ? parsedCurrencyIn.wrapped.address : 'native',
        output: parsedCurrencyOut.isToken ? parsedCurrencyOut.wrapped.address : 'native',
        inputChainId: parsedCurrencyIn.chainId,
        outputChainId: parsedCurrencyOut.chainId,
        // Debug: surface the exact quote.route shape that triggered invariant(INPUT)
        // so we can pinpoint which token/pool field violates SDK assumptions.
        firstRoute: quote.route?.[0],
        firstHop: quote.route?.[0]?.[0],
        lastHop: quote.route?.[0]?.[quote.route?.[0]?.length - 1],
      },
    })
    return undefined
  }
}

function parseTokenApi(token: TradingApiTokenInRoute): Token {
  const { address, chainId, decimals, symbol, buyFeeBps, sellFeeBps } = token
  if (
    !chainId ||
    !address ||
    decimals == null ||
    (typeof decimals === 'string' && decimals.trim() === '') ||
    !symbol
  ) {
    throw new Error('Expected token to have chainId, address, decimals, and symbol')
  }

  if (address === NATIVE_ADDRESS_FOR_TRADING_API) {
    throw new Error('Cannot parse native currency as an erc20 Token')
  }

  const bypassChecksum = chainId === UniverseChainId.Solana

  return new Token(
    chainId,
    address,
    parseTokenInRouteDecimals(decimals),
    symbol,
    /**name=*/ undefined,
    bypassChecksum,
    buyFeeBps ? BigNumber.from(buyFeeBps) : undefined,
    sellFeeBps ? BigNumber.from(sellFeeBps) : undefined,
  )
}

function parseV4PoolApi({
  fee,
  sqrtRatioX96,
  liquidity,
  tickCurrent,
  tickSpacing,
  hooks,
  tokenIn,
  tokenOut,
}: TradingApiV4PoolInRoute): V4Pool {
  if (!tokenIn.address || !tokenOut.address || !tokenIn.chainId || !tokenOut.chainId) {
    throw new Error('Expected V4 route to have defined addresses and chainIds')
  }

  const inputIsNative = tokenIn.address === NATIVE_ADDRESS_FOR_TRADING_API
  const outputIsNative = tokenOut.address === NATIVE_ADDRESS_FOR_TRADING_API

  // Unlike lower protocol versions, v4 routes can involve unwrapped native tokens.
  const currencyIn = inputIsNative
    ? NativeCurrency.onChain(tokenIn.chainId)
    : parseTokenApi(tokenIn)
  const currencyOut = outputIsNative
    ? NativeCurrency.onChain(tokenOut.chainId)
    : parseTokenApi(tokenOut)

  return new V4Pool(
    currencyIn,
    currencyOut,
    Number(fee),
    Number(tickSpacing),
    hooks,
    sqrtRatioX96,
    liquidity,
    Number(tickCurrent),
  )
}

function parseV3PoolApi({
  fee,
  sqrtRatioX96,
  liquidity,
  tickCurrent,
  tokenIn,
  tokenOut,
}: TradingApiV3PoolInRoute): V3Pool {
  if (!tokenIn || !tokenOut || !fee || !sqrtRatioX96 || !liquidity || !tickCurrent) {
    throw new Error('Expected pool values to be present')
  }

  // Convert sqrtRatioX96 to JSBI for validation
  const sqrtRatioX96JSBI = JSBI.BigInt(
    typeof sqrtRatioX96 === 'string' ? sqrtRatioX96 : String(sqrtRatioX96),
  )

  // Calculate the correct tick from sqrtRatioX96 to ensure they match
  // This prevents PRICE_BOUNDS errors when sqrtRatioX96 and tickCurrent don't align
  const calculatedTick = TickMath.getTickAtSqrtRatio(sqrtRatioX96JSBI)

  // Use the calculated tick instead of the provided one to ensure consistency
  const validatedTick = calculatedTick

  return new V3Pool(
    parseTokenApi(tokenIn),
    parseTokenApi(tokenOut),
    parseInt(fee, 10) as FeeAmount,
    sqrtRatioX96,
    liquidity,
    validatedTick,
  )
}

function parseV2PairApi({ reserve0, reserve1 }: TradingApiV2PoolInRoute): Pair {
  if (!reserve0?.token || !reserve1?.token || !reserve0.quotient || !reserve1.quotient) {
    throw new Error('Expected pool values to be present')
  }
  return new Pair(
    CurrencyAmount.fromRawAmount(parseTokenApi(reserve0.token), reserve0.quotient),
    CurrencyAmount.fromRawAmount(parseTokenApi(reserve1.token), reserve1.quotient),
  )
}

type ClassicPoolInRoute =
  | TradingApiV2PoolInRoute
  | TradingApiV3PoolInRoute
  | TradingApiV4PoolInRoute
function parseMixedRouteApi(pool: ClassicPoolInRoute): Pair | V3Pool | V4Pool {
  if (isV2Pool(pool)) {
    return parseV2PairApi(pool)
  } else if (isV3Pool(pool)) {
    return parseV3PoolApi(pool)
  } else if (isV4Pool(pool)) {
    return parseV4PoolApi(pool)
  }
  throw new Error('Invalid pool type')
}

function isV2Pool(pool: ClassicPoolInRoute): pool is TradingApiV2PoolInRoute {
  return pool.type === 'v2-pool'
}

function isV3Pool(pool: ClassicPoolInRoute): pool is TradingApiV3PoolInRoute {
  return pool.type === 'v3-pool'
}

function isV4Pool(pool: ClassicPoolInRoute): pool is TradingApiV4PoolInRoute {
  return pool.type === 'v4-pool'
}

function isV2OnlyRouteApi(route: ClassicPoolInRoute[]): boolean {
  return route.every(isV2Pool)
}

function isV3OnlyRouteApi(route: ClassicPoolInRoute[]): boolean {
  return route.every(isV3Pool)
}

function isV4OnlyRouteApi(route: ClassicPoolInRoute[]): boolean {
  return route.every(isV4Pool)
}

export function getTokenAddressFromChainForTradingApi(
  address: Address,
  chainId: UniverseChainId,
): string {
  // For native currencies, we need to map to 0x0000000000000000000000000000000000000000
  if (address === getChainInfo(chainId).nativeCurrency.address) {
    return NATIVE_ADDRESS_FOR_TRADING_API
  }
  return address
}

export function getTokenAddressForApi(currency: Maybe<Currency>): string | undefined {
  if (!currency) {
    return undefined
  }
  return currency.isNative ? NATIVE_ADDRESS_FOR_TRADING_API : currency.address
}

const SUPPORTED_TRADING_API_CHAIN_IDS: number[] = Object.values(TradingApiChainId).filter(
  (value): value is number => typeof value === 'number',
)

// Parse any chain id to check if its supported by the API ChainId type
function isTradingApiSupportedChainId(chainId?: number): chainId is TradingApiChainId {
  if (!chainId) {
    return false
  }
  return Object.values(SUPPORTED_TRADING_API_CHAIN_IDS).includes(chainId)
}

export function toTradingApiSupportedChainId(
  chainId: Maybe<number>,
): TradingApiChainId | undefined {
  if (!chainId || !isTradingApiSupportedChainId(chainId)) {
    return undefined
  }
  return chainId
}

/**
 * Type guard for Classic quote when only the quote object is available (no QuoteResponse).
 * Prefer getClassicQuoteFromResponse when you have QuoteResponse; it uses the API discriminant Routing.CLASSIC.
 */
export function isClassicQuote(quote?: Quote): quote is ClassicQuote {
  if (!quote) {
    return false
  }
  return 'route' in quote
}

/** Uses API discriminant Routing.CLASSIC to return Classic quote from response; Uniswap X uses other routing values. */
export function getClassicQuoteFromResponse(response?: QuoteResponse): ClassicQuote | undefined {
  return response?.routing === Routing.CLASSIC ? (response.quote as ClassicQuote) : undefined
}

export function getBridgeQuoteFromResponse(quote?: QuoteResponse): BridgeQuote | undefined {
  return quote?.routing === Routing.BRIDGE ? quote.quote : undefined
}

/**
 * True when both addresses are the same Optimism USDC “family” (native USDC vs legacy USDC.e).
 * Address set from {@link USDC_OPTIMISM} / {@link USDC_OPTIMISM_LEGACY}; backend mirrors via
 * `utilities/src/tradingApi/constants.ts` (`INTERFACE_CANONICAL_TOKENS.optimism`).
 */
export function areOptimismUsdcFamilyAddresses(a: Address, b: Address): boolean {
  const al = String(a).toLowerCase()
  const bl = String(b).toLowerCase()
  if (al === bl) {
    return true
  }
  const family = new Set([
    USDC_OPTIMISM.address.toLowerCase(),
    USDC_OPTIMISM_LEGACY.address.toLowerCase(),
  ])
  return family.has(al) && family.has(bl)
}

function tradeValidationSidesMatch(formCurrency: Currency, tradeLegCurrency: Currency): boolean {
  const a = formCurrency.wrapped.address as Address
  const b = tradeLegCurrency.wrapped.address as Address
  if (areAddressesEqual(a, b)) {
    return true
  }
  if (formCurrency.chainId !== tradeLegCurrency.chainId) {
    return false
  }
  if (areCurrencyIdsEqual(currencyId(formCurrency), currencyId(tradeLegCurrency))) {
    return true
  }
  if (formCurrency.chainId === UniverseChainId.Optimism) {
    return areOptimismUsdcFamilyAddresses(a, b)
  }
  return false
}

function exactAmountMatchesTradeLeg(
  exactAmount: CurrencyAmount<Currency>,
  trade: Trade<Currency, Currency, TradeType>,
  exactCurrencyField: CurrencyField,
): boolean {
  const leg = exactCurrencyField === CurrencyField.INPUT ? trade.inputAmount : trade.outputAmount
  if (exactAmount.equalTo(leg)) {
    return true
  }
  if (exactAmount.quotient !== leg.quotient) {
    return false
  }
  return tradeValidationSidesMatch(exactAmount.currency, leg.currency)
}

/**
 * The trade object should always have the same currencies and amounts as the form values
 * from state - to avoid bad swap submissions we should invalidate the trade object if there are mismatches.
 */
export function validateTrade({
  trade,
  currencyIn,
  currencyOut,
  exactAmount,
  exactCurrencyField,
  /** When false, mismatch is still discarded (returns null) but no warn is emitted — use while fetching/debouncing to avoid noisy transient logs. */
  logMismatch = true,
  /**
   * USD spot / Buy 参考价：`useTrade` 轮询时 React Query 的 `data` 与 `amountSpecified` 可能差几个 wei；
   * 仍应校验 token 方向一致，避免因地址错配提交错误交易。
   */
  skipExactAmountMatch = false,
}: {
  trade: Trade | null
  currencyIn: Maybe<Currency>
  currencyOut: Maybe<Currency>
  exactAmount: Maybe<CurrencyAmount<Currency>>
  exactCurrencyField: CurrencyField
  logMismatch?: boolean
  skipExactAmountMatch?: boolean
}): Trade<Currency, Currency, TradeType> | null {
  // skip if no valid trade object
  if (!trade || !currencyIn || !currencyOut || !exactAmount) {
    return null
  }

  const inputsMatch = tradeValidationSidesMatch(currencyIn, trade.inputAmount.currency)
  const outputsMatch = tradeValidationSidesMatch(currencyOut, trade.outputAmount.currency)

  const tokenAddressesMatch = inputsMatch && outputsMatch
  const exactAmountMatches =
    skipExactAmountMatch || exactAmountMatchesTradeLeg(exactAmount, trade, exactCurrencyField)

  if (!tokenAddressesMatch || !exactAmountMatches) {
    // 常见原因：React Query 仍持有上一轮 quote 的 `data`，而表单 `currencyIn`/`currencyOut`/`amount` 已变；
    // 或 USD 参考价轮询与 Classic 路由解析的瞬时不一致。此处已安全丢弃该 trade（返回 null），
    // 用 warn 避免误报为可提交的错误（此前 getLogger().error 会在 Buy/USDC 价等路径刷屏）。
    if (logMismatch) {
      getLogger().warn(
        'tradingApi/utils',
        'validateTrade',
        !tokenAddressesMatch
          ? 'Mismatched address in swap trade (discarded)'
          : 'Mismatched exact amount in swap trade (discarded)',
        {
          formState: {
            currencyIdIn: currencyId(currencyIn),
            currencyIdOut: currencyId(currencyOut),
            exactAmount: exactAmount.toExact(),
            exactCurrencyField,
          },
          tradeInput: trade.inputAmount.currency
            ? currencyId(trade.inputAmount.currency)
            : undefined,
          tradeOutput: trade.outputAmount.currency
            ? currencyId(trade.outputAmount.currency)
            : undefined,
        },
      )
    }

    return null
  }

  return trade
}

type UseQuoteRoutingParamsArgs = {
  selectedProtocols: FrontendSupportedProtocol[] | undefined
  tokenInChainId: UniverseChainId | undefined
  tokenOutChainId: UniverseChainId | undefined
  isUSDQuote?: boolean
  isV4HookPoolsEnabled?: boolean
}

export function useQuoteRoutingParams({
  selectedProtocols,
  tokenInChainId,
  tokenOutChainId,
  isUSDQuote,
  isV4HookPoolsEnabled = true,
}: UseQuoteRoutingParamsArgs): Pick<
  QuoteRequest,
  'routingPreference' | 'protocols' | 'hooksOptions'
> {
  // User-selected protocols (V2, V3, V4, UniswapX) from TradeRoutingPreferenceScreen, filtered by chain
  // via useProtocolsForChain; these are sent as request params to Trading API to request those quote types.
  const protocols = useProtocolsForChain(
    selectedProtocols ?? DEFAULT_PROTOCOL_OPTIONS,
    tokenInChainId,
  )
  const v4HooksToggleFFEnabled = useFeatureFlag(FeatureFlags.SwapSettingsV4HooksToggle)

  return useMemo(() => {
    // for USD quotes, we avoid routing through UniswapX
    // hooksOptions should not be sent for USD quotes
    if (isUSDQuote) {
      return {
        protocols: [ProtocolItems.V2, ProtocolItems.V3, ProtocolItems.V4],
      }
    }

    // for bridging, we want to only return BEST_PRICE
    if (tokenInChainId !== tokenOutChainId) {
      return { routingPreference: RoutingPreference.BEST_PRICE }
    }

    if (!v4HooksToggleFFEnabled) {
      return { protocols, routingPreference: RoutingPreference.BEST_PRICE }
    } else {
      let finalProtocols = [...protocols]
      let hooksOptions: HooksOptions

      if (isV4HookPoolsEnabled) {
        if (!protocols.includes(ProtocolItems.V4)) {
          finalProtocols = [...protocols, ProtocolItems.V4] // we need to re-add v4 to protocols if v4 hooks is toggled on
          hooksOptions = HooksOptions.V4_HOOKS_ONLY
        } else {
          hooksOptions = HooksOptions.V4_HOOKS_INCLUSIVE
        }
      } else {
        hooksOptions = HooksOptions.V4_NO_HOOKS
      }

      return {
        protocols: finalProtocols,
        hooksOptions,
        routingPreference: RoutingPreference.BEST_PRICE,
      }
    }
  }, [
    isUSDQuote,
    tokenInChainId,
    tokenOutChainId,
    protocols,
    isV4HookPoolsEnabled,
    v4HooksToggleFFEnabled,
  ])
}

type UseQuoteSlippageParamsArgs = {
  customSlippageTolerance: number | undefined
  tokenInChainId: UniverseChainId | undefined
  tokenOutChainId: UniverseChainId | undefined
  isUSDQuote?: boolean
}

// Used if dynamic config value fails to resolve
const DEFAULT_L2_SLIPPAGE_TOLERANCE_VALUE = 2.5

export function useQuoteSlippageParams({
  customSlippageTolerance,
  tokenInChainId,
  tokenOutChainId,
  isUSDQuote,
}: UseQuoteSlippageParamsArgs):
  | Pick<QuoteRequest, 'autoSlippage' | 'slippageTolerance'>
  | undefined {
  const minAutoSlippageToleranceL2 = useDynamicConfigValue(
    DynamicConfigs.Swap,
    SwapConfigKey.MinAutoSlippageToleranceL2,
    DEFAULT_L2_SLIPPAGE_TOLERANCE_VALUE,
  )

  return useMemo(() => {
    if (customSlippageTolerance) {
      return { slippageTolerance: customSlippageTolerance }
    }

    // For bridging or USD quotes, we do not apply any slippage settings
    if (tokenInChainId !== tokenOutChainId || isUSDQuote) {
      return undefined
    }

    // L2 chains should use the minimum slippage tolerance defined in the dynamic config
    if (isL2ChainId(tokenInChainId)) {
      return { slippageTolerance: minAutoSlippageToleranceL2 }
    }

    // Otherwise, use an auto slippage tolerance calculated on the backend
    return { autoSlippage: AutoSlippage.DEFAULT }
  }, [
    customSlippageTolerance,
    isUSDQuote,
    minAutoSlippageToleranceL2,
    tokenInChainId,
    tokenOutChainId,
  ])
}

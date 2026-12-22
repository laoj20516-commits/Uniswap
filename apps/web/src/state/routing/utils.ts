import { BigNumber } from '@ethersproject/bignumber'
import { formatUnits } from '@ethersproject/units'
import { MixedRouteSDK } from '@uniswap/router-sdk'
import { Currency, CurrencyAmount, Percent, Token } from '@uniswap/sdk-core'
import {
  DutchOrderInfo,
  DutchOrderInfoJSON,
  DutchOutputJSON,
  PriorityOutputJSON,
  UnsignedPriorityOrderInfo,
  UnsignedPriorityOrderInfoJSON,
  UnsignedV2DutchOrderInfo,
  UnsignedV2DutchOrderInfoJSON,
  UnsignedV3DutchOrderInfo,
  UnsignedV3DutchOrderInfoJSON,
  V3DutchOutputJSON,
} from '@uniswap/uniswapx-sdk'
import { Pair, Route as V2Route } from '@laotl5342/v2-sdk'
import { FeeAmount, Pool, Route as V3Route } from '@uniswap/v3-sdk'
import { Pool as V4Pool, Route as V4Route } from '@uniswap/v4-sdk'
import { getApproveInfo, getWrapInfo } from 'state/routing/gas'
import {
  ClassicQuoteData,
  ClassicTrade,
  DutchOrderTrade,
  GetQuickQuoteArgs,
  GetQuoteArgs,
  InterfaceTrade,
  LimitOrderMarketPriceFields,
  LimitOrderTrade,
  OffchainOrderType,
  PoolType,
  PreviewTrade,
  PriorityOrderTrade,
  QuickRouteResponse,
  QuoteMethod,
  QuoteState,
  RouterPreference,
  SubmittableTrade,
  SwapFeeInfo,
  SwapRouterNativeAssets,
  TokenInRoute,
  TradeFillType,
  TradeResult,
  URADutchOrderQuoteData,
  URADutchOrderV2QuoteData,
  URADutchOrderV3QuoteData,
  URAPriorityOrderQuoteData,
  URAQuoteResponse,
  URAQuoteType,
  UraLimitOrderQuoteData,
  V2DutchOrderTrade,
  V2PoolInRoute,
  V3DutchOrderTrade,
  V3PoolInRoute,
  V4PoolInRoute,
  isClassicQuoteResponse,
  isLimitOrderQuoteResponse,
} from 'state/routing/types'
import { BIPS_BASE } from 'uniswap/src/constants/misc'
import { isAvalanche, isBsc, isPolygon, nativeOnChain } from 'uniswap/src/constants/tokens'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { NATIVE_ADDRESS_FOR_TRADING_API } from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import { getLogger } from 'utilities/src/logger/logger'
import { toSlippagePercent } from 'utils/slippage'

interface RouteResult {
  routev4: V4Route<Currency, Currency> | null
  routev3: V3Route<Currency, Currency> | null
  routev2: V2Route<Currency, Currency> | null
  mixedRoute: MixedRouteSDK<Currency, Currency> | null
  inputAmount: CurrencyAmount<Currency>
  outputAmount: CurrencyAmount<Currency>
}

/**
 * Transforms a Routing API quote into an array of routes that can be used to
 * create a `Trade`.
 */
export function computeRoutes(
  args: GetQuoteArgs,
  routes: ClassicQuoteData['route'],
): RouteResult[] | undefined {
  if (routes.length === 0) {
    return []
  }
  const [currencyIn, currencyOut] = getTradeCurrencies(args, false, routes)

  try {
    return routes.map((route) => {
      if (route.length === 0) {
        throw new Error('Expected route to have at least one pair or pool')
      }
      const rawAmountIn = route[0].amountIn
      const rawAmountOut = route[route.length - 1].amountOut

      if (!rawAmountIn || !rawAmountOut) {
        throw new Error('Expected both amountIn and amountOut to be present')
      }

      const isOnlyV2 = isVersionedRoute<V2PoolInRoute>(PoolType.V2Pool, route)
      const isOnlyV3 = isVersionedRoute<V3PoolInRoute>(PoolType.V3Pool, route)
      const isOnlyV4 = isVersionedRoute<V4PoolInRoute>(PoolType.V4Pool, route)

      return {
        routev4: isOnlyV4 ? new V4Route(route.map(parseV4Pool), currencyIn, currencyOut) : null,
        routev3: isOnlyV3 ? new V3Route(route.map(parsePool), currencyIn, currencyOut) : null,
        routev2: isOnlyV2 ? new V2Route(route.map(parsePair), currencyIn, currencyOut) : null,
        mixedRoute:
          !isOnlyV3 && !isOnlyV2 && !isOnlyV4
            ? new MixedRouteSDK(route.map(parseMixedRoutePool), currencyIn, currencyOut)
            : null,
        inputAmount: CurrencyAmount.fromRawAmount(currencyIn, rawAmountIn),
        outputAmount: CurrencyAmount.fromRawAmount(currencyOut, rawAmountOut),
      }
    })
  } catch (e) {
    getLogger().warn('routing/utils', 'computeRoutes', 'Failed to compute routes', { error: e })
    return undefined
  }
}

function parseMixedRoutePool(pool: V4PoolInRoute | V3PoolInRoute | V2PoolInRoute): Pool | Pair | V4Pool {
  if (pool.type === PoolType.V2Pool) {
    return parsePair(pool)
  }
  if (pool.type === PoolType.V3Pool) {
    return parsePool(pool)
  }
  if (pool.type === PoolType.V4Pool) {
    return parseV4Pool(pool)
  }
  const _exhaustive: never = pool
  throw new Error(`Unsupported pool type: ${String((_exhaustive as { type?: string }).type)}`)
}

function isVersionedRoute<T extends V2PoolInRoute | V3PoolInRoute | V4PoolInRoute>(
  type: T['type'],
  route: (V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[],
): route is T[] {
  return route.every((pool) => pool.type === type)
}

function toDutchOrderInfo(orderInfoJSON: DutchOrderInfoJSON): DutchOrderInfo {
  const { nonce, input, outputs, exclusivityOverrideBps } = orderInfoJSON
  return {
    ...orderInfoJSON,
    nonce: BigNumber.from(nonce),
    exclusivityOverrideBps: BigNumber.from(exclusivityOverrideBps),
    input: {
      ...input,
      startAmount: BigNumber.from(input.startAmount),
      endAmount: BigNumber.from(input.endAmount),
    },
    outputs: outputs.map((output) => ({
      ...output,
      startAmount: BigNumber.from(output.startAmount),
      endAmount: BigNumber.from(output.endAmount),
    })),
  }
}

function toUnsignedV2DutchOrderInfo(
  orderInfoJSON: UnsignedV2DutchOrderInfoJSON,
): UnsignedV2DutchOrderInfo {
  const { nonce, input, outputs } = orderInfoJSON
  return {
    ...orderInfoJSON,
    nonce: BigNumber.from(nonce),
    input: {
      ...input,
      startAmount: BigNumber.from(input.startAmount),
      endAmount: BigNumber.from(input.endAmount),
    },
    outputs: outputs.map((output: DutchOutputJSON) => ({
      ...output,
      startAmount: BigNumber.from(output.startAmount),
      endAmount: BigNumber.from(output.endAmount),
    })),
  }
}

function toUnsignedV3DutchOrderInfo(
  orderInfoJSON: UnsignedV3DutchOrderInfoJSON,
): UnsignedV3DutchOrderInfo {
  const { nonce, input, outputs, startingBaseFee } = orderInfoJSON
  return {
    ...orderInfoJSON,
    nonce: BigNumber.from(nonce),
    startingBaseFee: BigNumber.from(startingBaseFee),
    input: {
      ...input,
      startAmount: BigNumber.from(input.startAmount),
      maxAmount: BigNumber.from(input.maxAmount),
      adjustmentPerGweiBaseFee: BigNumber.from(input.adjustmentPerGweiBaseFee),
      curve: {
        relativeBlocks: input.curve.relativeBlocks,
        relativeAmounts: input.curve.relativeAmounts.map((amount) =>
          BigNumber.from(amount).toBigInt(),
        ),
      },
    },
    outputs: outputs.map((output: V3DutchOutputJSON) => ({
      ...output,
      startAmount: BigNumber.from(output.startAmount),
      minAmount: BigNumber.from(output.minAmount),
      adjustmentPerGweiBaseFee: BigNumber.from(output.adjustmentPerGweiBaseFee),
      curve: {
        relativeBlocks: output.curve.relativeBlocks,
        relativeAmounts: output.curve.relativeAmounts.map((amount) =>
          BigNumber.from(amount).toBigInt(),
        ),
      },
    })),
  }
}

function toUnsignedPriorityOrderInfo(
  orderInfoJSON: UnsignedPriorityOrderInfoJSON,
): UnsignedPriorityOrderInfo {
  const { nonce, auctionStartBlock, baselinePriorityFeeWei, input, outputs } = orderInfoJSON

  return {
    ...orderInfoJSON,
    nonce: BigNumber.from(nonce),
    auctionStartBlock: BigNumber.from(auctionStartBlock),
    baselinePriorityFeeWei: BigNumber.from(baselinePriorityFeeWei),

    input: {
      ...input,
      amount: BigNumber.from(input.amount),
      mpsPerPriorityFeeWei: BigNumber.from(input.mpsPerPriorityFeeWei),
    },
    outputs: outputs.map((output: PriorityOutputJSON) => ({
      ...output,
      amount: BigNumber.from(output.amount),
      mpsPerPriorityFeeWei: BigNumber.from(output.mpsPerPriorityFeeWei),
    })),
  }
}

function isTradingApiNativeSentinelAddress(address: string): boolean {
  const a = address.toLowerCase()
  return (
    a === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase() ||
    a === DEFAULT_NATIVE_ADDRESS.toLowerCase()
  )
}

/**
 * Classic quotes encode routes with wrapped native (e.g. WETH) in pool `tokenIn` / `tokenOut`, while
 * `GetQuoteArgs` uses the sentinel native address. `V3Route` / `V2Route` require `currencyIn` to match
 * the first hop's token — Native ETH !== WETH as `Currency`, which throws `Invariant failed: INPUT`
 * in @uniswap/v3-sdk. Align to wrapped when the serialized route endpoints are wrapped native.
 *
 * Backend `buildV3PoolInRoute` may also echo Trading API native sentinels (0x0000… / 0xeeee…) instead
 * of wrapped addresses; {@link resolveTokenAddressForClassicPool} normalizes those for `parseToken`.
 */
function resolveTokenAddressForClassicPool(address: string, chainId: number): string {
  if (isTradingApiNativeSentinelAddress(address)) {
    return nativeOnChain(chainId).wrapped.address
  }
  return address
}

function alignNativeEndpointsWithClassicRoute(
  currencyIn: Currency,
  currencyOut: Currency,
  tokenInIsNative: boolean,
  tokenOutIsNative: boolean,
  tokenInChainId: GetQuoteArgs['tokenInChainId'],
  tokenOutChainId: GetQuoteArgs['tokenOutChainId'],
  routes: ClassicQuoteData['route'],
): [Currency, Currency] {
  const firstRoute = routes[0]
  if (!firstRoute?.length) {
    return [currencyIn, currencyOut]
  }
  const firstHop = firstRoute[0]
  const lastHop = firstRoute[firstRoute.length - 1]

  let inCur = currencyIn
  let outCur = currencyOut

  if (tokenInIsNative && firstHop.tokenIn?.address) {
    const wrapped = nativeOnChain(tokenInChainId).wrapped
    const hopAddr = firstHop.tokenIn.address
    if (
      wrapped.address.toLowerCase() === hopAddr.toLowerCase() ||
      isTradingApiNativeSentinelAddress(hopAddr)
    ) {
      inCur = wrapped
    }
  }
  if (tokenOutIsNative && lastHop.tokenOut?.address) {
    const wrapped = nativeOnChain(tokenOutChainId).wrapped
    const hopAddr = lastHop.tokenOut.address
    if (
      wrapped.address.toLowerCase() === hopAddr.toLowerCase() ||
      isTradingApiNativeSentinelAddress(hopAddr)
    ) {
      outCur = wrapped
    }
  }

  return [inCur, outCur]
}

// Prepares the currencies used for the actual Swap (either UniswapX or Universal Router)
// May not match `currencyIn` that the user selected because for ETH inputs in UniswapX, the actual
// swap will use WETH.
function getTradeCurrencies(
  args: GetQuoteArgs | GetQuickQuoteArgs,
  isUniswapXTrade: boolean,
  routes?: ClassicQuoteData['route'],
): [Currency, Currency] {
  const {
    tokenInAddress,
    tokenInChainId,
    tokenInDecimals,
    tokenInSymbol,
    tokenOutAddress,
    tokenOutChainId,
    tokenOutDecimals,
    tokenOutSymbol,
  } = args

  const tokenInIsNative = Object.values(SwapRouterNativeAssets).includes(
    tokenInAddress as SwapRouterNativeAssets,
  )
  const tokenOutIsNative = Object.values(SwapRouterNativeAssets).includes(
    tokenOutAddress as SwapRouterNativeAssets,
  )

  const serializedTokenIn = routes?.[0]?.[0]?.tokenIn
  const serializedTokenOut = routes?.[0]?.[routes[0]?.length - 1]?.tokenOut

  const currencyIn = tokenInIsNative
    ? nativeOnChain(tokenInChainId)
    : parseToken({
        address: tokenInAddress,
        chainId: tokenInChainId,
        decimals: tokenInDecimals,
        symbol: tokenInSymbol ?? serializedTokenIn?.symbol ?? '',
        buyFeeBps: serializedTokenIn?.buyFeeBps,
        sellFeeBps: serializedTokenIn?.sellFeeBps,
      })
  const currencyOut = tokenOutIsNative
    ? nativeOnChain(tokenOutChainId)
    : parseToken({
        address: tokenOutAddress,
        chainId: tokenOutChainId,
        decimals: tokenOutDecimals,
        symbol: tokenOutSymbol ?? serializedTokenOut?.symbol ?? '',
        buyFeeBps: serializedTokenOut?.buyFeeBps,
        sellFeeBps: serializedTokenOut?.sellFeeBps,
      })

  if (!isUniswapXTrade) {
    if (routes?.length) {
      return alignNativeEndpointsWithClassicRoute(
        currencyIn,
        currencyOut,
        tokenInIsNative,
        tokenOutIsNative,
        tokenInChainId,
        tokenOutChainId,
        routes,
      )
    }
    return [currencyIn, currencyOut]
  }

  return [currencyIn.isNative ? currencyIn.wrapped : currencyIn, currencyOut]
}

/**
 * Maps URA / Classic quote “portion” fields to {@link SwapFeeInfo}. Kept in sync with backend
 * quote payloads (`portionBips`, `portionAmount`, `portionRecipient` — see
 * `backend/src/services/quoteService.types.ts` and Trading API `POST /v1/quote`).
 */
function getSwapFee(
  data:
    | ClassicQuoteData
    | URADutchOrderQuoteData
    | URADutchOrderV2QuoteData
    | URADutchOrderV3QuoteData
    | URAPriorityOrderQuoteData,
): SwapFeeInfo | undefined {
  const { portionAmount, portionBips, portionRecipient } = data

  if (!portionAmount || !portionBips || !portionRecipient) {
    return undefined
  }

  return {
    recipient: portionRecipient,
    percent: new Percent(portionBips, BIPS_BASE),
    amount: portionAmount,
  }
}

function getClassicTradeDetails(
  args: GetQuoteArgs,
  data: URAQuoteResponse,
): {
  gasUseEstimate?: number
  gasUseEstimateUSD?: number
  blockNumber?: string
  routes?: RouteResult[]
  swapFee?: SwapFeeInfo
} {
  const classicQuote =
    data.routing === URAQuoteType.CLASSIC
      ? data.quote
      : data.allQuotes.find(isClassicQuoteResponse)?.quote

  if (!classicQuote) {
    return {}
  }

  // 计算路由，如果失败则返回 undefined
  const routes = computeRoutes(args, classicQuote.route)

  return {
    gasUseEstimate: classicQuote.gasUseEstimate
      ? parseFloat(classicQuote.gasUseEstimate)
      : undefined,
    gasUseEstimateUSD: classicQuote.gasUseEstimateUSD
      ? parseFloat(classicQuote.gasUseEstimateUSD)
      : undefined,
    blockNumber: classicQuote.blockNumber,
    routes, // routes 可能是 undefined（如果 computeRoutes 失败）
    swapFee: getSwapFee(classicQuote),
  }
}

/** 与 backend `quoteService.calculations.computeMidPriceFormatted` 同式（每 1 单位 input 的 output 人类比 toFixed(6)）。 */
function computeMidPriceFormattedLikeBackend(
  amountRaw: string,
  quoteRaw: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
): string | undefined {
  try {
    const amountBN = BigNumber.from(amountRaw)
    const quoteBN = BigNumber.from(quoteRaw)
    if (!amountBN.gt(0)) {
      return undefined
    }
    const amountHuman = formatUnits(amountBN, tokenInDecimals)
    const quoteHuman = formatUnits(quoteBN, tokenOutDecimals)
    const amountNum = parseFloat(amountHuman)
    const quoteNum = parseFloat(quoteHuman)
    if (!Number.isFinite(amountNum) || !Number.isFinite(quoteNum) || amountNum <= 0) {
      return undefined
    }
    const ratio = quoteNum / amountNum
    if (!Number.isFinite(ratio)) {
      return undefined
    }
    return ratio.toFixed(6)
  } catch {
    return undefined
  }
}

/** 上式的倒数（每 1 单位 output 的 input 人类比 toFixed(6)），供限价反转展示。 */
function computeMidPriceFormattedInvertedLikeBackend(
  amountRaw: string,
  quoteRaw: string,
  tokenInDecimals: number,
  tokenOutDecimals: number,
): string | undefined {
  try {
    const amountBN = BigNumber.from(amountRaw)
    const quoteBN = BigNumber.from(quoteRaw)
    if (!quoteBN.gt(0)) {
      return undefined
    }
    const amountHuman = formatUnits(amountBN, tokenInDecimals)
    const quoteHuman = formatUnits(quoteBN, tokenOutDecimals)
    const amountNum = parseFloat(amountHuman)
    const quoteNum = parseFloat(quoteHuman)
    if (!Number.isFinite(amountNum) || !Number.isFinite(quoteNum) || quoteNum <= 0) {
      return undefined
    }
    const ratio = amountNum / quoteNum
    if (!Number.isFinite(ratio)) {
      return undefined
    }
    return ratio.toFixed(6)
  } catch {
    return undefined
  }
}

function getNestedClassicQuoteForLimit(data: URAQuoteResponse): ClassicQuoteData | undefined {
  const entries = data.allQuotes
  if (!Array.isArray(entries)) {
    return undefined
  }
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      !('routing' in entry) ||
      (entry as { routing?: string }).routing !== URAQuoteType.CLASSIC ||
      !('quote' in entry)
    ) {
      continue
    }
    const nested = (entry as { quote: ClassicQuoteData }).quote
    if (
      nested &&
      typeof nested.amount === 'string' &&
      nested.amount !== '' &&
      typeof nested.quote === 'string' &&
      nested.quote !== ''
    ) {
      return nested
    }
  }
  return undefined
}

/**
 * 嵌套 CLASSIC 与顶层 LIMIT 同源时，用其 `amount`/`quote` 恢复与现货完全一致的 raw 比例（网关可能丢弃顶层 `classicReferenceAmounts`）。
 */
function classicReferenceFromNestedLimitAnchor(data: URAQuoteResponse): { inputRaw: string; outputRaw: string } | undefined {
  const nested = getNestedClassicQuoteForLimit(data)
  if (!nested) {
    return undefined
  }
  const tt = (data.quote as UraLimitOrderQuoteData).tradeType
  if (tt === 'EXACT_OUTPUT') {
    return { inputRaw: nested.quote, outputRaw: nested.amount }
  }
  return { inputRaw: nested.amount, outputRaw: nested.quote }
}

function pickLimitOrderMarketPriceFields(data: URAQuoteResponse): LimitOrderMarketPriceFields | undefined {
  if (!isLimitOrderQuoteResponse(data)) {
    return undefined
  }
  const q = data.quote as UraLimitOrderQuoteData
  const lp = q.limitPrice
  if (typeof lp !== 'string' || lp === '' || lp === '0') {
    return undefined
  }
  const dIn = q.input?.decimals
  const dOut = q.output?.decimals
  if (dIn === undefined || dIn === null || dOut === undefined || dOut === null) {
    return undefined
  }
  const inputDecimals = typeof dIn === 'number' ? dIn : parseInt(String(dIn), 10)
  const outputDecimals = typeof dOut === 'number' ? dOut : parseInt(String(dOut), 10)
  if (!Number.isFinite(inputDecimals) || !Number.isFinite(outputDecimals)) {
    return undefined
  }
  const cra = q.classicReferenceAmounts as { inputRaw?: string; outputRaw?: string } | undefined
  let inputRaw = cra?.inputRaw
  let outputRaw = cra?.outputRaw
  if (
    typeof inputRaw !== 'string' ||
    inputRaw === '' ||
    typeof outputRaw !== 'string' ||
    outputRaw === ''
  ) {
    const fromNested = classicReferenceFromNestedLimitAnchor(data)
    if (fromNested) {
      inputRaw = fromNested.inputRaw
      outputRaw = fromNested.outputRaw
    }
  }
  const nestedClassic = getNestedClassicQuoteForLimit(data)
  const dInNested = nestedClassic ? parseInt(String(nestedClassic.amountDecimals ?? '18'), 10) : NaN
  const dOutNested = nestedClassic ? parseInt(String(nestedClassic.quoteDecimals ?? '18'), 10) : NaN
  let midPriceFormatted: string | undefined
  let midPriceFormattedInverted: string | undefined

  const topMid =
    typeof q.midPriceFormatted === 'string' && q.midPriceFormatted.trim() !== ''
      ? q.midPriceFormatted.trim()
      : ''
  const topMidInv =
    typeof q.midPriceFormattedInverted === 'string' && q.midPriceFormattedInverted.trim() !== ''
      ? q.midPriceFormattedInverted.trim()
      : ''

  if (topMid !== '') {
    midPriceFormatted = topMid
    midPriceFormattedInverted =
      topMidInv !== ''
        ? topMidInv
        : nestedClassic && Number.isFinite(dInNested) && Number.isFinite(dOutNested)
          ? computeMidPriceFormattedInvertedLikeBackend(
              nestedClassic.amount,
              nestedClassic.quote,
              dInNested,
              dOutNested,
            )
          : undefined
  } else if (nestedClassic && Number.isFinite(dInNested) && Number.isFinite(dOutNested)) {
    const trimmed =
      typeof nestedClassic.midPriceFormatted === 'string' ? nestedClassic.midPriceFormatted.trim() : ''
    midPriceFormatted =
      trimmed !== ''
        ? trimmed
        : computeMidPriceFormattedLikeBackend(nestedClassic.amount, nestedClassic.quote, dInNested, dOutNested)
    midPriceFormattedInverted = computeMidPriceFormattedInvertedLikeBackend(
      nestedClassic.amount,
      nestedClassic.quote,
      dInNested,
      dOutNested,
    )
  }

  const midSpread = {
    ...(midPriceFormatted ? { midPriceFormatted } : {}),
    ...(midPriceFormattedInverted ? { midPriceFormattedInverted } : {}),
  }

  if (
    typeof inputRaw === 'string' &&
    inputRaw !== '' &&
    typeof outputRaw === 'string' &&
    outputRaw !== ''
  ) {
    return {
      limitPrice: lp,
      inputDecimals,
      outputDecimals,
      classicReferenceAmounts: { inputRaw, outputRaw },
      ...midSpread,
    }
  }
  return { limitPrice: lp, inputDecimals, outputDecimals, ...midSpread }
}

export function transformQuickRouteToTrade(
  args: GetQuickQuoteArgs,
  data: QuickRouteResponse,
): PreviewTrade {
  const { amount, tradeType } = args
  const [currencyIn, currencyOut] = getTradeCurrencies(args, false)
  const [rawAmountIn, rawAmountOut] =
    data.tradeType === 'EXACT_IN' ? [amount, data.quote.amount] : [data.quote.amount, amount]
  const inputAmount = CurrencyAmount.fromRawAmount(currencyIn, rawAmountIn)
  const outputAmount = CurrencyAmount.fromRawAmount(currencyOut, rawAmountOut)

  return new PreviewTrade({ inputAmount, outputAmount, tradeType })
}

export function getUSDCostPerGas(
  gasUseEstimateUSD?: number,
  gasUseEstimate?: number,
): number | undefined {
  // Some sus javascript float math but it's ok because its just an estimate for display purposes
  if (!gasUseEstimateUSD || !gasUseEstimate) {
    return undefined
  }
  return gasUseEstimateUSD / gasUseEstimate
}

export async function transformQuoteToTrade(
  args: GetQuoteArgs,
  data: URAQuoteResponse,
  quoteMethod: QuoteMethod,
): Promise<TradeResult> {
  const { tradeType, needsWrapIfUniswapX, routerPreference, account, amount, routingType } = args

  const showUniswapXTrade =
    (routingType === URAQuoteType.DUTCH_V2 ||
      routingType === URAQuoteType.DUTCH_V3 ||
      routingType === URAQuoteType.PRIORITY) &&
    routerPreference === RouterPreference.X

  const [currencyIn, currencyOut] = getTradeCurrencies(args, showUniswapXTrade)

  const { gasUseEstimateUSD, blockNumber, routes, gasUseEstimate, swapFee } =
    getClassicTradeDetails(args, data)

  // 如果没有路由，返回 NOT_FOUND
  // 这通常发生在后端返回空路由数组时（占位符响应）
  if (!routes || routes.length === 0) {
    return {
      state: QuoteState.NOT_FOUND,
    }
  }

  const usdCostPerGas = getUSDCostPerGas(gasUseEstimateUSD, gasUseEstimate)

  const approveInfo = await getApproveInfo(account, currencyIn, amount, usdCostPerGas)

  // 检查是否有任何有效的路由（v2、v3 或 mixed）
  const hasValidRoutes =
    routes.some((r) => r.routev2 !== null) ||
    routes.some((r) => r.routev3 !== null) ||
    routes.some((r) => r.routev4 !== null) ||
    routes.some((r) => r.mixedRoute !== null)

  if (!hasValidRoutes) {
    return {
      state: QuoteState.NOT_FOUND,
    }
  }

  const classicTrade = new ClassicTrade({
    v2Routes:
      routes
        ?.filter(
          (r): r is RouteResult & { routev2: NonNullable<RouteResult['routev2']> } =>
            r.routev2 !== null,
        )
        .map(({ routev2, inputAmount, outputAmount }) => ({
          routev2,
          inputAmount,
          outputAmount,
        })) ?? [],
    v3Routes:
      routes
        ?.filter(
          (r): r is RouteResult & { routev3: NonNullable<RouteResult['routev3']> } =>
            r.routev3 !== null,
        )
        .map(({ routev3, inputAmount, outputAmount }) => ({
          routev3,
          inputAmount,
          outputAmount,
        })) ?? [],
    v4Routes:
      routes
        ?.filter(
          (r): r is RouteResult & { routev4: NonNullable<RouteResult['routev4']> } =>
            r.routev4 !== null,
        )
        .map(({ routev4, inputAmount, outputAmount }) => ({
          routev4,
          inputAmount,
          outputAmount,
        })) ?? [],
    mixedRoutes:
      routes
        ?.filter(
          (r): r is RouteResult & { mixedRoute: NonNullable<RouteResult['mixedRoute']> } =>
            r.mixedRoute !== null,
        )
        .map(({ mixedRoute, inputAmount, outputAmount }) => ({
          mixedRoute,
          inputAmount,
          outputAmount,
        })) ?? [],
    tradeType,
    gasUseEstimateUSD,
    gasUseEstimate,
    approveInfo,
    blockNumber,
    requestId: isLimitOrderQuoteResponse(data)
      ? data.allQuotes.find(isClassicQuoteResponse)?.quote.requestId ??
        (data.quote as UraLimitOrderQuoteData).requestId
      : (data.quote as { requestId?: string }).requestId,
    quoteMethod,
    swapFee,
  })

  // If the top-level URA quote type is DUTCH_V1 or DUTCH_V2, then UniswapX is better for the user
  // Or if quote type is PRIORITY, we only use UniswapX
  const isUniswapXBetter =
    data.routing === URAQuoteType.DUTCH_V1 ||
    data.routing === URAQuoteType.DUTCH_V2 ||
    data.routing === URAQuoteType.DUTCH_V3 ||
    data.routing === URAQuoteType.PRIORITY
  if (isUniswapXBetter) {
    const swapFee = getSwapFee(data.quote)
    const wrapInfo = await getWrapInfo(
      needsWrapIfUniswapX,
      account,
      currencyIn.chainId,
      amount,
      usdCostPerGas,
    )

    if (data.routing === URAQuoteType.DUTCH_V3) {
      const orderInfo = toUnsignedV3DutchOrderInfo(data.quote.orderInfo)
      const uniswapXv3Trade = new V3DutchOrderTrade({
        currencyIn,
        currenciesOut: [currencyOut],
        orderInfo,
        tradeType,
        quoteId: data.quote.quoteId,
        requestId: data.quote.requestId,
        classicGasUseEstimateUSD: classicTrade.totalGasUseEstimateUSD,
        wrapInfo,
        approveInfo,
        deadlineBufferSecs: data.quote.deadlineBufferSecs,
        slippageTolerance: toSlippagePercent(data.quote.slippageTolerance),
        swapFee,
      })

      return {
        state: QuoteState.SUCCESS,
        trade: uniswapXv3Trade,
      }
    } else if (data.routing === URAQuoteType.DUTCH_V2) {
      const orderInfo = toUnsignedV2DutchOrderInfo(data.quote.orderInfo)
      const uniswapXv2Trade = new V2DutchOrderTrade({
        currencyIn,
        currenciesOut: [currencyOut],
        orderInfo,
        tradeType,
        quoteId: data.quote.quoteId,
        requestId: data.quote.requestId,
        classicGasUseEstimateUSD: classicTrade.totalGasUseEstimateUSD,
        wrapInfo,
        approveInfo,
        deadlineBufferSecs: data.quote.deadlineBufferSecs,
        slippageTolerance: toSlippagePercent(data.quote.slippageTolerance),
        swapFee,
      })

      return {
        state: QuoteState.SUCCESS,
        trade: uniswapXv2Trade,
      }
    } else if (data.routing === URAQuoteType.DUTCH_V1) {
      const orderInfo = toDutchOrderInfo(data.quote.orderInfo)
      const uniswapXTrade = new DutchOrderTrade({
        currencyIn,
        currenciesOut: [currencyOut],
        orderInfo,
        tradeType,
        quoteId: data.quote.quoteId,
        requestId: data.quote.requestId,
        classicGasUseEstimateUSD: classicTrade.totalGasUseEstimateUSD,
        wrapInfo,
        approveInfo,
        auctionPeriodSecs: data.quote.auctionPeriodSecs,
        startTimeBufferSecs: data.quote.startTimeBufferSecs,
        deadlineBufferSecs: data.quote.deadlineBufferSecs,
        slippageTolerance: toSlippagePercent(data.quote.slippageTolerance),
        swapFee,
      })

      return {
        state: QuoteState.SUCCESS,
        trade: uniswapXTrade,
      }
    } else if (data.routing === URAQuoteType.PRIORITY) {
      const orderInfo = toUnsignedPriorityOrderInfo(data.quote.orderInfo)
      const priorityOrderTrade = new PriorityOrderTrade({
        currencyIn,
        currenciesOut: [currencyOut],
        orderInfo,
        tradeType,
        approveInfo,
        wrapInfo,
        startTimeBufferSecs: data.quote.startTimeBufferSecs,
        deadlineBufferSecs: data.quote.deadlineBufferSecs,
        slippageTolerance: toSlippagePercent(data.quote.slippageTolerance),
        classicGasUseEstimateUSD: classicTrade.totalGasUseEstimateUSD,
        swapFee,
        quoteId: data.quote.quoteId,
        requestId: data.quote.requestId,
      })

      return {
        state: QuoteState.SUCCESS,
        trade: priorityOrderTrade,
      }
    }
  }

  const limitOrderQuote = pickLimitOrderMarketPriceFields(data)
  return {
    state: QuoteState.SUCCESS,
    trade: classicTrade,
    ...(limitOrderQuote ? { limitOrderQuote } : {}),
  }
}

function parseToken({
  address,
  chainId,
  decimals,
  symbol,
  buyFeeBps,
  sellFeeBps,
}: TokenInRoute): Token {
  const buyFeeBpsBN = buyFeeBps ? BigNumber.from(buyFeeBps) : undefined
  const sellFeeBpsBN = sellFeeBps ? BigNumber.from(sellFeeBps) : undefined
  const resolvedAddress = resolveTokenAddressForClassicPool(address, chainId)
  return new Token(
    chainId,
    resolvedAddress,
    parseInt(decimals.toString()),
    symbol,
    undefined,
    false,
    buyFeeBpsBN,
    sellFeeBpsBN,
  )
}

function parsePool({
  fee,
  sqrtRatioX96,
  liquidity,
  tickCurrent,
  tokenIn,
  tokenOut,
}: V3PoolInRoute): Pool {
  return new Pool(
    parseToken(tokenIn),
    parseToken(tokenOut),
    parseInt(fee) as FeeAmount,
    sqrtRatioX96,
    liquidity,
    parseInt(tickCurrent),
  )
}

const parsePair = ({ reserve0, reserve1 }: V2PoolInRoute): Pair =>
  new Pair(
    CurrencyAmount.fromRawAmount(parseToken(reserve0.token), reserve0.quotient),
    CurrencyAmount.fromRawAmount(parseToken(reserve1.token), reserve1.quotient),
  )

function parseV4Pool(hop: V4PoolInRoute): V4Pool {
  const { fee, sqrtRatioX96, liquidity, tickCurrent, tickSpacing, hooks, tokenIn, tokenOut } = hop
  const inputIsNative = tokenIn.address === NATIVE_ADDRESS_FOR_TRADING_API
  const outputIsNative = tokenOut.address === NATIVE_ADDRESS_FOR_TRADING_API
  const currencyIn = inputIsNative ? nativeOnChain(tokenIn.chainId) : parseToken(tokenIn)
  const currencyOut = outputIsNative ? nativeOnChain(tokenOut.chainId) : parseToken(tokenOut)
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

export { isExactInput } from './tradeTypeUtils'

export function currencyAddressForSwapQuote(currency: Currency): string {
  if (currency.isNative) {
    if (isPolygon(currency.chainId)) {
      return SwapRouterNativeAssets.MATIC
    }
    if (isBsc(currency.chainId)) {
      return SwapRouterNativeAssets.BNB
    }
    if (isAvalanche(currency.chainId)) {
      return SwapRouterNativeAssets.AVAX
    }
    return SwapRouterNativeAssets.ETH
  }

  return currency.address
}

export function isClassicTrade(trade?: InterfaceTrade): trade is ClassicTrade {
  return trade?.fillType === TradeFillType.Classic
}

export function isPreviewTrade(trade?: InterfaceTrade): trade is PreviewTrade {
  return trade?.fillType === TradeFillType.None
}

export function isSubmittableTrade(trade?: InterfaceTrade): trade is SubmittableTrade {
  return isClassicTrade(trade) || isUniswapXTrade(trade)
}

/* Returns true if trade uses UniswapX protocol. Includes both X swaps and limit orders. */
export function isUniswapXTradeType(
  tradeType?: TradeFillType,
): tradeType is TradeFillType.UniswapX | TradeFillType.UniswapXv2 | TradeFillType.UniswapXv3 {
  return (
    tradeType === TradeFillType.UniswapX ||
    tradeType === TradeFillType.UniswapXv2 ||
    tradeType === TradeFillType.UniswapXv3
  )
}

export function isUniswapXTrade(
  trade?: InterfaceTrade,
): trade is
  | DutchOrderTrade
  | V2DutchOrderTrade
  | V3DutchOrderTrade
  | LimitOrderTrade
  | PriorityOrderTrade {
  return isUniswapXTradeType(trade?.fillType)
}

/* Returns true if trade is a SWAP on UniswapX, not a limit order */
export function isUniswapXSwapTrade(
  trade?: InterfaceTrade,
): trade is DutchOrderTrade | V2DutchOrderTrade | V3DutchOrderTrade | PriorityOrderTrade {
  return (
    isUniswapXTrade(trade) &&
    (trade?.offchainOrderType === OffchainOrderType.DUTCH_AUCTION ||
      trade?.offchainOrderType === OffchainOrderType.DUTCH_V2_AUCTION ||
      trade?.offchainOrderType === OffchainOrderType.DUTCH_V3_AUCTION ||
      trade?.offchainOrderType === OffchainOrderType.PRIORITY_ORDER)
  )
}

export function isLimitTrade(trade?: InterfaceTrade): trade is LimitOrderTrade {
  return isUniswapXTrade(trade) && trade?.offchainOrderType === OffchainOrderType.LIMIT_ORDER
}

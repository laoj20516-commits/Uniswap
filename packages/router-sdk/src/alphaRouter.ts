import { Currency, CurrencyAmount, SWAP_ROUTER_02_ADDRESSES, Token, TradeType } from '@laotl5342/sdk-core'
import JSBI from 'jsbi'
import { Pair } from '@laotl5342/v2-sdk'
import { Trade as V2Trade } from '@laotl5342/v2-sdk'
import { Trade as V3Trade, Pool } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { Trade } from './entities/trade.js'
import { MixedRouteTrade } from './entities/mixedRoute/trade.js'
import { Protocol } from './entities/protocol.js'
import { SwapOptions as SwapRouter02CallOptions, SwapRouter } from './swapRouter.js'

/** Fallback SwapRouter02 when sdk-core has no address for chain */
const SWAP_ROUTER_02_FALLBACK = '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45'

/** Default gas limit estimate for a typical swap (single or multi-hop) */
const DEFAULT_GAS_ESTIMATE = 200000

/** Default gas price fallback (20 gwei) when provider does not return it */
const DEFAULT_GAS_PRICE_WEI = JSBI.BigInt('20000000000')

export interface SwapRoute {
  quote: CurrencyAmount<Currency>
  quoteGasAdjusted: CurrencyAmount<Currency>
  estimatedGasUsed: CurrencyAmount<Currency>
  estimatedGasUsedQuoteToken: CurrencyAmount<Currency>
  estimatedGasUsedUSD: CurrencyAmount<Currency>
  /** Raw gas cost in USD when getNativeTokenPriceUsd is provided. */
  estimatedGasUsedUSDValue?: number
  gasPriceWei: CurrencyAmount<Currency>
  blockNumber: number
  methodParameters?: {
    calldata: string
    value: string
    to: string
  }
  route: Array<{
    type: 'v2' | 'v3' | 'mixed'
    percent: number
    path: Currency[]
    pools: (Pool | Pair | V4Pool)[]
  }>
  /** The underlying trade object used to build this route */
  trade?: Trade<Currency, Currency, TradeType> | V2Trade<Currency, Currency, TradeType> | V3Trade<Currency, Currency, TradeType> | MixedRouteTrade<Currency, Currency, TradeType>
}

/**
 * Router target for AlphaRouter methodParameters (aligned with smart-order-router `SwapType`).
 * Local AlphaRouter currently encodes SwapRouter02 only.
 */
export enum SwapType {
  UNIVERSAL_ROUTER = 'UNIVERSAL_ROUTER',
  SWAP_ROUTER_02 = 'SWAP_ROUTER_02',
}

/**
 * Options for AlphaRouter.route / routeWithTrade.
 * Matches SOR `SwapOptionsSwapRouter02`: requires `type: SWAP_ROUTER_02` and accepts SOR-style `deadline`
 * (mapped to SwapRouter02 `deadlineOrPreviousBlockhash` when encoding).
 */
export type SwapOptions = {
  type: SwapType.SWAP_ROUTER_02
  slippageTolerance: SwapRouter02CallOptions['slippageTolerance']
  recipient?: SwapRouter02CallOptions['recipient']
  /** Epoch-seconds deadline (SOR naming). Preferred over deadlineOrPreviousBlockhash when both set. */
  deadline?: number
  deadlineOrPreviousBlockhash?: SwapRouter02CallOptions['deadlineOrPreviousBlockhash']
  inputTokenPermit?: SwapRouter02CallOptions['inputTokenPermit']
  fee?: SwapRouter02CallOptions['fee']
}

/**
 * Route provider interface. Implementations fetch pool data (e.g. from subgraph) and
 * return a Trade. The AlphaRouter uses this Trade to build SwapRoute with calldata.
 */
export interface IRouteProvider {
  getRoute(
    amount: CurrencyAmount<Currency>,
    quoteCurrency: Currency,
    tradeType: TradeType
  ): Promise<Trade<Currency, Currency, TradeType> | V2Trade<Currency, Currency, TradeType> | V3Trade<Currency, Currency, TradeType> | MixedRouteTrade<Currency, Currency, TradeType> | null>
}

export interface AlphaRouterConfig {
  chainId: number
  /** E.g. ethers v5/v6 JsonRpcProvider. Needs getBlockNumber, getBlock, getFeeData, or getGasPrice for gas/block data. */
  provider: {
    getBlockNumber?(): Promise<number>
    getBlock?(tag: string | number): Promise<{ number: number } | { number?: number } | null>
    getFeeData?(): Promise<{ gasPrice?: { toString(): string } | bigint | null }>
    getGasPrice?(): Promise<{ toBigInt?(): unknown } | bigint>
  }
  /** Optional: inject route provider for pool discovery and trade building. If omitted, route() accepts pre-built trade. */
  routeProvider?: IRouteProvider
  /** Optional: SwapRouter02 contract address. Defaults to known deployments per chainId. Override for custom deployments. */
  swapRouterAddress?: string
  /** Optional: custom gas estimate. Default 200000. */
  gasEstimate?: number
  /** Optional: fetches native token (ETH, etc.) price in USD. Used for estimatedGasUsedUSD / estimatedGasUsedUSDValue. */
  getNativeTokenPriceUsd?: (chainId: number) => Promise<number>
  /** Optional: USD stablecoin token for estimatedGasUsedUSD. When set with getNativeTokenPriceUsd, populates estimatedGasUsedUSD. */
  usdToken?: Token
}

type AnyTrade =
  | Trade<Currency, Currency, TradeType>
  | V2Trade<Currency, Currency, TradeType>
  | V3Trade<Currency, Currency, TradeType>
  | MixedRouteTrade<Currency, Currency, TradeType>

/**
 * AlphaRouter finds optimal swap routes and produces execution parameters.
 * Use with a RouteProvider (e.g. backed by subgraph + quoter) for full routing,
 * or call routeWithTrade() with a pre-built Trade for encoding only.
 */
export class AlphaRouter {
  private readonly provider: AlphaRouterConfig['provider']
  private readonly routeProvider?: IRouteProvider
  private readonly swapRouterAddress: string
  private readonly gasEstimate: number
  private readonly getNativeTokenPriceUsd?: (chainId: number) => Promise<number>
  private readonly usdToken?: Token

  /** Chain ID for this router. Used for SwapRouter02 address lookup and price providers. */
  get chainId(): number {
    return this._chainId
  }
  private readonly _chainId: number

  constructor(config: AlphaRouterConfig) {
    this._chainId = config.chainId
    this.provider = config.provider
    this.routeProvider = config.routeProvider
    const sdkAddress = SWAP_ROUTER_02_ADDRESSES(config.chainId)
    this.swapRouterAddress =
      config.swapRouterAddress ?? (sdkAddress || SWAP_ROUTER_02_FALLBACK)
    this.gasEstimate = config.gasEstimate ?? DEFAULT_GAS_ESTIMATE
    this.getNativeTokenPriceUsd = config.getNativeTokenPriceUsd
    this.usdToken = config.usdToken
  }

  /**
   * Route a swap: either uses RouteProvider to get a Trade, or returns null when no routeProvider.
   * For pre-built trades, use routeWithTrade() instead.
   */
  async route(
    amount: CurrencyAmount<Currency>,
    quoteCurrency: Currency,
    tradeType: TradeType,
    swapOptions: SwapOptions
  ): Promise<SwapRoute | null> {
    const trade = this.routeProvider
      ? await this.routeProvider.getRoute(amount, quoteCurrency, tradeType)
      : null

    if (!trade) {
      return null
    }

    return this.routeWithTrade(trade, swapOptions)
  }

  /**
   * Build SwapRoute from a pre-built Trade. Use this when the caller already has
   * a Trade (e.g. from QuoteService or client routing) and needs methodParameters.
   */
  async routeWithTrade(
    trade: AnyTrade,
    swapOptions: SwapOptions
  ): Promise<SwapRoute> {
    const [blockNumber, gasPriceWei] = await Promise.all([
      this.getBlockNumber(),
      this.getGasPriceWei()
    ])

    const methodParameters = this.buildMethodParameters(trade, swapOptions)
    const routeItems = this.tradeToRouteItems(trade)

    const quote = trade.outputAmount
    const gasUsedWei = JSBI.multiply(JSBI.BigInt(this.gasEstimate), gasPriceWei)
    const nativeCurrency = trade.inputAmount.currency.isNative
      ? trade.inputAmount.currency
      : quote.currency

    const estimatedGasUsed = CurrencyAmount.fromRawAmount(nativeCurrency, gasUsedWei)
    const gasPriceWeiAmount = CurrencyAmount.fromRawAmount(nativeCurrency, gasPriceWei)
    const estimatedGasUsedQuoteToken = CurrencyAmount.fromRawAmount(quote.currency, gasUsedWei)

    const zeroQuote = CurrencyAmount.fromRawAmount(quote.currency, JSBI.BigInt(0))
    const quoteGasAdjusted = quote.subtract(estimatedGasUsedQuoteToken)
    const adjusted = quoteGasAdjusted.lessThan(zeroQuote) ? zeroQuote : quoteGasAdjusted

    let estimatedGasUsedUSD: CurrencyAmount<Currency>
    let estimatedGasUsedUSDValue: number | undefined
    if (this.getNativeTokenPriceUsd) {
      const ethPriceUsd = await this.getNativeTokenPriceUsd(this.chainId)
      estimatedGasUsedUSDValue = (Number(gasUsedWei.toString()) / 1e18) * ethPriceUsd
      if (this.usdToken) {
        const rawUsd = Math.round(estimatedGasUsedUSDValue * Math.pow(10, this.usdToken.decimals))
        estimatedGasUsedUSD = CurrencyAmount.fromRawAmount(this.usdToken, JSBI.BigInt(rawUsd))
      } else {
        estimatedGasUsedUSD = CurrencyAmount.fromRawAmount(quote.currency, JSBI.BigInt(0))
      }
    } else {
      estimatedGasUsedUSD = CurrencyAmount.fromRawAmount(quote.currency, JSBI.BigInt(0))
    }

    const result: SwapRoute = {
      quote,
      quoteGasAdjusted: adjusted,
      estimatedGasUsed,
      estimatedGasUsedQuoteToken,
      estimatedGasUsedUSD,
      gasPriceWei: gasPriceWeiAmount,
      blockNumber,
      methodParameters: methodParameters
        ? {
            ...methodParameters,
            to: this.swapRouterAddress
          }
        : undefined,
      route: routeItems,
      trade
    }
    if (estimatedGasUsedUSDValue !== undefined) {
      result.estimatedGasUsedUSDValue = estimatedGasUsedUSDValue
    }
    return result
  }

  private async getBlockNumber(): Promise<number> {
    if (typeof this.provider.getBlockNumber === 'function') {
      return this.provider.getBlockNumber()
    }
    if (typeof this.provider.getBlock === 'function') {
      const block = await this.provider.getBlock('latest')
      return block?.number ?? 0
    }
    return 0
  }

  private async getGasPriceWei(): Promise<JSBI> {
    if (typeof this.provider.getFeeData === 'function') {
      const feeData = await this.provider.getFeeData()
      const gp = feeData?.gasPrice
      if (gp != null) {
        if (typeof gp === 'bigint') return JSBI.BigInt(gp.toString())
        if (typeof gp === 'object' && typeof (gp as { toString(): string }).toString === 'function') {
          return JSBI.BigInt((gp as { toString(): string }).toString())
        }
      }
    }
    if (typeof this.provider.getGasPrice === 'function') {
      const gp = await this.provider.getGasPrice()
      if (gp != null) {
        const val = typeof gp === 'bigint' ? gp : (gp as { toBigInt?(): JSBI | bigint })?.toBigInt?.()
        if (val != null) return typeof val === 'bigint' ? JSBI.BigInt(val.toString()) : val
      }
    }
    return DEFAULT_GAS_PRICE_WEI
  }

  private buildMethodParameters(
    trade: AnyTrade,
    options: SwapOptions
  ): { calldata: string; value: string } | null {
    if (options.type !== SwapType.SWAP_ROUTER_02) {
      throw new Error(`Unsupported swap type ${options.type}`)
    }
    const routerOptions: SwapRouter02CallOptions = {
      slippageTolerance: options.slippageTolerance,
      recipient: options.recipient,
      inputTokenPermit: options.inputTokenPermit,
      fee: options.fee,
      deadlineOrPreviousBlockhash: options.deadlineOrPreviousBlockhash ?? options.deadline,
    }
    try {
      const params = SwapRouter.swapCallParameters(trade, routerOptions)
      return {
        calldata: params.calldata,
        value: params.value
      }
    } catch {
      return null
    }
  }

  private tradeToRouteItems(
    trade: AnyTrade
  ): SwapRoute['route'] {
    const items: SwapRoute['route'] = []

    if (trade instanceof Trade) {
      const totalOutput = trade.outputAmount.quotient
      const TEN_THOUSAND = JSBI.BigInt(10000)
      for (const { route, outputAmount } of trade.swaps) {
        const percent = JSBI.greaterThan(totalOutput, JSBI.BigInt(0))
          ? Math.floor(Number(JSBI.divide(JSBI.multiply(outputAmount.quotient, TEN_THOUSAND), totalOutput)))
          : 0

        const path = [...route.path]
        const pools = route.pools as (Pool | Pair | V4Pool)[]
        const type: 'v2' | 'v3' | 'mixed' =
          route.protocol === Protocol.V2 ? 'v2' : route.protocol === Protocol.V3 ? 'v3' : 'mixed'

        items.push({ type, percent, path, pools })
      }
    } else if (trade instanceof V2Trade) {
      const path = trade.route.path
      const pools = trade.route.pairs as Pair[]
      items.push({
        type: 'v2',
        percent: 100,
        path,
        pools
      })
    } else if (trade instanceof V3Trade) {
      const TEN_THOUSAND = JSBI.BigInt(10000)
      for (const { route, outputAmount } of trade.swaps) {
        const totalOut = trade.outputAmount.quotient
        const percent = JSBI.greaterThan(totalOut, JSBI.BigInt(0))
          ? Math.floor(Number(JSBI.divide(JSBI.multiply(outputAmount.quotient, TEN_THOUSAND), totalOut)))
          : 100
        const path = [...route.tokenPath]
        const pools = route.pools
        items.push({ type: 'v3', percent, path, pools })
      }
    } else if (trade instanceof MixedRouteTrade) {
      const TEN_THOUSAND = JSBI.BigInt(10000)
      for (const { route, outputAmount } of trade.swaps) {
        const totalOut = trade.outputAmount.quotient
        const percent = JSBI.greaterThan(totalOut, JSBI.BigInt(0))
          ? Math.floor(Number(JSBI.divide(JSBI.multiply(outputAmount.quotient, TEN_THOUSAND), totalOut)))
          : 100
        const path = [...route.path]
        const pools = route.pools as (Pool | Pair | V4Pool)[]
        items.push({ type: 'mixed', percent, path, pools })
      }
    }

    return items.length > 0 ? items : [{
      type: 'v3',
      percent: 100,
      path: [trade.inputAmount.currency as Token, trade.outputAmount.currency as Token],
      pools: []
    }]
  }
}

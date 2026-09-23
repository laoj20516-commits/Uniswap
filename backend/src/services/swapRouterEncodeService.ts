/**
 * SwapRouter02 Encode Service
 *
 * 从 ClassicQuoteData 的 route 构建 router-sdk 的 Trade（V3 或 V2），
 * 并调用 SwapRouter.swapCallParameters 得到 SwapRouter02 的 calldata + value。
 * 路由与报价由 quoteService 提供；此处负责「路由与报价」的链下编码（SwapRouter02 形态）。
 * V3 使用 @laotl5342/v3-sdk，V2 使用 @laotl5342/v2-sdk。
 */

import { Token, CurrencyAmount, TradeType, Percent } from '@laotl5342/sdk-core'
import { Pool, Route, Trade as V3Trade } from '@laotl5342/v3-sdk'
import { Pair, Route as V2Route, Trade as V2Trade } from '@laotl5342/v2-sdk'
import { SwapRouter } from '@laotl5342/router-sdk'
import { parseTokenInRouteDecimals } from '@uniswap/trading-api-route-types'
import { resolveSwapRouter02Address } from '../routes/tradingApi/contracts/swapContractEncoding.js'
import type { ClassicQuoteData, V3PoolInRoute, V2PoolInRoute } from './quoteService.types.js'
import { getWrappedNativeAddress } from './quoteService.addresses.js'
import { getTickAtSqrtRatioX96Safe } from './quoteService.calculations.js'
import { getLogger } from '../utils/logger.js'

function swapRouter02ContractAddress(chainId: number): string {
  return resolveSwapRouter02Address(chainId)
}

/**
 * 解析 classic 报价所属链 ID（供 SwapRouter02 / `methodParameters.to` 选址）。
 */
export function resolveClassicQuoteChainId(quote: ClassicQuoteData): number {
  if (typeof quote.chainId === 'number' && Number.isFinite(quote.chainId) && quote.chainId > 0) {
    return quote.chainId
  }
  const hop = quote.route?.[0]?.[0]
  if (hop && typeof hop === 'object' && 'tokenIn' in hop) {
    const tid = (hop as { tokenIn?: { chainId?: number } }).tokenIn?.chainId
    if (typeof tid === 'number' && tid > 0) {
      return tid
    }
  }
  return 1
}

/**
 * 若已有 calldata/value 但缺少 `to`，按 V4 Router → Universal Router → SwapRouter02 顺序补全（生产路径与 Routing API 契约一致）。
 */
export function ensureClassicQuoteMethodParametersTo(quote: ClassicQuoteData): void {
  const mp = quote.methodParameters
  if (!mp || typeof mp.calldata !== 'string' || typeof mp.value !== 'string') {
    return
  }
  const rawTo = 'to' in mp ? (mp as { to?: string }).to : undefined
  if (typeof rawTo === 'string' && rawTo.trim() !== '') {
    return
  }
  const cid = resolveClassicQuoteChainId(quote)
  const to =
    quote.v4Router?.routerAddress?.trim() ||
    quote.universalRouter?.routerAddress?.trim() ||
    swapRouter02ContractAddress(cid)
  quote.methodParameters = { ...mp, to }
}

/** 将 0x0000 等原生占位替换为链上 WETH 后再建 Token（SwapRouter02 使用 WETH） */
async function resolveTokenAddress(
  chainId: number,
  address: string
): Promise<string> {
  const lower = (address ?? '').toLowerCase()
  if (lower === '0x0000000000000000000000000000000000000000' || lower === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') {
    const weth = await getWrappedNativeAddress(chainId)
    return weth ?? address
  }
  return address
}

/**
 * 从 Classic 报价的单条 path 构建 V3 或 V2 Trade，并返回 SwapRouter02 的 methodParameters。
 * 支持纯 V3 单路径（v3-sdk）、纯 V2 单路径（v2-sdk）；混合路径返回 null。
 */
export async function encodeSwapRouter02FromClassicQuote(
  quote: ClassicQuoteData,
  options: { recipient?: string; slippageTolerance?: number; deadline?: number } = {}
): Promise<{ calldata: string; value: string; to: string } | null> {
  const tradeResult = await buildTradeFromClassicQuote(quote, options)
  if (!tradeResult) {return null}
  const { trade, chainId } = tradeResult
  const slippageBips = Math.min(10000, Math.max(0, Math.floor((options.slippageTolerance ?? quote.slippage ?? 0) * 100)))
  const recipient = options.recipient ?? quote.output?.recipient ?? quote.swapper
  const deadline = options.deadline ?? 2000000000
  try {
    const params = SwapRouter.swapCallParameters(trade, {
      slippageTolerance: new Percent(slippageBips, 10000),
      recipient,
      deadlineOrPreviousBlockhash: deadline,
    })
    const to = swapRouter02ContractAddress(chainId)
    return { calldata: params.calldata, value: params.value?.toString() ?? '0', to }
  } catch {
    return null
  }
}

/** Trade 联合类型，供 AlphaRouter.routeWithTrade 使用 */
export type ClassicQuoteTrade =
  | import('@laotl5342/v2-sdk').Trade<Token, Token, TradeType>
  | import('@laotl5342/v3-sdk').Trade<Token, Token, TradeType>

/**
 * 从 Classic 报价构建 router-sdk 可用的 Trade（V2 或 V3），供 AlphaRouter 等复用。
 * 返回 null 表示混合路径或无效 route。
 */
export async function buildTradeFromClassicQuote(
  quote: ClassicQuoteData,
  options: { recipient?: string; slippageTolerance?: number; deadline?: number } = {}
): Promise<{ trade: ClassicQuoteTrade; chainId: number } | null> {
  const route = quote.route
  if (!route || route.length === 0) {return null}
  const firstPath = route[0]
  if (!firstPath || firstPath.length === 0) {return null}

  const isExactInput = quote.tradeType === 'EXACT_INPUT'
  const amountRaw = quote.amount
  const quoteRaw = quote.quote
  const slippageBips = Math.min(10000, Math.max(0, Math.floor((options.slippageTolerance ?? quote.slippage ?? 0) * 100)))
  const recipient = options.recipient ?? quote.output?.recipient ?? quote.swapper
  const deadline = options.deadline ?? 2000000000

  const isAllV3 = firstPath.every((p) => p.type === 'v3-pool')
  const isAllV2 = firstPath.every((p) => p.type === 'v2-pool')

  if (isAllV3) {
    const out = await buildV3Trade(quote, firstPath as V3PoolInRoute[], { amountRaw, quoteRaw, slippageBips, recipient, deadline })
    return out ? { trade: out.trade, chainId: out.chainId } : null
  }
  if (isAllV2) {
    const out = await buildV2Trade(quote, firstPath as V2PoolInRoute[], { amountRaw, quoteRaw, slippageBips, recipient, deadline, isExactInput })
    return out ? { trade: out.trade, chainId: out.chainId } : null
  }
  return null
}

async function buildV3Trade(
  quote: ClassicQuoteData,
  v3Pools: V3PoolInRoute[],
  opts: { amountRaw: string; quoteRaw: string; slippageBips: number; recipient?: string; deadline: number }
): Promise<{ trade: import('@laotl5342/v3-sdk').Trade<Token, Token, TradeType>; chainId: number } | null> {
  const chainId = quote.chainId ?? v3Pools[0].tokenIn.chainId
  try {
    const pools: Pool[] = []
    for (const p of v3Pools) {
      const tokenInAddr = await resolveTokenAddress(chainId, p.tokenIn.address)
      const tokenOutAddr = await resolveTokenAddress(chainId, p.tokenOut.address)
      const tokenA = new Token(chainId, tokenInAddr, parseTokenInRouteDecimals(p.tokenIn.decimals), p.tokenIn.symbol ?? 'Unknown', p.tokenIn.symbol ?? 'Unknown')
      const tokenB = new Token(chainId, tokenOutAddr, parseTokenInRouteDecimals(p.tokenOut.decimals), p.tokenOut.symbol ?? 'Unknown', p.tokenOut.symbol ?? 'Unknown')
      const fee = typeof p.fee === 'string' ? parseInt(p.fee, 10) : p.fee
      const sqrtRatioX96 = p.sqrtRatioX96
      const liquidity = p.liquidity
      // 与 v3-sdk Pool 的 PRICE_BOUNDS 一致：tick 必须由 sqrtRatioX96 推导，不能用路由里可能脱节的 tickCurrent
      const tickCurrent = getTickAtSqrtRatioX96Safe(String(sqrtRatioX96))
      if (tickCurrent === null) {
        getLogger().warn('swapRouterEncodeService', 'buildV3Trade', 'Invalid sqrtRatioX96, cannot derive tick', {
          sqrtRatioX96: String(sqrtRatioX96),
        })
        return null
      }
      pools.push(new Pool(tokenA, tokenB, fee, sqrtRatioX96, liquidity, tickCurrent))
    }
    const inputAddr = await resolveTokenAddress(chainId, v3Pools[0].tokenIn.address)
    const outputAddr = await resolveTokenAddress(chainId, v3Pools[v3Pools.length - 1].tokenOut.address)
    const inputToken = new Token(chainId, inputAddr, parseTokenInRouteDecimals(v3Pools[0].tokenIn.decimals), v3Pools[0].tokenIn.symbol ?? 'Unknown', v3Pools[0].tokenIn.symbol ?? 'Unknown')
    const outputToken = new Token(chainId, outputAddr, parseTokenInRouteDecimals(v3Pools[v3Pools.length - 1].tokenOut.decimals), v3Pools[v3Pools.length - 1].tokenOut.symbol ?? 'Unknown', v3Pools[v3Pools.length - 1].tokenOut.symbol ?? 'Unknown')
    const v3Route = new Route(pools, inputToken, outputToken)
    const inputAmount = CurrencyAmount.fromRawAmount(inputToken, opts.amountRaw)
    const outputAmount = CurrencyAmount.fromRawAmount(outputToken, opts.quoteRaw)
    const tradeType = quote.tradeType === 'EXACT_INPUT' ? TradeType.EXACT_INPUT : TradeType.EXACT_OUTPUT
    const v3Trade = V3Trade.createUncheckedTrade({
      route: v3Route,
      inputAmount,
      outputAmount,
      tradeType,
    })
    return { trade: v3Trade, chainId }
  } catch (err) {
    getLogger().warn('swapRouterEncodeService', 'buildV3Trade', 'Build V3 trade failed', {
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

async function buildV2Trade(
  quote: ClassicQuoteData,
  v2Pools: V2PoolInRoute[],
  opts: { amountRaw: string; quoteRaw: string; slippageBips: number; recipient?: string; deadline: number; isExactInput: boolean }
): Promise<{ trade: import('@laotl5342/v2-sdk').Trade<Token, Token, TradeType>; chainId: number } | null> {
  const chainId = quote.chainId ?? v2Pools[0].tokenIn.chainId
  try {
    const pairs: Pair[] = []
    for (const p of v2Pools) {
      const addr0 = await resolveTokenAddress(chainId, p.reserve0.token.address)
      const addr1 = await resolveTokenAddress(chainId, p.reserve1.token.address)
      const token0 = new Token(chainId, addr0, parseTokenInRouteDecimals(p.reserve0.token.decimals), p.reserve0.token.symbol ?? 'Unknown', p.reserve0.token.symbol ?? 'Unknown')
      const token1 = new Token(chainId, addr1, parseTokenInRouteDecimals(p.reserve1.token.decimals), p.reserve1.token.symbol ?? 'Unknown', p.reserve1.token.symbol ?? 'Unknown')
      const reserve0Amount = CurrencyAmount.fromRawAmount(token0, p.reserve0.quotient)
      const reserve1Amount = CurrencyAmount.fromRawAmount(token1, p.reserve1.quotient)
      pairs.push(new Pair(reserve0Amount, reserve1Amount))
    }
    const inputAddr = await resolveTokenAddress(chainId, v2Pools[0].tokenIn.address)
    const outputAddr = await resolveTokenAddress(chainId, v2Pools[v2Pools.length - 1].tokenOut.address)
    const inputToken = new Token(chainId, inputAddr, parseTokenInRouteDecimals(v2Pools[0].tokenIn.decimals), v2Pools[0].tokenIn.symbol ?? 'Unknown', v2Pools[0].tokenIn.symbol ?? 'Unknown')
    const outputToken = new Token(chainId, outputAddr, parseTokenInRouteDecimals(v2Pools[v2Pools.length - 1].tokenOut.decimals), v2Pools[v2Pools.length - 1].tokenOut.symbol ?? 'Unknown', v2Pools[v2Pools.length - 1].tokenOut.symbol ?? 'Unknown')
    const v2Route = new V2Route(pairs, inputToken, outputToken)
    const v2Trade = opts.isExactInput
      ? V2Trade.exactIn(v2Route, CurrencyAmount.fromRawAmount(inputToken, opts.amountRaw))
      : V2Trade.exactOut(v2Route, CurrencyAmount.fromRawAmount(outputToken, opts.quoteRaw))
    return { trade: v2Trade, chainId }
  } catch (err) {
    getLogger().warn('swapRouterEncodeService', 'buildV2Trade', 'Build V2 trade failed', {
      error: err instanceof Error ? err.message : String(err),
    })
    return null
  }
}

/**
 * AlphaRouter Quote Service
 *
 * 使用 router-sdk 的 AlphaRouter.routeWithTrade 统一生成：
 * blockNumber、gasPriceWei、quoteGasAdjusted、methodParameters（SwapRouter02）。
 * 通过 provider 适配器复用后端已有的 getCurrentBlockNumber / getGasPrice（配置或缓存），
 * gasEstimate 复用 quoteService.blockchain 的 estimateGasUsage（按跳数公式），
 * 减少多处硬编码，与前端/SDK 使用同一套 SwapRoute 语义。
 */

import { Percent } from '@laotl5342/sdk-core'
import { AlphaRouter, SwapType, type AlphaRouterConfig, type SwapRoute } from '@laotl5342/router-sdk'
import { getCurrentBlockNumber, getGasPrice } from './quoteService.blockchain.js'
import { estimateGasUsage } from './quoteService.blockchain.js'
import { buildTradeFromClassicQuote } from './swapRouterEncodeService.js'
import type { ClassicQuoteData } from './quoteService.types.js'
import { resolveSwapRouter02Address } from '../routes/tradingApi/contracts/swapContractEncoding.js'
import { getLogger } from '../utils/logger.js'

/** 适配后端 getCurrentBlockNumber / getGasPrice 为 AlphaRouter 所需的 provider 形状 */
function createProviderAdapter(chainId: number): AlphaRouterConfig['provider'] {
  return {
    getBlockNumber: async (): Promise<number> => {
      const s = await getCurrentBlockNumber(chainId)
      const n = parseInt(s, 10)
      return Number.isNaN(n) ? 0 : n
    },
    getGasPrice: async (): Promise<bigint> => {
      const bn = await getGasPrice(chainId)
      return BigInt(bn.toString())
    },
  }
}

export interface AlphaRouterQuoteOptions {
  recipient?: string
  slippageTolerance?: number
  deadline?: number
}

/**
 * 用 AlphaRouter.routeWithTrade 从 Classic 报价生成 SwapRoute。
 * 使用后端现有 block/gas 数据源与 estimateGasUsage 的 gas 数量，统一产出 methodParameters 与 quoteGasAdjusted。
 */
export async function getSwapRouteFromClassicQuote(
  quote: ClassicQuoteData,
  options: AlphaRouterQuoteOptions = {}
): Promise<SwapRoute | null> {
  const tradeResult = await buildTradeFromClassicQuote(quote, options)
  if (!tradeResult) {return null}

  const { trade, chainId } = tradeResult
  const slippage = options.slippageTolerance ?? quote.slippage ?? 0
  const slippageBips = Math.min(10000, Math.max(0, Math.floor(slippage * 100)))
  const recipient = options.recipient ?? quote.output?.recipient ?? quote.swapper
  const deadline = options.deadline ?? 2000000000

  const gasEstimate = estimateGasUsage(quote.route ?? [], chainId)
  const gasEstimateNumber = Number(gasEstimate.toString())
  if (!Number.isFinite(gasEstimateNumber) || gasEstimateNumber <= 0) {
    return null
  }
  const provider = createProviderAdapter(chainId)
  const router = new AlphaRouter({
    chainId,
    provider,
    gasEstimate: gasEstimateNumber,
  })

  try {
    const swapRoute = await router.routeWithTrade(trade, {
      type: SwapType.SWAP_ROUTER_02,
      slippageTolerance: new Percent(slippageBips, 10000),
      recipient,
      deadline,
    })
    return swapRoute
  } catch (err) {
    getLogger().warn('alphaRouterQuoteService', 'getSwapRouteFromClassicQuote', 'AlphaRouter.routeWithTrade failed', {
      error: err instanceof Error ? err.message : String(err),
      chainId,
    })
    return null
  }
}

/** 与 packages/router-sdk AlphaRouter 一致；仅在极旧 SwapRoute 缺 to 时使用 */
const SWAP_ROUTER_02_FALLBACK = resolveSwapRouter02Address(1)

/**
 * 从 SwapRoute 抽出后端 ClassicQuoteData 所需字段（block、gas、quoteGasAdjusted、methodParameters、gasUseEstimateQuote）。
 * `to` 由 AlphaRouter.routeWithTrade 统一写入（见 packages/router-sdk/src/alphaRouter.ts），此处不再用另一套地址表重复解析。
 */
export function mapSwapRouteToClassicQuoteFields(swapRoute: SwapRoute): {
  blockNumber: string
  gasPriceWei: string
  gasUseEstimate: string
  quoteGasAdjusted: string
  gasUseEstimateQuote: string
  gasUseEstimateQuoteDecimals: string
  methodParameters: { calldata: string; value: string; to: string }
} {
  const gasPriceWei = swapRoute.gasPriceWei.quotient.toString()
  const estimatedGasUsedWei = swapRoute.estimatedGasUsed.quotient.toString()
  const gasUseEstimate =
    gasPriceWei === '0'
      ? '0'
      : (BigInt(estimatedGasUsedWei) / BigInt(gasPriceWei)).toString()
  const mp = swapRoute.methodParameters!
  const to =
    typeof mp.to === 'string' && mp.to.trim() !== '' ? mp.to.trim() : SWAP_ROUTER_02_FALLBACK
  return {
    blockNumber: String(swapRoute.blockNumber),
    gasPriceWei,
    gasUseEstimate,
    quoteGasAdjusted: swapRoute.quoteGasAdjusted.quotient.toString(),
    gasUseEstimateQuote: swapRoute.estimatedGasUsedQuoteToken.quotient.toString(),
    gasUseEstimateQuoteDecimals: String(swapRoute.estimatedGasUsedQuoteToken.currency.decimals),
    methodParameters: {
      calldata: mp.calldata,
      value: mp.value,
      to,
    },
  }
}

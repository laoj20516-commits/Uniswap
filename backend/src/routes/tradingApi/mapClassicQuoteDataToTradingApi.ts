/**
 * Maps `quoteService` classic payload to the HTTP Trading API `ClassicQuote` shape.
 *
 * **对外类型以 OpenAPI `ClassicQuote` 为准**（与前端一致）。
 * V2/V3/V4 跳与生成体共用 `@uniswap/trading-api-route-types`（v4 为 `FlatV4PoolInRoute`，与 OpenAPI `V4PoolInRoute` 一致）。
 * 不要在路由层再 `as ClassicQuoteData`。
 */

import { BigNumber } from '@ethersproject/bignumber'
import { convertNativeAddressesInRoute } from '../../utils/convertNativeAddressInRoute.js'
import type { ClassicQuoteData } from '../../services/quoteService.types.js'
import type { ClassicQuote } from '../../types/tradingApi.js'

export interface ToTradingApiClassicQuoteParams {
  tokenIn: string
  tokenOut: string
  chainId: number
}

/**
 * Pure mapping: native addresses in route → wrapped, gas wei aliases, request-aligned input/output.
 */
export function toTradingApiClassicQuote(
  data: ClassicQuoteData,
  params: ToTradingApiClassicQuoteParams
): ClassicQuote {
  const route = convertNativeAddressesInRoute(data.route, params.chainId)
  const gasPriceWei = data.gasPriceWei
  let gasFee: string | undefined
  if (gasPriceWei != null && data.gasUseEstimate != null) {
    gasFee = BigNumber.from(gasPriceWei).mul(data.gasUseEstimate).toString()
  }

  const mapped = {
    ...data,
    route,
    ...(gasPriceWei != null ? { gasPrice: gasPriceWei } : {}),
    ...(gasFee != null ? { gasFee } : {}),
    ...(data.gasUseEstimateUSD != null ? { gasFeeUSD: data.gasUseEstimateUSD } : {}),
    input: { token: params.tokenIn, amount: data.amount },
    output: { token: params.tokenOut, amount: data.quote },
  }
  return mapped as ClassicQuote
}

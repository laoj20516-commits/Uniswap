import Joi from '@hapi/joi'
import { MethodParameters } from '@uniswap/smart-order-router'
import type {
  FlatV4PoolInRoute,
  TokenInRoute,
  V2PoolInRoute,
  V3PoolInRoute,
  V2Reserve,
} from '@uniswap/trading-api-route-types'
import { RoutingApiSimulationStatus } from './quote/util/simulation'

export type { TokenInRoute, V2Reserve, V2PoolInRoute, V3PoolInRoute, FlatV4PoolInRoute }

/** Routing API / OpenAPI flat v4 hop (same as `FlatV4PoolInRoute`). */
export type V4PoolInRoute = FlatV4PoolInRoute

export type SupportedPoolInRoute = V2PoolInRoute | V3PoolInRoute | V4PoolInRoute

export const QuoteResponseSchemaJoi = Joi.object().keys({
  quoteId: Joi.string().required(),
  amount: Joi.string().required(),
  amountDecimals: Joi.string().required(),
  quote: Joi.string().required(),
  quoteDecimals: Joi.string().required(),
  quoteGasAdjusted: Joi.string().required(),
  quoteGasAdjustedDecimals: Joi.string().required(),
  gasUseEstimateQuote: Joi.string().required(),
  gasUseEstimateQuoteDecimals: Joi.string().required(),
  gasUseEstimateGasToken: Joi.string().optional(),
  gasUseEstimateGasTokenDecimals: Joi.string().optional(),
  quoteGasAndPortionAdjusted: Joi.string().optional(),
  quoteGasAndPortionAdjustedDecimals: Joi.string().optional(),
  gasUseEstimate: Joi.string().required(),
  gasUseEstimateUSD: Joi.string().required(),
  simulationError: Joi.boolean().optional(),
  simulationStatus: Joi.string().required(),
  gasPriceWei: Joi.string().required(),
  blockNumber: Joi.string().required(),
  route: Joi.array().items(Joi.any()).required(),
  routeString: Joi.string().required(),
  methodParameters: Joi.object({
    calldata: Joi.string().required(),
    value: Joi.string().required(),
    to: Joi.string().required(),
  }).optional(),
  hitsCachedRoutes: Joi.boolean().optional(),
  portionBips: Joi.number().optional(),
  portionRecipient: Joi.string().optional(),
  portionAmount: Joi.string().optional(),
  portionAmountDecimals: Joi.string().optional(),
  priceImpact: Joi.string().optional(),
})

export type QuoteResponse = {
  quoteId: string
  amount: string
  amountDecimals: string
  quote: string
  quoteDecimals: string
  quoteGasAdjusted: string
  quoteGasAdjustedDecimals: string
  quoteGasAndPortionAdjusted?: string
  quoteGasAndPortionAdjustedDecimals?: string
  gasUseEstimate: string
  gasUseEstimateQuote: string
  gasUseEstimateQuoteDecimals: string
  gasUseEstimateGasToken?: string
  gasUseEstimateGasTokenDecimals?: string
  gasUseEstimateUSD: string
  simulationError?: boolean
  simulationStatus: RoutingApiSimulationStatus
  gasPriceWei: string
  blockNumber: string
  route: Array<SupportedPoolInRoute[]>
  routeString: string
  methodParameters?: MethodParameters
  hitsCachedRoutes?: boolean
  portionBips?: number
  portionRecipient?: string
  portionAmount?: string
  portionAmountDecimals?: string
  priceImpact?: string
}

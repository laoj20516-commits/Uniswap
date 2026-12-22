import type {
  BridgeConfig,
  ClassicAPIConfig,
  LimitOrderConfig,
  RoutingConfig,
  RoutingType,
  UniswapXConfig,
  UniswapXPriorityOrdersConfig,
  UniswapXv2Config,
  UniswapXv3Config,
  UnwrapConfig,
  WrapConfig,
} from './routingConfig.js'
import type { ResolvedTradingApiQuoteSlippage } from './slippage.js'

/** quoteService `QuoteRequest` fields produced from POST /v1/quote (subset; backend may extend). */
export interface UnifiedQuoteServiceRequest {
  tokenIn: string
  tokenInChainId: number
  tokenOut: string
  tokenOutChainId: number
  amount: string
  type: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  isUSDQuote?: boolean
  classicSlippageTolerance?: string
  configs: RoutingConfig[]
}

/** Build a discriminated `RoutingConfig` (URA / quoteService parity). */
export function buildRoutingConfigForUnifiedQuote(params: {
  routingType: RoutingType
  protocols?: string[]
  recipient?: string
  slippageTolerance?: number
  /**
   * Classic FOT fee fetch (TokenFeeDetector). Defaults **true** — matches web URA
   * (`apps/web/src/state/routing/slice.ts`) and routing-api when clients opt in.
   */
  enableFeeOnTransferFeeFetching?: boolean
}): RoutingConfig {
  const { routingType, protocols, recipient, slippageTolerance } = params
  const enableFeeOnTransferFeeFetching = params.enableFeeOnTransferFeeFetching ?? true

  switch (routingType) {
    case 'CLASSIC': {
      const config: ClassicAPIConfig = {
        routingType: 'CLASSIC',
        protocols,
        recipient,
        enableFeeOnTransferFeeFetching,
        ...(slippageTolerance != null ? { slippageTolerance } : {}),
      }
      return config
    }
    case 'DUTCH_LIMIT': {
      const config: UniswapXConfig = {
        routingType: 'DUTCH_LIMIT',
        swapper: recipient,
        ...(slippageTolerance != null ? { slippageTolerance } : {}),
      }
      return config
    }
    case 'DUTCH_V2': {
      const config: UniswapXv2Config = {
        routingType: 'DUTCH_V2',
        swapper: recipient,
        ...(slippageTolerance != null ? { slippageTolerance: String(slippageTolerance) } : {}),
      }
      return config
    }
    case 'DUTCH_V3': {
      const config: UniswapXv3Config = {
        routingType: 'DUTCH_V3',
        swapper: recipient,
        ...(slippageTolerance != null ? { slippageTolerance: String(slippageTolerance) } : {}),
      }
      return config
    }
    case 'PRIORITY': {
      const config: UniswapXPriorityOrdersConfig = {
        routingType: 'PRIORITY',
        swapper: recipient,
      }
      return config
    }
    case 'BRIDGE': {
      const config: BridgeConfig = {
        routingType: 'BRIDGE',
        swapper: recipient,
        recipient,
      }
      return config
    }
    case 'LIMIT_ORDER': {
      const config: LimitOrderConfig = {
        routingType: 'LIMIT_ORDER',
        swapper: recipient,
        recipient,
      }
      return config
    }
    case 'WRAP': {
      const config: WrapConfig = {
        routingType: 'WRAP',
        swapper: recipient,
        recipient,
      }
      return config
    }
    case 'UNWRAP': {
      const config: UnwrapConfig = {
        routingType: 'UNWRAP',
        swapper: recipient,
        recipient,
      }
      return config
    }
  }
}

/** Map POST /v1/quote body → quoteService `QuoteRequest` (typed `configs` + slippage). */
export function buildUnifiedQuoteServiceRequest(params: {
  tokenIn: string
  tokenInChainId: number
  tokenOut: string
  tokenOutChainId: number
  amount: string
  type: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  routingType: RoutingType
  protocols?: string[]
  recipient?: string
  isUSDQuote?: boolean
  resolvedSlippage: ResolvedTradingApiQuoteSlippage
}): UnifiedQuoteServiceRequest {
  return {
    tokenIn: params.tokenIn,
    tokenInChainId: params.tokenInChainId,
    tokenOut: params.tokenOut,
    tokenOutChainId: params.tokenOutChainId,
    amount: params.amount,
    type: params.type,
    ...(params.isUSDQuote === true ? { isUSDQuote: true } : {}),
    ...(params.resolvedSlippage.classicSlippageTolerance != null ?
      { classicSlippageTolerance: params.resolvedSlippage.classicSlippageTolerance }
    : {}),
    configs: [
      buildRoutingConfigForUnifiedQuote({
        routingType: params.routingType,
        protocols: params.protocols,
        recipient: params.recipient,
        slippageTolerance: params.resolvedSlippage.slippageTolerance,
      }),
    ],
  }
}

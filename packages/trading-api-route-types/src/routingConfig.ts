/**
 * Unified Routing API `configs[]` shapes — shared by backend quoteService and POST /v1/quote mapping.
 * Aligned with URA validator schemas:
 * https://github.com/Uniswap/backend/blob/main/packages/services/unified-routing-api/lib/util/validator.ts
 */

/** Classic API config (SOR / AlphaRouter). */
export interface ClassicAPIConfig {
  routingType: 'CLASSIC'
  protocols?: string[]
  gasPriceWei?: string
  simulateFromAddress?: string
  recipient?: string
  permitSignature?: string
  permitNonce?: string
  permitExpiration?: number
  permitAmount?: string
  permitSigDeadline?: number
  deadline?: number
  minSplits?: number
  forceCrossProtocol?: boolean
  forceMixedRoutes?: boolean
  slippageTolerance?: number
  algorithm?: string
  quoteSpeed?: string
  enableFeeOnTransferFeeFetching?: boolean
}

/** UniswapX config (DUTCH_LIMIT / DUTCH_V1). */
export interface UniswapXConfig {
  routingType: 'DUTCH_LIMIT'
  swapper?: string
  exclusivityOverrideBps?: number
  startTimeBufferSecs?: number
  auctionPeriodSecs?: number
  deadlineBufferSecs?: number
  slippageTolerance?: number
  useSyntheticQuotes?: boolean
  priceImprovementBps?: number
  forceOpenOrders?: boolean
}

/** UniswapX V2 config. */
export interface UniswapXv2Config {
  routingType: 'DUTCH_V2'
  swapper?: string
  deadlineBufferSecs?: number
  useSyntheticQuotes?: boolean
  slippageTolerance?: string
}

/** UniswapX V3 config. */
export interface UniswapXv3Config {
  routingType: 'DUTCH_V3'
  swapper?: string
  deadlineBufferSecs?: number
  useSyntheticQuotes?: boolean
  slippageTolerance?: string
}

/** UniswapX priority orders config. */
export interface UniswapXPriorityOrdersConfig {
  routingType: 'PRIORITY'
  swapper?: string
  mpsPerPriorityFeeWei?: number
  baselinePriorityFeeWei?: number
  startTimeBufferSecs?: number
  deadlineBufferSecs?: number
}

/** Bridge config. */
export interface BridgeConfig {
  routingType: 'BRIDGE'
  swapper?: string
  recipient?: string
  [key: string]: unknown
}

/** Limit order config. */
export interface LimitOrderConfig {
  routingType: 'LIMIT_ORDER'
  swapper?: string
  recipient?: string
  [key: string]: unknown
}

/** Wrap config. */
export interface WrapConfig {
  routingType: 'WRAP'
  swapper?: string
  recipient?: string
  [key: string]: unknown
}

/** Unwrap config. */
export interface UnwrapConfig {
  routingType: 'UNWRAP'
  swapper?: string
  recipient?: string
  [key: string]: unknown
}

export type RoutingType =
  | 'CLASSIC'
  | 'DUTCH_LIMIT'
  | 'DUTCH_V2'
  | 'DUTCH_V3'
  | 'PRIORITY'
  | 'BRIDGE'
  | 'LIMIT_ORDER'
  | 'WRAP'
  | 'UNWRAP'

/** Discriminated union for URA `configs[]` entries. */
export type RoutingConfig =
  | ClassicAPIConfig
  | UniswapXConfig
  | UniswapXv2Config
  | UniswapXv3Config
  | UniswapXPriorityOrdersConfig
  | BridgeConfig
  | LimitOrderConfig
  | WrapConfig
  | UnwrapConfig

export function isUniswapXConfig(config: RoutingConfig | undefined): config is UniswapXConfig {
  return config !== undefined && config.routingType === 'DUTCH_LIMIT'
}

export function isUniswapXv2Config(config: RoutingConfig | undefined): config is UniswapXv2Config {
  return config !== undefined && config.routingType === 'DUTCH_V2'
}

export function isUniswapXv3Config(config: RoutingConfig | undefined): config is UniswapXv3Config {
  return config !== undefined && config.routingType === 'DUTCH_V3'
}

export function isUniswapXPriorityOrdersConfig(
  config: RoutingConfig | undefined,
): config is UniswapXPriorityOrdersConfig {
  return config !== undefined && config.routingType === 'PRIORITY'
}

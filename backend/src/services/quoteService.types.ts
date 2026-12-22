/**
 * Quote Service Types
 *
 * Type definitions for Unified Routing API quote service
 * Separated from quoteService.ts for better code organization
 */

// ============================================================================
// 基础类型定义
// ============================================================================

/**
 * 配置类型定义 - 完全匹配前端配置
 * Config types should match URA config schemas https://github.com/Uniswap/backend/blob/main/packages/services/unified-routing-api/lib/util/validator.ts
 */

/**
 * Classic API 配置
 */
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

/**
 * UniswapX Config (DUTCH_LIMIT / DUTCH_V1)
 */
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

/**
 * UniswapX V2 Config
 */
export interface UniswapXv2Config {
  routingType: 'DUTCH_V2'
  swapper?: string
  deadlineBufferSecs?: number
  useSyntheticQuotes?: boolean
  slippageTolerance?: string
}

/**
 * UniswapX V3 Config
 */
export interface UniswapXv3Config {
  routingType: 'DUTCH_V3'
  swapper?: string
  deadlineBufferSecs?: number
  useSyntheticQuotes?: boolean
  slippageTolerance?: string
}

/**
 * UniswapX Priority Orders Config
 */
export interface UniswapXPriorityOrdersConfig {
  routingType: 'PRIORITY'
  swapper?: string
  mpsPerPriorityFeeWei?: number
  baselinePriorityFeeWei?: number
  startTimeBufferSecs?: number
  deadlineBufferSecs?: number
}

/**
 * Bridge Config
 */
export interface BridgeConfig {
  routingType: 'BRIDGE'
  swapper?: string
  recipient?: string
  [key: string]: unknown // 允许其他桥接相关配置
}

/**
 * Limit Order Config
 */
export interface LimitOrderConfig {
  routingType: 'LIMIT_ORDER'
  swapper?: string
  recipient?: string
  [key: string]: unknown // 允许其他限价单相关配置
}

/**
 * Wrap Config
 */
export interface WrapConfig {
  routingType: 'WRAP'
  swapper?: string
  recipient?: string
  [key: string]: unknown // 允许其他包装相关配置
}

/**
 * Unwrap Config
 */
export interface UnwrapConfig {
  routingType: 'UNWRAP'
  swapper?: string
  recipient?: string
  [key: string]: unknown // 允许其他解包相关配置
}

/**
 * 路由类型字面量联合类型
 */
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

/**
 * 路由配置联合类型 - 完全匹配前端的 RoutingConfig
 */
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

/**
 * 类型守卫函数 - 检查配置是否为 UniswapXConfig
 */
export function isUniswapXConfig(config: RoutingConfig | undefined): config is UniswapXConfig {
  return config !== undefined && config.routingType === 'DUTCH_LIMIT'
}

/**
 * 类型守卫函数 - 检查配置是否为 UniswapXv2Config
 */
export function isUniswapXv2Config(config: RoutingConfig | undefined): config is UniswapXv2Config {
  return config !== undefined && config.routingType === 'DUTCH_V2'
}

/**
 * 类型守卫函数 - 检查配置是否为 UniswapXv3Config
 */
export function isUniswapXv3Config(config: RoutingConfig | undefined): config is UniswapXv3Config {
  return config !== undefined && config.routingType === 'DUTCH_V3'
}

/**
 * 类型守卫函数 - 检查配置是否为 UniswapXPriorityOrdersConfig
 */
export function isUniswapXPriorityOrdersConfig(
  config: RoutingConfig | undefined
): config is UniswapXPriorityOrdersConfig {
  return config !== undefined && config.routingType === 'PRIORITY'
}

/** Matches apps/web `QuoteIntent` / Unified Routing API `intent` field. */
export type UnifiedQuoteIntent = 'quote' | 'pricing' | 'limit_market_price'

export interface QuoteRequest {
  tokenIn: string
  tokenInChainId: number
  tokenOut: string
  tokenOutChainId: number
  amount: string
  type: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  /** 可选：Classic GET /api/quote 等传入时覆盖链上 gas price（wei），与 routing-api E2E `gasPriceWei` 对齐 */
  gasPriceWei?: string
  /**
   * Routing API GET 调试：与 Lambda 一致仅在 `unicornSecret === process.env.UNICORN_SECRET` 时并入 AlphaRouterConfig
   *（如 `useCachedRoutes`）。
   */
  debugRoutingConfig?: string
  unicornSecret?: string
  /** Classic GET query：与 routing-api `slippageTolerance` 同形（如 `"5"` → 5%），用于构造 SOR Universal Router SwapOptions（影响 UR 版本与 route cache 门控） */
  classicSlippageTolerance?: string
  /** Classic GET：`deadline` 秒增量（与 `parseDeadline` 一致：now + seconds） */
  classicDeadline?: string
  classicRecipient?: string
  /**
   * - `limit_market_price`: limit UI reference pricing. `generateQuote` logs dedicated lines; if any `configs[]`
   *   has `routingType: 'LIMIT_ORDER'` (same-chain), final routing aligns to the LIMIT_ORDER branch.
   *   Otherwise stays on CLASSIC/DUTCH_* (spot reference) — see quoteService.
   */
  intent?: UnifiedQuoteIntent
  configs: RoutingConfig[]
}

export interface TokenInfo {
  id: string
  symbol: string
  name: string
  decimals: number
  priceUSD?: string
}

/**
 * V3 池子内部结构（与子图/合约一致）。
 * 使用 token0/token1 表示池子实体的固定顺序（按地址排序），不表示交易方向。
 * Quote 对外只暴露 tokenIn/tokenOut；从池取某代币时需做 token0/token1 → tokenAddress 映射。
 */
export interface PoolInfo {
  id: string
  /** 池合约地址（42 字符），本地数据有 address 时填入，供链上刷新用 */
  poolAddress?: string
  token0: TokenInfo
  token1: TokenInfo
  feeTier: string
  liquidity: string
  sqrtPrice: string
  tick: string
  token0Price: string
  token1Price: string
  totalValueLockedUSD: string
}

/** v4 池子数据（与 v4-core PoolKey + 状态对应，用于路由与报价） */
export interface V4PoolInfo {
  poolId?: string
  currency0: string
  currency1: string
  fee: number
  tickSpacing: number
  hooks: string
  sqrtPriceX96?: string
  liquidity?: string
  tickCurrent?: string
  token0: TokenInfo
  token1: TokenInfo
}

/**
 * GraphQL 查询返回的 V3 池子数据结构。
 * 使用 token0/token1（池子/合约顺序），非交易方向。
 */
export interface V3PoolFromSubgraph {
  id: string
  token0: {
    id: string
    symbol: string
    name: string
    decimals: string
    priceUSD?: string
  }
  token1: {
    id: string
    symbol: string
    name: string
    decimals: string
    priceUSD?: string
  }
  feeTier: string
  liquidity: string
  sqrtPrice: string
  tick: string
  token0Price: string
  token1Price: string
  totalValueLockedUSD: string
}

/**
 * GraphQL 查询返回的 V2 池子数据结构。
 * 使用 token0/token1（池子/合约顺序），非交易方向。
 */
export interface V2PairFromSubgraph {
  id: string
  token0: {
    id: string
    symbol: string
    name: string
    decimals: string
  }
  token1: {
    id: string
    symbol: string
    name: string
    decimals: string
  }
  reserve0: string
  reserve1: string
  reserveUSD?: string
  totalSupply?: string
}

// ============================================================================
// 路由类型定义（对外 API 只暴露 tokenIn/tokenOut，表示交易方向）
// ============================================================================
// V2/V3 跳与嵌入 Token 与 `packages/trading-api-route-types` 及 Trading API 生成体共用一份定义。
// V4：与 OpenAPI / Routing API 一致，classic route 使用扁平 `FlatV4PoolInRoute`（`V4PoolInRoute` 别名）。
import type {
  FlatV4PoolInRoute,
  QuoteServiceV4PoolInRoute,
  TokenInRoute,
  V2PoolInRoute,
  V2Reserve,
  V3PoolInRoute,
  V4PoolKey,
} from '@uniswap/trading-api-route-types'

export type {
  FlatV4PoolInRoute,
  QuoteServiceV4PoolInRoute,
  TokenInRoute,
  V2PoolInRoute,
  V2Reserve,
  V3PoolInRoute,
  V4PoolKey,
}

/** 后端 classic 路由中的 v4 一跳（与 OpenAPI `V4PoolInRoute` 相同扁平形状）。 */
export type V4PoolInRoute = FlatV4PoolInRoute

// ============================================================================
// CLASSIC 报价类型定义
// ============================================================================

/** 与前端 ClassicInput 一致：input.token = tokenIn（请求的输入代币）, input.amount = tokenAmount。Quote API 只暴露 input/output，不暴露 token0/token1。 */
export interface ClassicInputData {
  token: string
  amount: string
}

/** 与前端 ClassicOutput 一致：output.token = tokenOut（请求的输出代币）, output.amount = tokenAmount, output.recipient 可选。 */
export interface ClassicOutputData {
  token: string
  amount: string
  recipient?: string
}

export interface ClassicMarketPriceTokenData {
  chainId: number
  address: string
  decimals: number
}

export interface ClassicMarketPriceData {
  baseToken: ClassicMarketPriceTokenData
  quoteToken: ClassicMarketPriceTokenData
  /** quote raw amount for 1 base token unit (10^baseDecimals). */
  pricePerBaseUnitRaw: string
}

/**
 * Internal classic quote from `generateQuote` / `buildClassicQuoteData` (routing + amounts + route hops).
 * **仅服务内部；HTTP 契约为 OpenAPI `ClassicQuote` — 使用 `toTradingApiClassicQuote` 映射，勿对响应 `as ClassicQuoteData`。**
 */
export interface ClassicQuoteData {
  requestId?: string
  quoteId?: string
  blockNumber: string
  amount: string
  amountDecimals: string
  quote: string
  quoteDecimals: string
  quoteGasAdjusted: string
  quoteGasAdjustedDecimals: string
  /**
   * Per-hop pools from the router/SOR. Token addresses follow **on-chain** pools: when the client
   * requests native currency, hops use **wrapped native** (e.g. WETH on Ethereum) in `tokenIn` /
   * `tokenOut`, not a separate “native-only” pool token. Web must align `Currency` (native) with
   * these endpoints when building `@uniswap/v3-sdk` `Route` — see `apps/web` `getTradeCurrencies` /
   * `alignNativeEndpointsWithClassicRoute` in `state/routing/utils.ts`.
   */
  route: Array<(V3PoolInRoute | V2PoolInRoute | V4PoolInRoute)[]>
  routeString: string
  gasUseEstimate?: string
  gasUseEstimateUSD?: string
  gasPriceWei?: string
  gasUseEstimateQuote?: string
  gasUseEstimateQuoteDecimals?: string
  /** 与 Routing API `QuoteResponse` 对齐：gas 以 gas 代币（多为链上 native）计的 raw / 人类可读小数 */
  gasUseEstimateGasToken?: string
  gasUseEstimateGasTokenDecimals?: string
  methodParameters?: { calldata: string; value: string; to?: string }
  /**
   * Optional service fee on output (Trading API / URA “portion” fields). Frontend maps these to
   * `SwapFeeInfo` in `apps/web/src/state/routing/utils.ts` (`getSwapFee`): `portionBips` → percent,
   * `portionAmount` → raw output amount string, `portionRecipient` → recipient. Same semantics as
   * `ClassicQuoteData` in `apps/web/src/state/routing/types.ts`.
   */
  portionBips?: number
  portionRecipient?: string
  portionAmount?: string
  portionAmountDecimals?: string
  quoteGasAndPortionAdjusted?: string
  quoteGasAndPortionAdjustedDecimals?: string
  midPriceFormatted?: string
  /** Canonical market price descriptor for downstream consumers (tokenIn -> tokenOut). */
  marketPrice?: ClassicMarketPriceData
  /** 与前端 ClassicQuote 对齐 */
  input?: ClassicInputData
  output?: ClassicOutputData
  swapper?: string
  chainId?: number
  slippage?: number
  tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  /** SOR `swapRoute.hitsCachedRoute`；GET `/api/quote` 映射为 Routing API `hitsCachedRoutes` */
  hitsCachedRoutes?: boolean
  gasFee?: string
  gasFeeUSD?: string
  gasFeeQuote?: string
  gasPrice?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
  txFailureReasons?: Array<{ reason?: string }>
  priceImpact?: number
  aggregatedOutputs?: Array<{ token?: string; amount?: string; recipient?: string }>
  /** 由 backend 默认填充；供前端调用 UniversalRouter.execute */
  universalRouter?: { commands: string; inputs: string[]; deadline: number; routerAddress?: string | null }
  /** 报价来源：v2/v3 用 SwapRouter02 或 UniversalRouter；v4 用 V4RouterWithNative.unlock */
  quoteSource?: 'v2' | 'v3' | 'v4'
  /** v4 专用：供前端调用 V4RouterWithNative.unlock(unlockData) 的 calldata 与 value */
  v4Router?: { calldata: string; value: string; routerAddress: string }
}

// ============================================================================
// DUTCH_V1 订单类型定义（基于 UniswapX SDK）
// ============================================================================

export interface DutchInputJSON {
  token: string
  startAmount: string
  endAmount: string
}

export interface DutchOutputJSON {
  token: string
  startAmount: string
  endAmount: string
  recipient: string
}

export interface DutchOrderInfoJSON {
  chainId: number
  permit2Address: string
  reactor: string
  swapper: string
  nonce: string
  deadline: number
  additionalValidationContract: string
  additionalValidationData: string
  decayStartTime: number
  decayEndTime: number
  exclusiveFiller: string
  exclusivityOverrideBps: string
  input: DutchInputJSON
  outputs: DutchOutputJSON[]
}

export interface DutchOrderQuoteData {
  orderInfo: DutchOrderInfoJSON
  quoteId?: string
  requestId?: string
  encodedOrder: string
  orderHash: string
  startTimeBufferSecs: number
  auctionPeriodSecs: number
  deadlineBufferSecs: number
  slippageTolerance: string
  permitData: {
    domain: {
      name: string
      chainId: number
      verifyingContract: string
    }
    types: Record<string, unknown>
    values: Record<string, unknown>
  }
  portionBips?: number
  portionAmount?: string
  portionRecipient?: string
}

// ============================================================================
// DUTCH_V2 订单类型定义
// ============================================================================

export interface V2DutchInputJSON {
  token: string
  startAmount: string
  endAmount: string
}

export interface V2DutchOutputJSON {
  token: string
  startAmount: string
  endAmount: string
  recipient: string
}

export interface UnsignedV2DutchOrderInfoJSON {
  chainId: number
  permit2Address: string
  reactor: string
  swapper: string
  nonce: string
  deadline: number
  additionalValidationContract: string
  additionalValidationData: string
  input: V2DutchInputJSON
  outputs: V2DutchOutputJSON[]
  cosigner: string
}

export interface DutchOrderV2QuoteData {
  orderInfo: UnsignedV2DutchOrderInfoJSON
  quoteId?: string
  requestId?: string
  encodedOrder: string
  orderHash: string
  deadlineBufferSecs: number
  slippageTolerance: string
  permitData: {
    domain: {
      name: string
      chainId: number
      verifyingContract: string
    }
    types: Record<string, unknown>
    values: Record<string, unknown>
  }
  portionBips?: number
  portionAmount?: string
  portionRecipient?: string
}

// ============================================================================
// DUTCH_V3 订单类型定义
// ============================================================================

export interface V3DutchInputJSON {
  startAmount: string
  maxAmount: string
  adjustmentPerGweiBaseFee: string
  curve: {
    relativeBlocks: number[]
    relativeAmounts: string[]
  }
}

export interface V3DutchOutputJSON {
  token: string
  startAmount: string
  minAmount: string
  adjustmentPerGweiBaseFee: string
  curve: {
    relativeBlocks: number[]
    relativeAmounts: string[]
  }
  recipient: string
}

export interface UnsignedV3DutchOrderInfoJSON {
  reactor: string
  swapper: string
  nonce: string
  deadline: number
  additionalValidationContract: string
  additionalValidationData: string
  input: V3DutchInputJSON
  outputs: V3DutchOutputJSON[]
  exclusiveFiller: string
  exclusivityOverrideBps: string
  permit2Signature: string
  startingBaseFee: string
}

export interface DutchOrderV3QuoteData {
  orderInfo: UnsignedV3DutchOrderInfoJSON
  encodedOrder: string
  quoteId?: string
  requestId?: string
  orderHash: string
  deadlineBufferSecs: number
  slippageTolerance: string
  permitData: {
    domain: {
      name: string
      chainId: number
      verifyingContract: string
    }
    types: Record<string, unknown>
    values: Record<string, unknown>
  }
  portionBips?: number
  portionAmount?: string
  portionRecipient?: string
  /** CLASSIC 路由的 gas 费用（USD），来自生成时所用的 classic 报价 */
  classicGasUseEstimateUSD?: string
}

// ============================================================================
// PRIORITY 订单类型定义
// ============================================================================

export interface PriorityInputJSON {
  token: string
  amount: string
  mpsPerPriorityFeeWei: string
}

export interface PriorityOutputJSON {
  token: string
  amount: string
  mpsPerPriorityFeeWei: string
  recipient: string
}

export interface UnsignedPriorityOrderInfoJSON {
  reactor: string
  swapper: string
  nonce: string
  deadline: number
  additionalValidationContract: string
  additionalValidationData: string
  input: PriorityInputJSON
  outputs: PriorityOutputJSON[]
  exclusiveFiller: string
  exclusivityOverrideBps: string
  permit2Signature: string
  mpsPerPriorityFeeWei: string
  baselinePriorityFeeWei: string
  auctionStartBlock: string
}

export interface PriorityOrderQuoteData {
  orderInfo: UnsignedPriorityOrderInfoJSON
  startTimeBufferSecs: number // ignore for priority order
  deadlineBufferSecs: number // ignore for priority order
  amountInMpsPerPriorityFeeWei: number
  amountOutMpsPerPriorityFeeWei: number
  permitData: {
    domain: {
      name: string
      chainId: number
      verifyingContract: string
    }
    types: Record<string, unknown>
    values: Record<string, unknown>
  }
  quoteId: string
  requestId: string
  encodedOrder: string
  orderHash: string
  slippageTolerance: string
  portionBips?: number
  portionAmount?: string
  portionRecipient?: string
  /** CLASSIC 路由的 gas 费用（USD），来自生成时所用的 classic 报价 */
  classicGasUseEstimateUSD?: string
}

// ============================================================================
// 统一响应类型定义
// ============================================================================

/**
 * Local-first / dev telemetry: whether this quote skipped RPC-heavy steps (gas probe, on-chain pool refresh).
 * HTTP handlers may omit this in production unless explicitly enabled — see `QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS`.
 */
export interface LocalFirstShortcutsMeta {
  skippedGasProbe: boolean
  skippedOnChainRefresh: boolean
}

export interface URAQuoteResponse {
  routing: 'CLASSIC' | 'DUTCH_LIMIT' | 'DUTCH_V2' | 'DUTCH_V3' | 'PRIORITY' | 'BRIDGE' | 'LIMIT_ORDER' | 'WRAP' | 'UNWRAP'
  quote: ClassicQuoteData | DutchOrderQuoteData | DutchOrderV2QuoteData | DutchOrderV3QuoteData | PriorityOrderQuoteData | BridgeQuoteData | WrapUnwrapQuoteData | LimitOrderQuoteData
  allQuotes: Array<URAQuoteResponse>
  /**
   * When `true`, any embedded classic `quote.route` uses **wrapped native** at pool endpoints when
   * the user requested native — same as {@link ClassicQuoteData.route}. Clients still map
   * Native ↔ Wrapped for SDK route construction; this flag documents the contract for tooling.
   */
  classicRouteEndpointsUseWrappedNative?: boolean
  /** Filled by `generateQuote` when parallel-fetch flags are computed; optional for older callers/tests. */
  localFirstShortcuts?: LocalFirstShortcutsMeta
}

// ============================================================================
// BRIDGE 报价类型定义
// ============================================================================

export interface BridgeQuoteData {
  quoteId?: string
  requestId?: string
  chainId: number
  destinationChainId: number
  swapper?: string
  input?: {
    token: string
    amount: string
    decimals: string
  }
  output?: {
    token: string
    amount: string
    decimals: string
    recipient?: string
  }
  tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  quoteTimestamp?: number
  gasPrice?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
  gasFee?: string
  gasUseEstimate?: string
  gasFeeUSD?: string
  portionBips?: number
  portionAmount?: string
  portionRecipient?: string
  estimatedFillTimeMs?: number
  exclusiveRelayer?: string
  exclusivityDeadline?: number
  fillDeadline?: number
}

// ============================================================================
// WRAP/UNWRAP 报价类型定义
// ============================================================================

export interface WrapUnwrapQuoteData {
  requestId?: string
  quoteId?: string
  swapper?: string
  input?: {
    token: string
    amount: string
    decimals: string
  }
  output?: {
    token: string
    amount: string
    decimals: string
  }
  chainId: number
  tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  quoteTimestamp?: number
  gasFee?: string
  gasFeeUSD?: string
  gasFeeQuote?: string
  gasUseEstimate?: string
  gasPrice?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
  isWrap?: boolean // true for WRAP, false for UNWRAP
  exclusivityDeadline?: number
  fillDeadline?: number
}

// ============================================================================
// LIMIT_ORDER 报价类型定义
// ============================================================================

export interface LimitOrderQuoteData {
  requestId?: string
  quoteId?: string
  chainId: number
  swapper?: string
  input?: {
    token: string
    amount: string
    decimals: string
  }
  output?: {
    token: string
    amount: string
    decimals: string
  }
  tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT'
  limitPrice: string // The limit price for the order
  /**
   * When set (e.g. limit_market_price anchor), reference price must use this exact ratio — same raw
   * amounts as nested CLASSIC `amount` / `quote` for EXACT_INPUT (inputRaw/outputRaw).
   */
  classicReferenceAmounts?: { inputRaw: string; outputRaw: string }
  /** 与嵌套 CLASSIC `midPriceFormatted` 一致（每 1 单位 input → output，toFixed(6)） */
  midPriceFormatted?: string
  /** 倒数同规则，供反转价格展示 */
  midPriceFormattedInverted?: string
  gasFee?: string
  gasFeeUSD?: string
  gasUseEstimate?: string
  gasPrice?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
  portionBips?: number
  portionAmount?: string
  portionRecipient?: string
}

// ============================================================================
// 通用工具类型
// ============================================================================

/**
 * 深度 partial（工厂 / 测试夹具）。叶子含 `null` 以便表达运行时畸形 JSON（如 `calldata: null`）。
 * 生产路径的业务类型请仍以精确类型为准。
 */
export type DeepPartial<T> = T extends (infer U)[]
  ? DeepPartial<U>[]
  : T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T | null


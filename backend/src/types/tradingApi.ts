/**
 * Trading API Type Definitions
 *
 * ⚠️  AUTO-GENERATED FILE - DO NOT EDIT MANUALLY
 *
 * This file re-exports types from the generated Trading API types in:
 * packages/uniswap/src/data/tradingApi/__generated__/models/
 *
 * To regenerate, run:
 *   yarn sync:trading-api-types
 *
 * Or after updating Trading API schema:
 *   cd packages/uniswap && yarn tradingapi:generate
 *   cd ../../backend && yarn sync:trading-api-types
 *
 * Note: Type-only imports are used for types (erased at compile time).
 * Enums are defined independently in this file to avoid runtime import issues.
 *
 * `ClassicQuote` is re-defined below so `route` uses `TradingApiRoutePool` from
 * `@uniswap/trading-api-route-types` (same as `ClassicQuoteData`), avoiding a duplicate
 * nominal identity when the generated model is resolved via the `uniswap` composite reference.
 */

// Type-only imports from generated Trading API types
import type { Maybe } from '../constants/chainAddresses.js'
import type { GetSwappableTokensResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/GetSwappableTokensResponse.js';
import type { TokenProject } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/TokenProject.js';
import type { TokenProjectLogo } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/TokenProjectLogo.js';
import type { RequestId } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/RequestId.js';
import type { Address } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/Address.js';
import type { isSpam } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/isSpam.js';
import type { tokenSymbol } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/tokenSymbol.js';
import type { ApprovalRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ApprovalRequest.js';
import type { CheckApprovalLPRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CheckApprovalLPRequest.js';
import type { ClaimLPFeesRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ClaimLPFeesRequest.js';
import type { ClaimLPRewardsRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ClaimLPRewardsRequest.js';
import type { CreateLPPositionRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateLPPositionRequest.js';
import type { CreateSendRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSendRequest.js';
import type { CreateSwap5792Request } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSwap5792Request.js';
import type { CreateSwap7702Request } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSwap7702Request.js';
import type { CreateSwapRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSwapRequest.js';
import type { DecreaseLPPositionRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DecreaseLPPositionRequest.js';
import type { IncreaseLPPositionRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/IncreaseLPPositionRequest.js';
import type { IndicativeQuoteRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/IndicativeQuoteRequest.js';
import type { LimitOrderQuoteRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/LimitOrderQuoteRequest.js';
import type { MigrateLPPositionRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/MigrateLPPositionRequest.js';
import type { OrderRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/OrderRequest.js';
import type { QuoteRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/QuoteRequest.js';
import type { WalletCheckDelegationRequestBody } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/WalletCheckDelegationRequestBody.js';
import type { WalletEncode7702RequestBody } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/WalletEncode7702RequestBody.js';
import type { ApprovalResponse as ApprovalResponseGenerated } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ApprovalResponse.js';
import type { CheckApprovalLPResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CheckApprovalLPResponse.js';
import type { ClaimLPFeesResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ClaimLPFeesResponse.js';
import type { ClaimLPRewardsResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ClaimLPRewardsResponse.js';
import type { CreateLPPositionResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateLPPositionResponse.js';
import type { CreateSendResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSendResponse.js';
import type { CreateSwap5792Response } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSwap5792Response.js';
import type { CreateSwap7702Response } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSwap7702Response.js';
import type { CreateSwapResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CreateSwapResponse.js';
import type { DecreaseLPPositionResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DecreaseLPPositionResponse.js';
import type { Encode7702ResponseBody } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/Encode7702ResponseBody.js';
import type { GetOrdersResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/GetOrdersResponse.js';
import type { UniswapXOrder } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/UniswapXOrder.js';
import type { DutchOrderInfo } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchOrderInfo.js';
import type { DutchOrderInfoV2 } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchOrderInfoV2.js';
import type { DutchOrderInfoV3 } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchOrderInfoV3.js';
import type { PriorityOrderInfo } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/PriorityOrderInfo.js';
import type { OrderInput } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/OrderInput.js';
import type { OrderOutput } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/OrderOutput.js';
import type { CosignerData } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/CosignerData.js';
import type { DutchInput } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchInput.js';
import type { DutchOutput } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchOutput.js';
import type { DutchInputV3 } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchInputV3.js';
import type { DutchOutputV3 } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchOutputV3.js';
import type { PriorityInput } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/PriorityInput.js';
import type { PriorityOutput } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/PriorityOutput.js';
import type { GetSwapsResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/GetSwapsResponse.js';
import type { IncreaseLPPositionResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/IncreaseLPPositionResponse.js';
import type { IndicativeQuoteResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/IndicativeQuoteResponse.js';
import type { LimitOrderQuoteResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/LimitOrderQuoteResponse.js';
import type { MigrateLPPositionResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/MigrateLPPositionResponse.js';
import type { OrderResponse } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/OrderResponse.js';
import type { QuoteResponse as QuoteResponseGenerated } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/QuoteResponse.js';
import type { WalletCheckDelegationResponseBody } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/WalletCheckDelegationResponseBody.js';
import type { TransactionRequest } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/TransactionRequest.js';
import type { IndicativeQuoteToken } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/IndicativeQuoteToken.js';
import type { DutchQuote } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchQuote.js';
import type { DelegationDetails } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DelegationDetails.js';
import type { ChainDelegationMap } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ChainDelegationMap.js';
import type { TransactionRequest5792 } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/TransactionRequest5792.js';
import { OrderStatus as BackendOrderStatus } from './tradingApi.js';
import type { TransactionHash } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/TransactionHash.js';
import type { gasFee } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/gasFee.js';
import type { gasFeeUSD } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/gasFeeUSD.js';
import type { ClassicQuote as ClassicQuoteGenerated } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/ClassicQuote.js';
import type { GasEstimate } from '../../../packages/uniswap/src/data/tradingApi/types.js';
import type { TradingApiRoutePool } from '@uniswap/trading-api-route-types';
import type { BridgeQuote } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/BridgeQuote.js';
import type { WrapUnwrapQuote } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/WrapUnwrapQuote.js';
import type { DutchQuoteV2 } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchQuoteV2.js';
import type { DutchQuoteV3 } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/DutchQuoteV3.js';
import type { PriorityQuote } from '../../../packages/uniswap/src/data/tradingApi/__generated__/models/PriorityQuote.js';

/**
 * OpenAPI `ClassicQuote` with `route` using the same hop types as `ClassicQuoteData` (via `@uniswap/trading-api-route-types`).
 * `gasEstimates` is declared explicitly so backend assignment stays valid even if local OpenAPI codegen is behind
 * `modifyTradingApiTypes` (which adds the field to the generated model).
 */
export type ClassicQuote = Omit<ClassicQuoteGenerated, 'route'> & {
  route?: Array<Array<TradingApiRoutePool>>
  gasEstimates?: GasEstimate[]
}

/**
 * OpenAPI `Quote` union with the same `ClassicQuote` branch as above (generated `Quote.ts` still embeds generated `ClassicQuote`).
 * Order matches `packages/uniswap/.../models/Quote.ts`.
 */
export type Quote =
  | DutchQuote
  | ClassicQuote
  | WrapUnwrapQuote
  | DutchQuoteV2
  | DutchQuoteV3
  | BridgeQuote
  | PriorityQuote

/** OpenAPI `QuoteResponse` with `quote` using backend `Quote` (unified classic branch). */
export type QuoteResponse = Omit<QuoteResponseGenerated, 'quote'> & { quote: Quote }

// Enum definitions (extracted from frontend, but defined independently in backend)
// This ensures backend can run without importing frontend TypeScript files
enum SafetyLevel {
    BLOCKED = 'BLOCKED',
    MEDIUM_WARNING = 'MEDIUM_WARNING',
    STRONG_WARNING = 'STRONG_WARNING',
    VERIFIED = 'VERIFIED',
}

/**
 * The unique ID of the blockchain. For a list of supported chains see the [FAQ](https://uniswap-docs.readme.io/reference/faqs).
 *
 * ⚠️ 注意：此枚举应该与前端生成的 ChainId 枚举保持一致
 * 前端生成的 ChainId 枚举在 packages/uniswap/src/data/tradingApi/__generated__/models/ChainId.ts
 *
 * Note: This enum should match the frontend-generated ChainId enum
 * Frontend-generated ChainId enum is in packages/uniswap/src/data/tradingApi/__generated__/models/ChainId.ts
 *
 * ✅ 与前端 packages/uniswap/.../__generated__/models/ChainId.ts 保持一致
 * Synced with frontend generated ChainId (include _143 Monad; _10143 legacy optional).
 */
enum ChainId {
    '_1' = 1,
    '_10' = 10,
    '_56' = 56,
    '_130' = 130,
    '_137' = 137,
    '_324' = 324,
    '_480' = 480,
    '_1868' = 1868,
    '_8453' = 8453,
    '_101' = 101,
    '_10143' = 10143,
    '_42161' = 42161,
    '_42220' = 42220,
    '_43114' = 43114,
    '_81457' = 81457,
    '_7777777' = 7777777,
    '_1301' = 1301,
    '_84532' = 84532,
    '_11155111' = 11155111,
    '_143' = 143,
    '_196' = 196,
    '_59144' = 59144,
    '_4326' = 4326,
    '_4217' = 4217,
}

/**
 * The routing for the proposed transaction.
 */
enum Routing {
    DUTCH_LIMIT = 'DUTCH_LIMIT',
    CLASSIC = 'CLASSIC',
    DUTCH_V2 = 'DUTCH_V2',
    DUTCH_V3 = 'DUTCH_V3',
    BRIDGE = 'BRIDGE',
    LIMIT_ORDER = 'LIMIT_ORDER',
    PRIORITY = 'PRIORITY',
    WRAP = 'WRAP',
    UNWRAP = 'UNWRAP',
}

export enum OrderStatus {
    OPEN = 'open',
    EXPIRED = 'expired',
    ERROR = 'error',
    CANCELLED = 'cancelled',
    FILLED = 'filled',
    UNVERIFIED = 'unverified',
    INSUFFICIENT_FUNDS = 'insufficient-funds',
    /** Order is pending cancellation - cancellation transaction has been submitted but not yet confirmed */
    PENDING_CANCELLATION = 'pending-cancellation',
}

export enum BackendOrderType {
  DUTCH_LIMIT = 'DUTCH_LIMIT',
  DUTCH = 'DUTCH',
  DUTCH_V2 = 'DUTCH_V2',
  DUTCH_V3 = 'DUTCH_V3',
  PRIORITY = 'PRIORITY',
}

export enum OrderType {
  DUTCH_LIMIT = 'DutchLimit',
  DUTCH = 'Dutch',
  DUTCH_V2 = 'Dutch_V2',
  DUTCH_V3 = 'Dutch_V3',
  PRIORITY = 'Priority',
}

export enum SwapStatus {
  PENDING = 'PENDING',
  SUCCESS = 'SUCCESS',
  NOT_FOUND = 'NOT_FOUND',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
}

/**
 * The handling of the `amount` field. `EXACT_INPUT` means the requester will send the specified `amount` of input tokens and get a quote with a variable quantity of output tokens. `EXACT_OUTPUT` means the requester will receive the specified `amount` of output tokens and get a quote with a variable quantity of input tokens.
 */
enum TradeType {
    EXACT_INPUT = 'EXACT_INPUT',
    EXACT_OUTPUT = 'EXACT_OUTPUT',
}

/**
 * Auto slippage strategy (OpenAPI `AutoSlippage`; canonical enum in `@uniswap/trading-api-route-types`).
 */
export { AutoSlippage } from '@uniswap/trading-api-route-types'

// Re-export all types
export type { GetSwappableTokensResponse };
export type { TokenProject };
export type { TokenProjectLogo };
export type { RequestId };
export type { Address };
export type { isSpam };
export type { tokenSymbol };
export type { ApprovalRequest };
export type { CheckApprovalLPRequest };
export type { ClaimLPFeesRequest };
export type { ClaimLPRewardsRequest };
export type { CreateLPPositionRequest };
export type { CreateSendRequest };
export type { CreateSwap5792Request };
export type { CreateSwap7702Request };
export type { CreateSwapRequest };
export type { DecreaseLPPositionRequest };
export type { IncreaseLPPositionRequest };
export type { IndicativeQuoteRequest };
export type { LimitOrderQuoteRequest };
export type { MigrateLPPositionRequest };
export type { OrderRequest };
export type { QuoteRequest };
export type { WalletCheckDelegationRequestBody };
export type { WalletEncode7702RequestBody };
export type ApprovalResponse = Omit<ApprovalResponseGenerated, 'approval' | 'cancel'> & {
  approval: TransactionRequest | null
  cancel: TransactionRequest | null
}
export type { CheckApprovalLPResponse };
export type { ClaimLPFeesResponse };
export type { ClaimLPRewardsResponse };
export type { CreateLPPositionResponse };
export type { CreateSendResponse };
export type { CreateSwap5792Response };
export type { CreateSwap7702Response };
export type { CreateSwapResponse };
export type { DecreaseLPPositionResponse };
export type { Encode7702ResponseBody };
export type { GetOrdersResponse };
export type { UniswapXOrder };
export type { DutchOrderInfo };
export type { DutchOrderInfoV2 };
export type { DutchOrderInfoV3 };
export type { PriorityOrderInfo };
export type { OrderInput };
export type { OrderOutput };
export type { CosignerData };
export type { DutchInput };
export type { DutchOutput };
export type { DutchInputV3 };
export type { DutchOutputV3 };
export type { PriorityInput };
export type { PriorityOutput };
export type { GetSwapsResponse };
export type { IncreaseLPPositionResponse };
export type { IndicativeQuoteResponse };
export type { LimitOrderQuoteResponse };
export type { MigrateLPPositionResponse };
export type { OrderResponse };
export type { WalletCheckDelegationResponseBody };
export type { TransactionRequest };
export type { IndicativeQuoteToken };
export type { DutchQuote };
export type { DelegationDetails };
export type { ChainDelegationMap };
export type { TransactionRequest5792 };
export type { TransactionHash };
export type { gasFee };
export type { gasFeeUSD };
export type { BridgeQuote };
export type { WrapUnwrapQuote };
export type { DutchQuoteV2 };
export type { DutchQuoteV3 };
export type { PriorityQuote };

/**
 * Backend-local extension for `/v1/quote` response.
 * Keeps generated `QuoteResponse` untouched while exposing backward-compatible
 * classic market price fields added by backend runtime.
 */
export type MarketPriceTokenDescriptor = {
  chainId: number
  address: string
  decimals: number
}

export type MarketPriceDescriptor = {
  baseToken: MarketPriceTokenDescriptor
  quoteToken: MarketPriceTokenDescriptor
  /** quote raw amount for 1 base token unit (10^baseDecimals). */
  pricePerBaseUnitRaw: string
}

export type ExtendedQuoteResponse = QuoteResponse & {
  /** Legacy compatibility field for LIMIT UI consumers. */
  marketPricePerBaseUnitQuoteRaw?: string
  /** Canonical market price descriptor (base/quote explicit). */
  marketPrice?: MarketPriceDescriptor
}

export { BackendOrderStatus };
export { SafetyLevel };
export { ChainId };
export { Routing };
export enum FrontendOrderType {
  DUTCH_LIMIT = 'DutchLimit',
  DUTCH = 'Dutch',
  DUTCH_V2 = 'Dutch_V2',
  DUTCH_V3 = 'Dutch_V3',
  PRIORITY = 'Priority',
}
export { OrderStatus as TradingApiOrderStatus };
export { TradeType };

/**
 * ChainId → native symbol for Swap Router / Trading API.
 * 与 chainAddresses NATIVE_CURRENCY_BY_CHAIN_ID 同步，确保 Celo/CELO、Solana/SOL、Monad/MON 等正确映射。
 * Matches frontend: apps/web/src/state/routing/utils.ts currencyAddressForSwapQuote
 * and packages/uniswap/src/constants/tokens.ts nativeOnChain.
 */
const CHAIN_ID_TO_NATIVE_SWAP_SYMBOL: Record<ChainId, string> = {
  [ChainId._1]: 'ETH',
  [ChainId._10]: 'ETH',
  [ChainId._56]: 'BNB',
  [ChainId._130]: 'ETH',
  [ChainId._137]: 'POL',
  [ChainId._324]: 'ETH',
  [ChainId._480]: 'ETH',
  [ChainId._1868]: 'ETH',
  [ChainId._8453]: 'ETH',
  [ChainId._101]: 'SOL',
  [ChainId._10143]: 'MON',
  [ChainId._143]: 'MON',
  [ChainId._42161]: 'ETH',
  [ChainId._42220]: 'CELO',
  [ChainId._43114]: 'AVAX',
  [ChainId._81457]: 'ETH',
  [ChainId._7777777]: 'ETH',
  [ChainId._1301]: 'ETH',
  [ChainId._84532]: 'ETH',
  [ChainId._11155111]: 'ETH',
  [ChainId._196]: 'ETH',
  [ChainId._59144]: 'ETH',
  [ChainId._4326]: 'ETH',
  [ChainId._4217]: 'ETH',
};

/** All native symbols the Swap Router API accepts (unique values from CHAIN_ID_TO_NATIVE_SWAP_SYMBOL). Matches frontend SwapRouterNativeAssets. */
export const SwapRouterNativeAssetsSymbols: readonly string[] = [
  ...new Set(Object.values(CHAIN_ID_TO_NATIVE_SWAP_SYMBOL)),
];

/** 与前端一致：仅精确匹配上述符号，不做大小写转换 */
export function isNativeAssetSymbol(symbol: Maybe<string>): boolean {
  if (!symbol) {return false;}
  return SwapRouterNativeAssetsSymbols.includes(symbol);
}

/** Native symbol for a given chain id (Trading API ChainId enum or numeric). */
export function getNativeSymbolForChainId(chainId: ChainId | number): string {
  return CHAIN_ID_TO_NATIVE_SWAP_SYMBOL[chainId as ChainId]
}

// Helper type for a single swappable token
export type SwappableToken = GetSwappableTokensResponse['tokens'][number];

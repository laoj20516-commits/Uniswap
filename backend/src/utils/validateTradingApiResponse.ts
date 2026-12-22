/**
 * Trading API Response Validation
 *
 * This module provides runtime validation for Trading API responses
 * to ensure they match the OpenAPI schema.
 */

import { z } from 'zod';
import { QuoteAmountSchema, QuoteChainIdSchema, QuoteSlippageToleranceSchema } from './quoteQueryParamsSchema.js';
import { getLogger } from './logger.js';
import { isNativeTokenAddress } from '../graphql/utils/validation.js';
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js';
import {
  BNB_CHAIN_ID,
  BNB_BRIDGED_WETH_ADDRESS,
  ETHEREUM_MAINNET_CHAIN_ID,
  getExpectedMainnetNativeSwappableChainOrder,
  loadSwappableTokensConfig,
} from '../routes/tradingApi/config/swappableTokensConfig.js';
import { POLYGON_CANONICAL_WETH_ADDRESS } from '../routes/tradingApi/config/officialCrossChainEthBridging.js';
import type {
  GetSwappableTokensResponse,
  QuoteRequest,
  QuoteResponse,
  CreateSwapRequest,
  CreateSwapResponse,
  OrderRequest,
  OrderResponse,
  ApprovalRequest,
  ApprovalResponse,
  CreateSendRequest,
  CreateSendResponse,
  IndicativeQuoteRequest,
  LimitOrderQuoteRequest,
  CheckApprovalLPRequest,
  CreateLPPositionRequest,
  IncreaseLPPositionRequest,
  DecreaseLPPositionRequest,
  ClaimLPFeesRequest,
  MigrateLPPositionRequest,
  ClaimLPRewardsRequest,
  WalletCheckDelegationRequestBody,
  WalletEncode7702RequestBody,
  CreateSwap5792Request,
  CreateSwap7702Request,
} from '../types/tradingApi.js';
import { isNativeAssetSymbol, SwapRouterNativeAssetsSymbols } from '../types/tradingApi.js';

// Zod schema for TokenProjectLogo
// 允许绝对 URL 和相对路径（如 /api/image-proxy?url=...）
const TokenProjectLogoSchema = z.object({
  url: z.string().refine(
    (val) => {
      // 允许绝对 URL（http:// 或 https://）
      if (val.startsWith('http://') || val.startsWith('https://')) {
        try {
          new URL(val);
          return true;
        } catch {
          return false;
        }
      }
      // 允许相对路径（以 / 开头）
      if (val.startsWith('/')) {
        return true;
      }
      return false;
    },
    { message: 'URL must be a valid absolute URL (http:// or https://) or a relative path starting with /' }
  ),
});

// Zod schema for SafetyLevel enum
const SafetyLevelSchema = z.enum(['BLOCKED', 'MEDIUM_WARNING', 'STRONG_WARNING', 'VERIFIED']);

// Zod schema for TokenProject
const TokenProjectSchema = z.object({
  logo: TokenProjectLogoSchema.nullable(),
  safetyLevel: SafetyLevelSchema,
  isSpam: z.boolean(),
});

/**
 * Validates address format: standard 40-char hex, native token address, or native asset symbol.
 * Uses types/tradingApi.js (CHAIN_ID_TO_NATIVE_SWAP_SYMBOL / SwapRouterNativeAssetsSymbols / isNativeAssetSymbol); isNativeTokenAddress from graphql/utils/validation.
 */
function isValidAddressFormat(val: string): boolean {
  if (/^0x[a-fA-F0-9]{40}$/.test(val)) {return true;}
  if (isNativeTokenAddress(val)) {return true;}
  if (isNativeAssetSymbol(val)) {return true;}
  return false;
}

// Zod schema for a single SwappableToken
// Allow standard 40-character hex addresses and native token addresses
// Note: chainId 143 is Monad mainnet (UniverseChainId.Monad / Chain.Monad)
const SwappableTokenSchema = z.object({
  address: z.string().refine(
    isValidAddressFormat,
    { message: `Invalid native currency format. Must be a 40-character hex address or native currency symbol (${SwapRouterNativeAssetsSymbols.join(', ')})` }
  ),
  chainId: z.number().int().positive(),
  name: z.string().min(1),
  symbol: z.string().min(1),
  decimals: z.number().int().min(0).max(255),
  project: TokenProjectSchema,
  isSpam: z.boolean().optional(),
});

/**
 * GET/POST /v1/swappable_tokens 请求参数（在 routes/tradingApi/index.ts 中解析，此处仅校验响应）：
 * 与前端 SwappableTokensParams 一致：必填 tokenIn、tokenInChainId。
 */
// Zod schema for GetSwappableTokensResponse
const GetSwappableTokensResponseSchema = z.object({
  requestId: z.string().min(1),
  tokens: z.array(SwappableTokenSchema),
});

/**
 * Native asset symbols used by Uniswap Routing API
 *
 * These symbols are special strings that represent native currencies in the Uniswap Routing API.
 * According to frontend code (apps/web/src/state/routing/types.ts):
 * - All chains except BNB Chain and Polygon have "ETH" as native currency symbol
 * - Polygon uses "MATIC"
 * - BNB Chain uses "BNB"
 * - Avalanche uses "AVAX"
 * - Monad uses "MON"
 *
 * This matches the SwapRouterNativeAssets enum in the frontend:
 * ```typescript
 * export enum SwapRouterNativeAssets {
 *   MATIC = 'MATIC',
 *   BNB = 'BNB',
 *   AVAX = 'AVAX',
 *   ETH = 'ETH',
 *   MON = 'MON',
 * }
 * ```
 *
 * ✅ 与前端一致：使用 types/tradingApi 的 CHAIN_ID_TO_NATIVE_SWAP_SYMBOL / SwapRouterNativeAssetsSymbols（由 ChainId 推导）
 */

// Common schemas
// Allow standard addresses, native token addresses, and native asset symbols (from types/tradingApi)
const AddressSchema = z.string().refine(
  isValidAddressFormat,
  {
    message: `Invalid address format. Must be a 40-character hex address, native token address, or native asset symbol (${SwapRouterNativeAssetsSymbols.join(', ')})`
  }
);
// ChainId schema — includes Monad mainnet (143) and other Universe / Trading API chain IDs
const ChainIdSchema = z.number().int().positive();
const TokenAmountSchema = z.string().regex(/^[0-9]+$/, 'Token amount must be a non-negative integer string');
const TradeTypeSchema = z.enum(['EXACT_INPUT', 'EXACT_OUTPUT']);
const UrgencySchema = z.enum(['normal', 'fast', 'urgent']).optional();
// ProtocolItems: matches OpenAPI ProtocolItems enum (V2, V3, V4, UNISWAPX, UNISWAPX_V2, UNISWAPX_V3)
const ProtocolItemsSchema = z.enum(['V2', 'V3', 'V4', 'UNISWAPX', 'UNISWAPX_V2', 'UNISWAPX_V3']);

// Request schemas (quote params aligned with Uniswap routing-api quote-schema.ts + injector-sor SUPPORTED_CHAINS)
const QuoteRequestSchema = z.object({
  type: TradeTypeSchema,
  amount: QuoteAmountSchema,
  tokenInChainId: QuoteChainIdSchema,
  tokenOutChainId: QuoteChainIdSchema,
  tokenIn: AddressSchema,
  tokenOut: AddressSchema,
  swapper: AddressSchema.optional(), // Optional: user may not be connected to wallet
  slippageTolerance: QuoteSlippageToleranceSchema.optional(),
  autoSlippage: z.enum(['DEFAULT']).optional(),
  routingPreference: z.enum(['BEST_PRICE', 'FASTEST', 'CLASSIC', 'UNISWAPX', 'BEST_PRICE_V2', 'UNISWAPX_V2', 'V3_ONLY', 'V2_ONLY']).optional(),
  protocols: z.array(z.enum(['V2', 'V3', 'V4', 'UNISWAPX', 'UNISWAPX_V2', 'UNISWAPX_V3'])).optional(),
  urgency: UrgencySchema,
  generatePermitAsTransaction: z.boolean().optional(),
  permitAmount: z.enum(['FULL', 'EXACT']).optional(),
  hooksOptions: z.enum(['V4_HOOKS_INCLUSIVE', 'V4_HOOKS_ONLY', 'V4_NO_HOOKS']).optional(),
  spreadOptimization: z.enum(['EXECUTION', 'PRICE']).optional(),
  /** Fork extension: matches `packages/uniswap` OpenAPI `QuoteRequest.isUSDQuote` (USD-denominated reference quote). */
  isUSDQuote: z.boolean().optional(),
}).refine(
  (data) => !(data.slippageTolerance !== undefined && data.autoSlippage !== undefined),
  { message: 'slippageTolerance and autoSlippage cannot both be defined' }
);

const ApprovalRequestSchema = z.object({
  walletAddress: AddressSchema,
  token: AddressSchema,
  amount: TokenAmountSchema,
  chainId: ChainIdSchema,
  urgency: UrgencySchema,
  includeGasInfo: z.boolean().optional(),
  tokenOut: AddressSchema.optional(),
  tokenOutChainId: ChainIdSchema.optional(),
});

const CreateSendRequestSchema = z.object({
  sender: AddressSchema,
  recipient: AddressSchema,
  token: AddressSchema,
  amount: TokenAmountSchema,
  chainId: ChainIdSchema,
  urgency: UrgencySchema,
});

const CreateSwapRequestSchema = z.object({
  quote: z.any().refine((v) => v != null && typeof v === 'object', { message: 'quote is required' }),
  signature: z.string().optional(),
  includeGasInfo: z.boolean().optional(),
  refreshGasPrice: z.boolean().optional(),
  simulateTransaction: z.boolean().optional(),
  permitData: z.any().optional(),
  safetyMode: z.enum(['SAFE']).optional(),
  deadline: z.number().optional(),
  urgency: UrgencySchema,
});

const OrderRequestSchema = z.object({
  signature: z.string().min(1),
  quote: z.any(), // Complex union type
  routing: z.enum(['DUTCH_LIMIT', 'CLASSIC', 'DUTCH_V2', 'DUTCH_V3', 'BRIDGE', 'LIMIT_ORDER', 'PRIORITY', 'WRAP', 'UNWRAP']),
});

// IndicativeQuoteRequest: same shape as QuoteRequest but only core fields
const IndicativeQuoteRequestSchema = z.object({
  type: TradeTypeSchema,
  amount: TokenAmountSchema,
  tokenInChainId: ChainIdSchema,
  tokenOutChainId: ChainIdSchema,
  tokenIn: AddressSchema,
  tokenOut: AddressSchema,
});

// LimitOrderQuoteRequest
const LimitOrderQuoteRequestSchema = z.object({
  swapper: AddressSchema,
  limitPrice: z.string().optional(),
  amount: TokenAmountSchema,
  orderDeadline: z.number().optional(),
  type: TradeTypeSchema,
  tokenIn: AddressSchema,
  tokenOut: AddressSchema,
  tokenInChainId: ChainIdSchema,
  tokenOutChainId: ChainIdSchema,
});

// CheckApprovalLPRequest: all optional per OpenAPI
const CheckApprovalLPRequestSchema = z.object({
  protocol: ProtocolItemsSchema.optional(),
  token0: AddressSchema.optional(),
  token1: AddressSchema.optional(),
  positionToken: z.string().optional(),
  chainId: ChainIdSchema.optional(),
  walletAddress: AddressSchema.optional(),
  amount0: TokenAmountSchema.optional(),
  amount1: TokenAmountSchema.optional(),
  generatePermitAsTransaction: z.boolean().optional(),
  positionAmount: TokenAmountSchema.optional(),
  simulateTransaction: z.boolean().optional(),
});

// LP request schemas: top-level shape with nested as z.any() to match OpenAPI
// chainId 必填，与前端请求体一致，无后端默认值（与 swappable_tokens/swaps 约定一致）
const CreateLPPositionRequestSchema = z.object({
  protocol: ProtocolItemsSchema.optional(),
  position: z.any().optional(),
  walletAddress: AddressSchema.optional(),
  chainId: ChainIdSchema,
  initialPrice: z.string().optional(),
  poolLiquidity: z.any().optional(),
  currentTick: z.any().optional(),
  sqrtRatioX96: z.any().optional(),
  amount0: TokenAmountSchema.optional(),
  amount1: TokenAmountSchema.optional(),
  independentAmount: TokenAmountSchema.optional(),
  independentToken: z.any().optional(),
  initialDependentAmount: TokenAmountSchema.optional(),
  defaultDependentAmount: TokenAmountSchema.optional(),
  slippageTolerance: z.number().optional(),
  deadline: z.number().optional(),
  signature: z.string().optional(),
  batchPermitData: z.any().optional(),
  simulateTransaction: z.boolean().optional(),
});

const IncreaseLPPositionRequestSchema = z.object({
  protocol: ProtocolItemsSchema.optional(),
  tokenId: z.number().optional(),
  position: z.any().optional(),
  poolLiquidity: z.any().optional(),
  currentTick: z.any().optional(),
  sqrtRatioX96: z.any().optional(),
  walletAddress: AddressSchema.optional(),
  chainId: ChainIdSchema,
  amount0: TokenAmountSchema.optional(),
  amount1: TokenAmountSchema.optional(),
  independentAmount: TokenAmountSchema.optional(),
  independentToken: z.any().optional(),
  defaultDependentAmount: TokenAmountSchema.optional(),
  slippageTolerance: z.number().optional(),
  deadline: z.number().optional(),
  signature: z.string().optional(),
  batchPermitData: z.any().optional(),
  simulateTransaction: z.boolean().optional(),
});

const DecreaseLPPositionRequestSchema = z.object({
  protocol: ProtocolItemsSchema.optional(),
  tokenId: z.number().optional(),
  position: z.any().optional(),
  walletAddress: AddressSchema.optional(),
  chainId: ChainIdSchema,
  liquidityPercentageToDecrease: z.number().optional(),
  liquidity0: z.string().optional(),
  liquidity1: z.string().optional(),
  slippageTolerance: z.number().optional(),
  poolLiquidity: z.any().optional(),
  currentTick: z.any().optional(),
  sqrtRatioX96: z.any().optional(),
  positionLiquidity: z.string().optional(),
  expectedTokenOwed0RawAmount: z.string().optional(),
  expectedTokenOwed1RawAmount: z.string().optional(),
  collectAsWETH: z.boolean().optional(),
  deadline: z.number().optional(),
  simulateTransaction: z.boolean().optional(),
});

const ClaimLPFeesRequestSchema = z.object({
  protocol: ProtocolItemsSchema.optional(),
  tokenId: z.number().optional(),
  position: z.any().optional(),
  walletAddress: AddressSchema.optional(),
  chainId: ChainIdSchema,
  expectedTokenOwed0RawAmount: z.string().optional(),
  expectedTokenOwed1RawAmount: z.string().optional(),
  collectAsWETH: z.boolean().optional(),
  simulateTransaction: z.boolean().optional(),
});

const MigrateLPPositionRequestSchema = z.object({
  tokenId: z.number().int().positive(),
  walletAddress: AddressSchema,
  chainId: ChainIdSchema,
  inputProtocol: ProtocolItemsSchema,
  inputPosition: z.any(),
  inputPoolLiquidity: z.any(),
  inputCurrentTick: z.any(),
  inputSqrtRatioX96: z.any(),
  inputPositionLiquidity: z.any(),
  signature: z.string().optional(),
  amount0: TokenAmountSchema,
  amount1: TokenAmountSchema,
  outputProtocol: ProtocolItemsSchema,
  outputPosition: z.any(),
  initialPrice: z.string().optional(),
  outputPoolLiquidity: z.any().optional(),
  outputCurrentTick: z.any().optional(),
  outputSqrtRatioX96: z.any().optional(),
  expectedTokenOwed0RawAmount: z.string(),
  expectedTokenOwed1RawAmount: z.string(),
  slippageTolerance: z.number().optional(),
  deadline: z.number().optional(),
  signatureDeadline: z.number().optional(),
  simulateTransaction: z.boolean().optional(),
});

const ClaimLPRewardsRequestSchema = z.object({
  walletAddress: AddressSchema.optional(),
  chainId: ChainIdSchema,
  tokens: z.array(AddressSchema).optional(),
  distributor: z.any().optional(),
  simulateTransaction: z.boolean().optional(),
});

const WalletCheckDelegationRequestBodySchema = z.object({
  walletAddresses: z.array(AddressSchema).optional(),
  chainIds: z.array(ChainIdSchema).min(1, 'chainIds is required and must be non-empty'),
});

const WalletEncode7702RequestBodySchema = z.object({
  calls: z.array(z.any()).min(1, 'calls is required and must be non-empty'),
  smartContractDelegationAddress: AddressSchema,
  walletAddress: AddressSchema,
});

/** /v1/screen 请求体：与其它 Trading API 接口统一使用 parseRequestBody */
const ScreenRequestSchema = z.object({
  address: z.string().min(1, 'address is required and cannot be empty'),
});
export type ScreenRequest = z.infer<typeof ScreenRequestSchema>;

const CreateSwap5792RequestSchema = z.object({
  quote: z.any().refine((v) => v != null && typeof v === 'object', { message: 'quote is required' }),
  permitData: z.any().optional(),
  deadline: z.number().optional(),
  urgency: UrgencySchema,
});

const CreateSwap7702RequestSchema = z.object({
  quote: z.any().refine((v) => v != null && typeof v === 'object', { message: 'quote is required' }),
  permitData: z.any().optional(),
  smartContractDelegationAddress: AddressSchema.optional(),
  includeGasInfo: z.boolean().optional(),
  deadline: z.number().optional(),
  urgency: UrgencySchema.optional(),
  simulateTransaction: z.boolean().optional(),
});

// Response schemas
const QuoteResponseSchema = z.object({
  requestId: z.string().min(1),
  quote: z.any(), // Complex union type
  routing: z.enum(['DUTCH_LIMIT', 'CLASSIC', 'DUTCH_V2', 'DUTCH_V3', 'BRIDGE', 'LIMIT_ORDER', 'PRIORITY', 'WRAP', 'UNWRAP']),
  permitData: z.any().nullable(),
  permitTransaction: z.any().optional(),
  permitGasFee: z.string().optional(),
  /** For CLASSIC quotes: quote amount (raw) for 1 base unit, so limit order UI can show "1 base = X quote" without frontend quoting 1 wei. */
  marketPricePerBaseUnitQuoteRaw: z.string().optional(),
  /** Canonical market price descriptor for LIMIT/UI consumers. */
  marketPrice: z.object({
    baseToken: z.object({
      chainId: z.number(),
      address: z.string().min(1),
      decimals: z.number(),
    }),
    quoteToken: z.object({
      chainId: z.number(),
      address: z.string().min(1),
      decimals: z.number(),
    }),
    pricePerBaseUnitRaw: z.string(),
  }).optional(),
  /** Dev/test/local diagnostics; omitted in production HTTP unless QUOTE_EXPOSE_LOCAL_FIRST_SHORTCUTS */
  localFirstShortcuts: z
    .object({
      skippedGasProbe: z.boolean(),
      skippedOnChainRefresh: z.boolean(),
    })
    .optional(),
});

const ApprovalResponseSchema = z.object({
  requestId: z.string().min(1),
  approval: z.any().nullable(), // TransactionRequest or null
  cancel: z.any().nullable(), // TransactionRequest or null
  gasFee: z.string().optional(),
  cancelGasFee: z.string().optional(),
});

const CreateSendResponseSchema = z.object({
  requestId: z.string().min(1),
  send: z.any(), // TransactionRequest
  gasFee: z.string().optional(),
  gasFeeUSD: z.string().optional(),
});

const CreateSwapResponseSchema = z.object({
  requestId: z.string().min(1),
  swap: z.any(), // TransactionRequest
  gasFee: z.string().optional(),
});

const OrderResponseSchema = z.object({
  requestId: z.string().min(1),
  orderId: z.string().min(1),
  orderStatus: z.enum(['open', 'expired', 'error', 'cancelled', 'filled', 'unverified', 'insufficient-funds']),
});

// Minimal response schemas for types used in validateAndLogResponse (OpenAPI shape, nested as z.any())
const GetOrdersResponseSchema = z.object({
  requestId: z.string().min(1),
  orders: z.array(z.any()),
  cursor: z.string().optional(),
});

const GetSwapsResponseSchema = z.object({
  requestId: z.string().min(1),
  swaps: z.array(z.any()).optional(),
});

const IndicativeQuoteResponseSchema = z.object({
  requestId: z.string().min(1),
  input: z.any(),
  output: z.any(),
  type: z.enum(['EXACT_INPUT', 'EXACT_OUTPUT']),
});

const LimitOrderQuoteResponseSchema = z.object({
  requestId: z.string().min(1),
  quote: z.any(),
  routing: z.enum(['LIMIT_ORDER']),
  permitData: z.any(),
});

const CheckApprovalLPResponseSchema = z.object({
  requestId: z.string().optional(),
  token0Approval: z.any().optional(),
  token1Approval: z.any().optional(),
  token0Cancel: z.any().optional(),
  token1Cancel: z.any().optional(),
  positionTokenApproval: z.any().optional(),
  permitData: z.any().optional(),
  token0PermitTransaction: z.any().optional(),
  token1PermitTransaction: z.any().optional(),
  positionTokenPermitTransaction: z.any().optional(),
  gasFeeToken0Approval: z.any().optional(),
  gasFeeToken1Approval: z.any().optional(),
  gasFeePositionTokenApproval: z.any().optional(),
  gasFeeToken0Cancel: z.any().optional(),
  gasFeeToken1Cancel: z.any().optional(),
  gasFeeToken0Permit: z.any().optional(),
  gasFeeToken1Permit: z.any().optional(),
  gasFeePositionTokenPermit: z.any().optional(),
}).passthrough();

const LPPositionResponseBaseSchema = z.object({
  requestId: z.string().optional(),
  create: z.any().optional(),
  gasFee: z.any().optional(),
  dependentAmount: z.any().optional(),
  poolLiquidity: z.any().optional(),
  currentTick: z.any().optional(),
  sqrtRatioX96: z.any().optional(),
}).passthrough();

const Encode7702ResponseBodySchema = z.object({
  requestId: z.string().min(1),
  encoded: z.any(),
});

const WalletCheckDelegationResponseBodySchema = z.object({
  requestId: z.string().min(1),
  delegationDetails: z.record(z.string(), z.any()),
});

const CreateSwap5792ResponseSchema = z.object({
  requestId: z.string().min(1),
  from: z.string(),
  chainId: z.number(),
  calls: z.array(z.any()),
  gasFee: z.any().optional(),
});

const CreateSwap7702ResponseSchema = z.object({
  requestId: z.string().min(1),
  swap: z.any(),
  gasFee: z.any().optional(),
});

/**
 * POST /v1/screen 响应体：与 `trmService.TrmScreenResponse` / 路由 `res.json` 一致（仅 `block`）。
 * 使用 `.strict()` 防止误加字段破坏前端契约。
 */
const ScreenResponseSchema = z
  .object({
    block: z.boolean(),
  })
  .strict();

export type ScreenResponse = z.infer<typeof ScreenResponseSchema>;

/** GET /v1/bridging/chains：{ requestId, chains } */
const BridgingChainsResponseSchema = z.object({
  requestId: z.string().min(1),
  chains: z.array(z.unknown()),
});

export type BridgingChainsResponse = z.infer<typeof BridgingChainsResponseSchema>;

/** GET /v1/chains：{ chains }（与 getAllSupportedChainsInfo 列表同源） */
const ChainsListResponseSchema = z.object({
  chains: z.array(z.unknown()),
});

export type ChainsListResponse = z.infer<typeof ChainsListResponseSchema>;

/** GET /v1/chains/:chainId：{ chain }（单链 Partial<UniverseChainInfo> 镜像） */
const ChainByIdResponseSchema = z.object({
  chain: z.record(z.string(), z.any()),
});

export type ChainByIdResponse = z.infer<typeof ChainByIdResponseSchema>;

/**
 * Validates a GetSwappableTokensResponse against the OpenAPI schema.
 * Request params (tokenIn, tokenInChainId) are parsed in routes/tradingApi via parseSwappableTokensParams.
 * @param response The response object to validate
 * @returns The validated response if valid, throws an error if invalid
 */
export function validateGetSwappableTokensResponse(
  response: unknown
): GetSwappableTokensResponse {
  try {
    return GetSwappableTokensResponseSchema.parse(response) as GetSwappableTokensResponse;
  } catch (error) {
    if (error instanceof z.ZodError) {
      // ✅ 输出更详细的验证错误信息，包括每个token的详细信息
      const tokenErrors = error.issues.filter(issue => issue.path[0] === 'tokens')
      const otherErrors = error.issues.filter(issue => issue.path[0] !== 'tokens')

      getLogger().error('Response validation failed:', {
        totalIssues: error.issues.length,
        tokenErrors: tokenErrors.length,
        otherErrors: otherErrors.length,
        issues: error.issues.map(issue => ({
          path: issue.path.join('.'),
          message: issue.message,
          code: issue.code,
        })),
        // 只输出前3个token的详细信息，避免日志过长
        sampleTokens: Array.isArray((response as { tokens?: unknown[] })?.tokens)
          ? (response as { tokens: unknown[] }).tokens.slice(0, 3).map((token, index) => ({
              index,
              address: (token as { address?: unknown })?.address,
              chainId: (token as { chainId?: unknown })?.chainId,
              symbol: (token as { symbol?: unknown })?.symbol,
              hasProject: !!(token as { project?: unknown })?.project,
              projectLogo: (token as { project?: { logo?: unknown } })?.project?.logo,
              projectSafetyLevel: (token as { project?: { safetyLevel?: unknown } })?.project?.safetyLevel,
              projectIsSpam: (token as { project?: { isSpam?: unknown } })?.project?.isSpam,
            }))
          : 'not an array',
        fullResponse: JSON.stringify(response, null, 2),
      });
      throw new Error(`Invalid GetSwappableTokensResponse: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

const NATIVE_ADDR = NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase();

/**
 * Validates swappable tokens response ordering: chain order (config order) and native-first per chain.
 * Used for integration/data validation when tokenIn is native (e.g. bridging section).
 *
 * @param response Valid GetSwappableTokensResponse (assume already schema-validated)
 * @param expectedChainIds Chain priority order from config (e.g. loadSwappableTokensConfig().configuredSubgraphChainIds)
 * @returns { valid: true } or { valid: false, errors: string[] }
 */
/**
 * Dev/CI ordering check: mainnet native tokenIn uses official cross-network display order,
 * not configuredSubgraphChainIds (local_mappings / chainify order).
 */
export function validateSwappableTokensResponseOrdering(
  response: GetSwappableTokensResponse,
  options: { isNativeToken: boolean; tokenInChainId: number },
): { valid: true } | { valid: false; errors: string[] } {
  if (!options.isNativeToken) {
    return { valid: true }
  }
  const expectedChainIds =
    options.tokenInChainId === ETHEREUM_MAINNET_CHAIN_ID
      ? getExpectedMainnetNativeSwappableChainOrder()
      : Array.from(loadSwappableTokensConfig().configuredSubgraphChainIds)
  return validateSwappableTokensOrdering(response, expectedChainIds)
}

export function validateSwappableTokensOrdering(
  response: GetSwappableTokensResponse,
  expectedChainIds: readonly number[]
): { valid: true } | { valid: false; errors: string[] } {
  const errors: string[] = [];
  const tokens = response.tokens ?? [];
  if (tokens.length === 0) {return { valid: true };}

  // Actual order of chainIds as they appear in response (first occurrence)
  const actualOrder: number[] = [];
  const seen = new Set<number>();
  for (const t of tokens) {
    const c = Number(t.chainId);
    if (!seen.has(c)) {
      seen.add(c);
      actualOrder.push(c);
    }
  }

  // Expected order: only chains that appear in response, in config order
  const expectedOrder = expectedChainIds.filter((c) => seen.has(c));

  if (actualOrder.length !== expectedOrder.length || actualOrder.some((c, i) => c !== expectedOrder[i])) {
    errors.push(
      `Chain order mismatch: actual [${actualOrder.join(', ')}], expected (from config) [${expectedOrder.join(', ')}]`
    );
  }

  // Per-chain: first token of each chain should be native (or allowed bridged exception)
  const BNB_BRIDGED_WETH_LOWER = BNB_BRIDGED_WETH_ADDRESS.toLowerCase();
  const POLYGON_WETH_LOWER = POLYGON_CANONICAL_WETH_ADDRESS.toLowerCase();
  for (const chainId of actualOrder) {
    const chainTokens = tokens.filter((t) => Number(t.chainId) === chainId);
    const first = chainTokens[0];
    if (!first) {continue;}
    const addrLower = String(first.address).toLowerCase();
    if (addrLower === NATIVE_ADDR) {continue;}
    // BNB (56): when tokenIn is mainnet native, we return Binance-Peg WETH as first token for that chain (no native BNB in list)
    if (chainId === BNB_CHAIN_ID && addrLower === BNB_BRIDGED_WETH_LOWER) {continue;}
    // Polygon (137): official cross-network row uses canonical WETH, not native POL sentinel
    if (chainId === 137 && addrLower === POLYGON_WETH_LOWER) {continue;}
    errors.push(
      `Chain ${chainId}: first token should be native (address ${NATIVE_ADDRESS_FOR_TRADING_API}), got ${first.address} (${first.symbol})`
    );
  }

  if (errors.length > 0) {return { valid: false, errors };}
  return { valid: true };
}

/**
 * Validates a QuoteRequest against the OpenAPI schema
 * @param request The request object to validate
 * @returns The validated request if valid, throws an error if invalid
 */
export function validateQuoteRequest(
  request: unknown
): QuoteRequest {
  try {
    return QuoteRequestSchema.parse(request) as QuoteRequest;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Request validation failed:', {
        issues: error.issues,
        request: JSON.stringify(request, null, 2),
      });
      throw new Error(`Invalid QuoteRequest: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates a QuoteResponse against the OpenAPI schema
 * @param response The response object to validate
 * @returns The validated response if valid, throws an error if invalid
 */
export function validateQuoteResponse(
  response: unknown
): QuoteResponse {
  try {
    return QuoteResponseSchema.parse(response) as QuoteResponse;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Response validation failed:', {
        issues: error.issues,
        response: JSON.stringify(response, null, 2),
      });
      throw new Error(`Invalid QuoteResponse: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates a CreateSwapRequest against the OpenAPI schema
 * @param request The request object to validate
 * @returns The validated request if valid, throws an error if invalid
 */
export function validateCreateSwapRequest(
  request: unknown
): CreateSwapRequest {
  try {
    return CreateSwapRequestSchema.parse(request) as CreateSwapRequest;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Request validation failed:', {
        issues: error.issues,
        request: JSON.stringify(request, null, 2),
      });
      throw new Error(`Invalid CreateSwapRequest: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates a CreateSwapResponse against the OpenAPI schema
 * @param response The response object to validate
 * @returns The validated response if valid, throws an error if invalid
 */
export function validateCreateSwapResponse(
  response: unknown
): CreateSwapResponse {
  try {
    return CreateSwapResponseSchema.parse(response) as CreateSwapResponse;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Response validation failed:', {
        issues: error.issues,
        response: JSON.stringify(response, null, 2),
      });
      throw new Error(`Invalid CreateSwapResponse: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates an OrderRequest against the OpenAPI schema
 * @param request The request object to validate
 * @returns The validated request if valid, throws an error if invalid
 */
export function validateOrderRequest(
  request: unknown
): OrderRequest {
  try {
    return OrderRequestSchema.parse(request) as OrderRequest;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Request validation failed:', {
        issues: error.issues,
        request: JSON.stringify(request, null, 2),
      });
      throw new Error(`Invalid OrderRequest: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates an OrderResponse against the OpenAPI schema
 * @param response The response object to validate
 * @returns The validated response if valid, throws an error if invalid
 */
export function validateOrderResponse(
  response: unknown
): OrderResponse {
  try {
    return OrderResponseSchema.parse(response) as OrderResponse;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Response validation failed:', {
        issues: error.issues,
        response: JSON.stringify(response, null, 2),
      });
      throw new Error(`Invalid OrderResponse: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Safely validates a response and returns a result object
 * @param response The response object to validate
 * @returns An object with success flag and either the validated response or error
 */
export function safeValidateGetSwappableTokensResponse(response: unknown): {
  success: boolean;
  data?: GetSwappableTokensResponse;
  error?: string;
  issues?: Array<{ path: string; message: string; code: string }>;
} {
  try {
    const validated = validateGetSwappableTokensResponse(response);
    return { success: true, data: validated };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.message,
        issues: error.issues.map(issue => ({
          path: issue.path.join('.'),
          message: issue.message,
          code: issue.code,
        })),
      };
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates a QuoteRequest and returns a result object
 * @param request The request object to validate
 * @returns An object with success flag and either the validated request or error
 */
export function safeValidateQuoteRequest(request: unknown): {
  success: boolean;
  data?: QuoteRequest;
  error?: string;
} {
  try {
    const validated = validateQuoteRequest(request);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates a QuoteResponse and returns a result object
 * @param response The response object to validate
 * @returns An object with success flag and either the validated response or error
 */
export function safeValidateQuoteResponse(response: unknown): {
  success: boolean;
  data?: QuoteResponse;
  error?: string;
} {
  try {
    const validated = validateQuoteResponse(response);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates a CreateSwapRequest and returns a result object
 * @param request The request object to validate
 * @returns An object with success flag and either the validated request or error
 */
export function safeValidateCreateSwapRequest(request: unknown): {
  success: boolean;
  data?: CreateSwapRequest;
  error?: string;
} {
  try {
    const validated = validateCreateSwapRequest(request);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates a CreateSwapResponse and returns a result object
 * @param response The response object to validate
 * @returns An object with success flag and either the validated response or error
 */
export function safeValidateCreateSwapResponse(response: unknown): {
  success: boolean;
  data?: CreateSwapResponse;
  error?: string;
} {
  try {
    const validated = validateCreateSwapResponse(response);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates an OrderRequest and returns a result object
 * @param request The request object to validate
 * @returns An object with success flag and either the validated request or error
 */
export function safeValidateOrderRequest(request: unknown): {
  success: boolean;
  data?: OrderRequest;
  error?: string;
} {
  try {
    const validated = validateOrderRequest(request);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates an OrderResponse and returns a result object
 * @param response The response object to validate
 * @returns An object with success flag and either the validated response or error
 */
export function safeValidateOrderResponse(response: unknown): {
  success: boolean;
  data?: OrderResponse;
  error?: string;
} {
  try {
    const validated = validateOrderResponse(response);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates POST /v1/screen 响应（`{ block: boolean }`）。
 */
export function safeValidateScreenResponse(response: unknown): {
  success: boolean;
  data?: ScreenResponse;
  error?: string;
  issues?: Array<{ path: string; message: string; code?: string }>;
} {
  const result = ScreenResponseSchema.safeParse(response);
  if (!result.success) {
    return {
      success: false,
      error: `Invalid ScreenResponse: ${result.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ')}`,
      issues: result.error.issues.map((i) => ({
        path: i.path.length > 0 ? i.path.join('.') : 'root',
        message: i.message,
        code: i.code,
      })),
    };
  }
  return { success: true, data: result.data };
}

function issuesFromZodError(issues: z.ZodIssue[]): Array<{ path: string; message: string; code?: string }> {
  return issues.map((i) => ({
    path: i.path.length > 0 ? i.path.join('.') : 'root',
    message: i.message,
    code: i.code,
  }));
}

/** GET /v1/bridging/chains */
export function safeValidateBridgingChainsResponse(response: unknown): {
  success: boolean;
  data?: BridgingChainsResponse;
  error?: string;
  issues?: Array<{ path: string; message: string; code?: string }>;
} {
  const result = BridgingChainsResponseSchema.safeParse(response);
  if (!result.success) {
    return {
      success: false,
      error: `Invalid BridgingChainsResponse: ${result.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ')}`,
      issues: issuesFromZodError(result.error.issues),
    };
  }
  return { success: true, data: result.data };
}

/** GET /v1/chains */
export function safeValidateChainsListResponse(response: unknown): {
  success: boolean;
  data?: ChainsListResponse;
  error?: string;
  issues?: Array<{ path: string; message: string; code?: string }>;
} {
  const result = ChainsListResponseSchema.safeParse(response);
  if (!result.success) {
    return {
      success: false,
      error: `Invalid ChainsListResponse: ${result.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ')}`,
      issues: issuesFromZodError(result.error.issues),
    };
  }
  return { success: true, data: result.data };
}

/** GET /v1/chains/:chainId */
export function safeValidateChainByIdResponse(response: unknown): {
  success: boolean;
  data?: ChainByIdResponse;
  error?: string;
  issues?: Array<{ path: string; message: string; code?: string }>;
} {
  const result = ChainByIdResponseSchema.safeParse(response);
  if (!result.success) {
    return {
      success: false,
      error: `Invalid ChainByIdResponse: ${result.error.issues.map((e) => `${e.path.join('.')}: ${e.message}`).join('; ')}`,
      issues: issuesFromZodError(result.error.issues),
    };
  }
  return { success: true, data: result.data };
}

/**
 * Type guard to check if a value is a valid GetSwappableTokensResponse
 * @param value The value to check
 * @returns True if the value is a valid GetSwappableTokensResponse
 */
export function isValidGetSwappableTokensResponse(
  value: unknown
): value is GetSwappableTokensResponse {
  return GetSwappableTokensResponseSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid QuoteRequest
 * @param value The value to check
 * @returns True if the value is a valid QuoteRequest
 */
export function isValidQuoteRequest(
  value: unknown
): value is QuoteRequest {
  return QuoteRequestSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid QuoteResponse
 * @param value The value to check
 * @returns True if the value is a valid QuoteResponse
 */
export function isValidQuoteResponse(
  value: unknown
): value is QuoteResponse {
  return QuoteResponseSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid CreateSwapRequest
 * @param value The value to check
 * @returns True if the value is a valid CreateSwapRequest
 */
export function isValidCreateSwapRequest(
  value: unknown
): value is CreateSwapRequest {
  return CreateSwapRequestSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid CreateSwapResponse
 * @param value The value to check
 * @returns True if the value is a valid CreateSwapResponse
 */
export function isValidCreateSwapResponse(
  value: unknown
): value is CreateSwapResponse {
  return CreateSwapResponseSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid OrderRequest
 * @param value The value to check
 * @returns True if the value is a valid OrderRequest
 */
export function isValidOrderRequest(
  value: unknown
): value is OrderRequest {
  return OrderRequestSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid OrderResponse
 * @param value The value to check
 * @returns True if the value is a valid OrderResponse
 */
export function isValidOrderResponse(
  value: unknown
): value is OrderResponse {
  return OrderResponseSchema.safeParse(value).success;
}

/**
 * Validates an ApprovalRequest against the OpenAPI schema
 * @param request The request object to validate
 * @returns The validated request if valid, throws an error if invalid
 */
export function validateApprovalRequest(
  request: unknown
): ApprovalRequest {
  try {
    return ApprovalRequestSchema.parse(request) as ApprovalRequest;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Request validation failed:', {
        issues: error.issues,
        request: JSON.stringify(request, null, 2),
      });
      throw new Error(`Invalid ApprovalRequest: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates an ApprovalResponse against the OpenAPI schema
 * @param response The response object to validate
 * @returns The validated response if valid, throws an error if invalid
 */
export function validateApprovalResponse(
  response: unknown
): ApprovalResponse {
  try {
    return ApprovalResponseSchema.parse(response) as ApprovalResponse;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Response validation failed:', {
        issues: error.issues,
        response: JSON.stringify(response, null, 2),
      });
      throw new Error(`Invalid ApprovalResponse: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates a CreateSendRequest against the OpenAPI schema
 * @param request The request object to validate
 * @returns The validated request if valid, throws an error if invalid
 */
export function validateCreateSendRequest(
  request: unknown
): CreateSendRequest {
  try {
    return CreateSendRequestSchema.parse(request) as CreateSendRequest;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Request validation failed:', {
        issues: error.issues,
        request: JSON.stringify(request, null, 2),
      });
      throw new Error(`Invalid CreateSendRequest: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Validates a CreateSendResponse against the OpenAPI schema
 * @param response The response object to validate
 * @returns The validated response if valid, throws an error if invalid
 */
export function validateCreateSendResponse(
  response: unknown
): CreateSendResponse {
  try {
    return CreateSendResponseSchema.parse(response) as CreateSendResponse;
  } catch (error) {
    if (error instanceof z.ZodError) {
      getLogger().error('Response validation failed:', {
        issues: error.issues,
        response: JSON.stringify(response, null, 2),
      });
      throw new Error(`Invalid CreateSendResponse: ${error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`);
    }
    throw error;
  }
}

/**
 * Safely validates an ApprovalRequest and returns a result object
 * @param request The request object to validate
 * @returns An object with success flag and either the validated request or error
 */
export function safeValidateApprovalRequest(request: unknown): {
  success: boolean;
  data?: ApprovalRequest;
  error?: string;
} {
  try {
    const validated = validateApprovalRequest(request);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates an ApprovalResponse and returns a result object
 * @param response The response object to validate
 * @returns An object with success flag and either the validated response or error
 */
export function safeValidateApprovalResponse(response: unknown): {
  success: boolean;
  data?: ApprovalResponse;
  error?: string;
} {
  try {
    const validated = validateApprovalResponse(response);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates a CreateSendRequest and returns a result object
 * @param request The request object to validate
 * @returns An object with success flag and either the validated request or error
 */
export function safeValidateCreateSendRequest(request: unknown): {
  success: boolean;
  data?: CreateSendRequest;
  error?: string;
} {
  try {
    const validated = validateCreateSendRequest(request);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Safely validates a CreateSendResponse and returns a result object
 * @param response The response object to validate
 * @returns An object with success flag and either the validated response or error
 */
export function safeValidateCreateSendResponse(response: unknown): {
  success: boolean;
  data?: CreateSendResponse;
  error?: string;
} {
  try {
    const validated = validateCreateSendResponse(response);
    return { success: true, data: validated };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Type guard to check if a value is a valid ApprovalRequest
 * @param value The value to check
 * @returns True if the value is a valid ApprovalRequest
 */
export function isValidApprovalRequest(
  value: unknown
): value is ApprovalRequest {
  return ApprovalRequestSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid ApprovalResponse
 * @param value The value to check
 * @returns True if the value is a valid ApprovalResponse
 */
export function isValidApprovalResponse(
  value: unknown
): value is ApprovalResponse {
  return ApprovalResponseSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid CreateSendRequest
 * @param value The value to check
 * @returns True if the value is a valid CreateSendRequest
 */
export function isValidCreateSendRequest(
  value: unknown
): value is CreateSendRequest {
  return CreateSendRequestSchema.safeParse(value).success;
}

/**
 * Type guard to check if a value is a valid CreateSendResponse
 * @param value The value to check
 * @returns True if the value is a valid CreateSendResponse
 */
export function isValidCreateSendResponse(
  value: unknown
): value is CreateSendResponse {
  return CreateSendResponseSchema.safeParse(value).success;
}

/**
 * Generic validation helper that validates any response type
 * Currently supports basic validation for responses with requestId
 * @param response The response object to validate
 * @param responseType The type name for logging purposes
 * @returns Validation result
 */
export function validateResponse(response: unknown, responseType: string): {
  success: boolean;
  error?: string;
} {
  try {
    // Basic validation: check if response is an object
    if (typeof response !== 'object' || response === null) {
      return {
        success: false,
        error: `${responseType} must be an object`,
      };
    }

    // Check for requestId if it's a standard Trading API response
    const obj = response as Record<string, unknown>;
    if ('requestId' in obj) {
      if (typeof obj.requestId !== 'string' || obj.requestId.length === 0) {
        return {
          success: false,
          error: `${responseType}.requestId must be a non-empty string`,
        };
      }
    }

    // Type-specific validation
    if (responseType === 'GetSwappableTokensResponse') {
      const validation = safeValidateGetSwappableTokensResponse(response);
      if (!validation.success) {
        // ✅ 输出更详细的错误信息，包括具体的验证问题
        const tokens = Array.isArray((response as { tokens?: unknown[] })?.tokens)
          ? (response as { tokens: unknown[] }).tokens
          : []

        getLogger().error('GetSwappableTokensResponse validation failed:', {
          error: validation.error,
          issuesCount: validation.issues?.length || 0,
          issues: validation.issues || [],
          tokensCount: tokens.length,
          sampleTokens: tokens.slice(0, 5).map((token, index) => ({
            index,
            address: (token as { address?: unknown })?.address,
            chainId: (token as { chainId?: unknown })?.chainId,
            symbol: (token as { symbol?: unknown })?.symbol,
            name: (token as { name?: unknown })?.name,
            decimals: (token as { decimals?: unknown })?.decimals,
            hasProject: !!(token as { project?: unknown })?.project,
            projectLogo: (token as { project?: { logo?: unknown } })?.project?.logo,
            projectSafetyLevel: (token as { project?: { safetyLevel?: unknown } })?.project?.safetyLevel,
            projectIsSpam: (token as { project?: { isSpam?: unknown } })?.project?.isSpam,
            isSpam: (token as { isSpam?: unknown })?.isSpam,
          })),
          // 输出第一个失败的token的完整信息
          firstFailedToken: tokens.length > 0 ? tokens[0] : null,
        });
        return validation;
      }
    } else if (responseType === 'QuoteResponse') {
      const result = QuoteResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid QuoteResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'ApprovalResponse') {
      const result = ApprovalResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ApprovalResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'CreateSendResponse') {
      const result = CreateSendResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSendResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'CreateSwapResponse') {
      const result = CreateSwapResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSwapResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'OrderResponse') {
      const result = OrderResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid OrderResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'GetOrdersResponse') {
      const result = GetOrdersResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid GetOrdersResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'GetSwapsResponse') {
      const result = GetSwapsResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid GetSwapsResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'IndicativeQuoteResponse') {
      const result = IndicativeQuoteResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid IndicativeQuoteResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'LimitOrderQuoteResponse') {
      const result = LimitOrderQuoteResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid LimitOrderQuoteResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'CheckApprovalLPResponse') {
      const result = CheckApprovalLPResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CheckApprovalLPResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'CreateLPPositionResponse' || responseType === 'IncreaseLPPositionResponse' || responseType === 'DecreaseLPPositionResponse' || responseType === 'ClaimLPFeesResponse' || responseType === 'MigrateLPPositionResponse' || responseType === 'ClaimLPRewardsResponse') {
      const result = LPPositionResponseBaseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ${responseType}: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'Encode7702ResponseBody') {
      const result = Encode7702ResponseBodySchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid Encode7702ResponseBody: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'WalletCheckDelegationResponseBody') {
      const result = WalletCheckDelegationResponseBodySchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid WalletCheckDelegationResponseBody: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'CreateSwap5792Response') {
      const result = CreateSwap5792ResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSwap5792Response: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'CreateSwap7702Response') {
      const result = CreateSwap7702ResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSwap7702Response: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'ScreenResponse') {
      const result = ScreenResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ScreenResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'BridgingChainsResponse') {
      const result = BridgingChainsResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid BridgingChainsResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'ChainsListResponse') {
      const result = ChainsListResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ChainsListResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (responseType === 'ChainByIdResponse') {
      const result = ChainByIdResponseSchema.safeParse(response);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ChainByIdResponse: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/**
 * Validates a response and logs the result
 * @param response The response object to validate
 * @param responseType The type name for logging
 * @param operationId The operation ID for logging
 */
export function validateAndLogResponse(
  response: unknown,
  responseType: string,
  operationId: string
): void {
  const validation = validateResponse(response, responseType);
  if (!validation.success) {
    getLogger().error(`Response validation failed for ${operationId}:`, {
      responseType,
      error: validation.error,
      response: JSON.stringify(response, null, 2),
    });
  } else {
    getLogger().debug(`Response validation passed for ${operationId} (${responseType})`);
  }
}

/**
 * Validates a request against the OpenAPI schema
 * @param request The request object to validate
 * @param requestType The type name for logging purposes
 * @returns Validation result
 */
export function validateRequest(request: unknown, requestType: string): {
  success: boolean;
  error?: string;
} {
  try {
    // Basic validation: check if request is an object
    if (typeof request !== 'object' || request === null) {
      return {
        success: false,
        error: `${requestType} must be an object`,
      };
    }

    // Type-specific validation
    if (requestType === 'QuoteRequest') {
      const result = QuoteRequestSchema.safeParse(request);
      if (!result.success) {
        const errorDetails = result.error.issues.map(e => {
          const path = e.path.length > 0 ? e.path.join('.') : 'root';
          return `${path}: ${e.message}`;
        }).join('; ');
        return {
          success: false,
          error: `Invalid QuoteRequest: ${errorDetails}`,
        };
      }
    } else if (requestType === 'ApprovalRequest') {
      const result = ApprovalRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ApprovalRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'CreateSendRequest') {
      const result = CreateSendRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSendRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'CreateSwapRequest') {
      const result = CreateSwapRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSwapRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'OrderRequest') {
      const result = OrderRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid OrderRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'IndicativeQuoteRequest') {
      const result = IndicativeQuoteRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid IndicativeQuoteRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'LimitOrderQuoteRequest') {
      const result = LimitOrderQuoteRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid LimitOrderQuoteRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'CheckApprovalLPRequest') {
      const result = CheckApprovalLPRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CheckApprovalLPRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'CreateLPPositionRequest') {
      const result = CreateLPPositionRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateLPPositionRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'IncreaseLPPositionRequest') {
      const result = IncreaseLPPositionRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid IncreaseLPPositionRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'DecreaseLPPositionRequest') {
      const result = DecreaseLPPositionRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid DecreaseLPPositionRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'ClaimLPFeesRequest') {
      const result = ClaimLPFeesRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ClaimLPFeesRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'MigrateLPPositionRequest') {
      const result = MigrateLPPositionRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid MigrateLPPositionRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'ClaimLPRewardsRequest') {
      const result = ClaimLPRewardsRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ClaimLPRewardsRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'WalletCheckDelegationRequestBody') {
      const result = WalletCheckDelegationRequestBodySchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid WalletCheckDelegationRequestBody: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'WalletEncode7702RequestBody') {
      const result = WalletEncode7702RequestBodySchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid WalletEncode7702RequestBody: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'CreateSwap5792Request') {
      const result = CreateSwap5792RequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSwap5792Request: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'CreateSwap7702Request') {
      const result = CreateSwap7702RequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid CreateSwap7702Request: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    } else if (requestType === 'ScreenRequest') {
      const result = ScreenRequestSchema.safeParse(request);
      if (!result.success) {
        return {
          success: false,
          error: `Invalid ScreenRequest: ${result.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join(', ')}`,
        };
      }
    }

    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown validation error',
    };
  }
}

/** Result type for parseRequestBody: success with typed data or failure with error message */
export type ParseRequestBodyResult<T> =
  | { success: true; data: T }
  | { success: false; error: string };

/**
 * Parses and validates raw request payload with the Zod schema for the given Trading API request type.
 * Returns { success, data } or { success, error }.
 *
 * Express 路由请优先使用 `routes/tradingApi/parseTradingApiRequest.parseTradingApiPostBody`（内部
 * `parseRequest(req, { apiType: 'TradingAPI', requestType, mergeOrder: ['body'] })`），与
 * `unwrapRequestBody`、网关 `{ body: string }` 包装一致；400 响应用 `toValidationErrorResponse`。
 * 本函数适用于已合并好的 plain object（单测、非 Express、或自定义 merge 后的数据）。
 */
export function parseRequestBody(raw: unknown, requestType: 'QuoteRequest'): ParseRequestBodyResult<QuoteRequest>;
export function parseRequestBody(raw: unknown, requestType: 'ApprovalRequest'): ParseRequestBodyResult<ApprovalRequest>;
export function parseRequestBody(raw: unknown, requestType: 'CreateSendRequest'): ParseRequestBodyResult<CreateSendRequest>;
export function parseRequestBody(raw: unknown, requestType: 'CreateSwapRequest'): ParseRequestBodyResult<CreateSwapRequest>;
export function parseRequestBody(raw: unknown, requestType: 'OrderRequest'): ParseRequestBodyResult<OrderRequest>;
export function parseRequestBody(raw: unknown, requestType: 'IndicativeQuoteRequest'): ParseRequestBodyResult<IndicativeQuoteRequest>;
export function parseRequestBody(raw: unknown, requestType: 'LimitOrderQuoteRequest'): ParseRequestBodyResult<LimitOrderQuoteRequest>;
export function parseRequestBody(raw: unknown, requestType: 'CheckApprovalLPRequest'): ParseRequestBodyResult<CheckApprovalLPRequest>;
export function parseRequestBody(raw: unknown, requestType: 'CreateLPPositionRequest'): ParseRequestBodyResult<CreateLPPositionRequest>;
export function parseRequestBody(raw: unknown, requestType: 'IncreaseLPPositionRequest'): ParseRequestBodyResult<IncreaseLPPositionRequest>;
export function parseRequestBody(raw: unknown, requestType: 'DecreaseLPPositionRequest'): ParseRequestBodyResult<DecreaseLPPositionRequest>;
export function parseRequestBody(raw: unknown, requestType: 'ClaimLPFeesRequest'): ParseRequestBodyResult<ClaimLPFeesRequest>;
export function parseRequestBody(raw: unknown, requestType: 'MigrateLPPositionRequest'): ParseRequestBodyResult<MigrateLPPositionRequest>;
export function parseRequestBody(raw: unknown, requestType: 'ClaimLPRewardsRequest'): ParseRequestBodyResult<ClaimLPRewardsRequest>;
export function parseRequestBody(raw: unknown, requestType: 'WalletCheckDelegationRequestBody'): ParseRequestBodyResult<WalletCheckDelegationRequestBody>;
export function parseRequestBody(raw: unknown, requestType: 'WalletEncode7702RequestBody'): ParseRequestBodyResult<WalletEncode7702RequestBody>;
export function parseRequestBody(raw: unknown, requestType: 'CreateSwap5792Request'): ParseRequestBodyResult<CreateSwap5792Request>;
export function parseRequestBody(raw: unknown, requestType: 'CreateSwap7702Request'): ParseRequestBodyResult<CreateSwap7702Request>;
export function parseRequestBody(raw: unknown, requestType: 'ScreenRequest'): ParseRequestBodyResult<ScreenRequest>;
export function parseRequestBody(raw: unknown, requestType: string): ParseRequestBodyResult<unknown> {
  if (typeof raw !== 'object' || raw === null) {
    return { success: false, error: `${requestType} must be an object` };
  }
  const formatError = (issues: z.ZodIssue[]) =>
    issues.map(e => (e.path.length > 0 ? e.path.join('.') : 'root') + ': ' + e.message).join('; ');

  switch (requestType) {
    case 'QuoteRequest': {
      const result = QuoteRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as QuoteRequest } : { success: false, error: `Invalid QuoteRequest: ${formatError(result.error.issues)}` };
    }
    case 'ApprovalRequest': {
      const result = ApprovalRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as ApprovalRequest } : { success: false, error: `Invalid ApprovalRequest: ${formatError(result.error.issues)}` };
    }
    case 'CreateSendRequest': {
      const result = CreateSendRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as CreateSendRequest } : { success: false, error: `Invalid CreateSendRequest: ${formatError(result.error.issues)}` };
    }
    case 'CreateSwapRequest': {
      const result = CreateSwapRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as CreateSwapRequest } : { success: false, error: `Invalid CreateSwapRequest: ${formatError(result.error.issues)}` };
    }
    case 'OrderRequest': {
      const result = OrderRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as OrderRequest } : { success: false, error: `Invalid OrderRequest: ${formatError(result.error.issues)}` };
    }
    case 'IndicativeQuoteRequest': {
      const result = IndicativeQuoteRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as IndicativeQuoteRequest } : { success: false, error: `Invalid IndicativeQuoteRequest: ${formatError(result.error.issues)}` };
    }
    case 'LimitOrderQuoteRequest': {
      const result = LimitOrderQuoteRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as LimitOrderQuoteRequest } : { success: false, error: `Invalid LimitOrderQuoteRequest: ${formatError(result.error.issues)}` };
    }
    case 'CheckApprovalLPRequest': {
      const result = CheckApprovalLPRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as CheckApprovalLPRequest } : { success: false, error: `Invalid CheckApprovalLPRequest: ${formatError(result.error.issues)}` };
    }
    case 'CreateLPPositionRequest': {
      const result = CreateLPPositionRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as CreateLPPositionRequest } : { success: false, error: `Invalid CreateLPPositionRequest: ${formatError(result.error.issues)}` };
    }
    case 'IncreaseLPPositionRequest': {
      const result = IncreaseLPPositionRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as IncreaseLPPositionRequest } : { success: false, error: `Invalid IncreaseLPPositionRequest: ${formatError(result.error.issues)}` };
    }
    case 'DecreaseLPPositionRequest': {
      const result = DecreaseLPPositionRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as DecreaseLPPositionRequest } : { success: false, error: `Invalid DecreaseLPPositionRequest: ${formatError(result.error.issues)}` };
    }
    case 'ClaimLPFeesRequest': {
      const result = ClaimLPFeesRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as ClaimLPFeesRequest } : { success: false, error: `Invalid ClaimLPFeesRequest: ${formatError(result.error.issues)}` };
    }
    case 'MigrateLPPositionRequest': {
      const result = MigrateLPPositionRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as MigrateLPPositionRequest } : { success: false, error: `Invalid MigrateLPPositionRequest: ${formatError(result.error.issues)}` };
    }
    case 'ClaimLPRewardsRequest': {
      const result = ClaimLPRewardsRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as ClaimLPRewardsRequest } : { success: false, error: `Invalid ClaimLPRewardsRequest: ${formatError(result.error.issues)}` };
    }
    case 'WalletCheckDelegationRequestBody': {
      const result = WalletCheckDelegationRequestBodySchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as WalletCheckDelegationRequestBody } : { success: false, error: `Invalid WalletCheckDelegationRequestBody: ${formatError(result.error.issues)}` };
    }
    case 'WalletEncode7702RequestBody': {
      const result = WalletEncode7702RequestBodySchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as WalletEncode7702RequestBody } : { success: false, error: `Invalid WalletEncode7702RequestBody: ${formatError(result.error.issues)}` };
    }
    case 'CreateSwap5792Request': {
      const result = CreateSwap5792RequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as CreateSwap5792Request } : { success: false, error: `Invalid CreateSwap5792Request: ${formatError(result.error.issues)}` };
    }
    case 'CreateSwap7702Request': {
      const result = CreateSwap7702RequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as CreateSwap7702Request } : { success: false, error: `Invalid CreateSwap7702Request: ${formatError(result.error.issues)}` };
    }
    case 'ScreenRequest': {
      const result = ScreenRequestSchema.safeParse(raw);
      return result.success ? { success: true, data: result.data as ScreenRequest } : { success: false, error: `Invalid ScreenRequest: ${formatError(result.error.issues)}` };
    }
    default:
      return { success: false, error: `Unknown request type: ${requestType}` };
  }
}

/**
 * Validates a request and logs the result
 * @param request The request object to validate
 * @param requestType The type name for logging
 * @param operationId The operation ID for logging
 * @returns True if validation passes, false otherwise
 */
export function validateAndLogRequest(
  request: unknown,
  requestType: string,
  operationId: string
): boolean {
  const validation = validateRequest(request, requestType);
  if (!validation.success) {
    getLogger().error(`Request validation failed for ${operationId}:`, {
      requestType,
      error: validation.error,
      request: JSON.stringify(request, null, 2),
    });
    return false;
  } else {
    getLogger().debug(`Request validation passed for ${operationId} (${requestType})`);
    return true;
  }
}


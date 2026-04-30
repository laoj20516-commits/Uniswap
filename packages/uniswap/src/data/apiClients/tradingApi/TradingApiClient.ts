// 初始化 OpenAPI 配置（在开发环境中覆盖 BASE URL）
import 'uniswap/src/data/tradingApi/__generated__/initOpenAPI'
import { configuredAxiosClient } from 'uniswap/src/data/tradingApi/__generated__/initOpenAPI'
import { request as __request } from 'uniswap/src/data/tradingApi/__generated__/core/request'
import { OpenAPI } from 'uniswap/src/data/tradingApi/__generated__/core/OpenAPI'
import { SwappableTokensParams } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiSwappableTokensQuery'
import {
  ApprovalRequest,
  ApprovalResponse,
  BridgeQuote,
  ChainId,
  CheckApprovalLPRequest,
  CheckApprovalLPResponse,
  ClaimLPFeesRequest,
  ClaimLPFeesResponse,
  ClaimLPRewardsRequest,
  ClaimLPRewardsResponse,
  CreateLPPositionRequest,
  CreateLPPositionResponse,
  CreateSwap5792Request,
  CreateSwap5792Response,
  CreateSwap7702Request,
  CreateSwap7702Response,
  CreateSwapRequest,
  CreateSwapResponse,
  DecreaseLPPositionRequest,
  DecreaseLPPositionResponse,
  DutchQuoteV2,
  DutchQuoteV3,
  Encode7702ResponseBody,
  GetOrdersResponse,
  GetSwappableTokensResponse,
  GetSwapsResponse,
  IncreaseLPPositionRequest,
  IncreaseLPPositionResponse,
  IndicativeQuoteRequest,
  IndicativeQuoteResponse,
  MigrateLPPositionRequest,
  MigrateLPPositionResponse,
  OrderRequest,
  OrderResponse,
  PriorityQuote,
  QuoteRequest,
  QuoteResponse,
  Routing,
  TransactionHash,
  UniversalRouterVersion,
  WalletCheckDelegationRequestBody,
  WalletCheckDelegationResponseBody,
  WalletEncode7702RequestBody,
} from 'uniswap/src/data/tradingApi/__generated__'
import type { TradingApiClassicQuote } from 'uniswap/src/data/tradingApi/types/tradingApiClassicQuote'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { getFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { getLogger } from 'utilities/src/logger/logger'
import { GasStrategy, GasEstimate } from 'uniswap/src/data/tradingApi/types'

// TradingAPI team is looking into updating type generation to produce the following types for it's current QuoteResponse type:
// See: https://linear.app/uniswap/issue/API-236/explore-changing-the-quote-schema-to-pull-out-a-basequoteresponse
export type DiscriminatedQuoteResponse =
  | ClassicQuoteResponse
  | DutchQuoteResponse
  | DutchV3QuoteResponse
  | PriorityQuoteResponse
  | BridgeQuoteResponse

export type DutchV3QuoteResponse = QuoteResponse & {
  quote: DutchQuoteV3
  routing: Routing.DUTCH_V3
}

export type DutchQuoteResponse = QuoteResponse & {
  quote: DutchQuoteV2
  routing: Routing.DUTCH_V2
}

export type PriorityQuoteResponse = QuoteResponse & {
  quote: PriorityQuote
  routing: Routing.PRIORITY
}

export type ClassicQuoteResponse = QuoteResponse & {
  quote: TradingApiClassicQuote
  routing: Routing.CLASSIC
}

export type BridgeQuoteResponse = QuoteResponse & {
  quote: BridgeQuote
  routing: Routing.BRIDGE
}

export type WithV4Flag<T> = T & {
  v4Enabled: boolean;
  gasStrategies?: GasStrategy[];
  gasEstimates?: GasEstimate[];
}

export const getFeatureFlaggedHeaders = (): Record<string, string> => {
  const uniquoteEnabled = getFeatureFlag(FeatureFlags.UniquoteEnabled)
  const viemProviderEnabled = getFeatureFlag(FeatureFlags.ViemProviderEnabled)

  return {
    'x-uniquote-enabled': uniquoteEnabled ? 'true' : 'false',
    'x-viem-provider-enabled': viemProviderEnabled ? 'true' : 'false',
  }
}

/**
 * POST `/quote`. `params` is the JSON body (everything except `v4Enabled`, which is sent only as `x-universal-router-version`).
 * Extended fork fields such as {@link QuoteRequest.isUSDQuote} are included when the client sets them; official Uniswap
 * gateways that validate strictly may reject unknown properties — use a fork-aware proxy or strip extensions upstream.
 */
export async function fetchQuote({
  v4Enabled,
  ...params
}: WithV4Flag<QuoteRequest>): Promise<DiscriminatedQuoteResponse> {
  try {
    // 使用生成的 QuoteService，但传入配置好的 axios 实例
    const response = await __request<QuoteResponse>(
      OpenAPI,
      {
        method: 'POST',
        url: '/quote',
        headers: {
          'x-universal-router-version': v4Enabled ? UniversalRouterVersion._2_0 : UniversalRouterVersion._1_2,
          ...getFeatureFlaggedHeaders(),
        },
        body: params,
        mediaType: 'application/json',
        errors: {
          400: `RequestValidationError, Bad Input`,
          401: `UnauthorizedError eg. Account is blocked.`,
          404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
          419: `Ratelimited`,
          500: `Unexpected error`,
          504: `Request duration limit reached.`,
        },
      },
      configuredAxiosClient
    )
    return response as DiscriminatedQuoteResponse
  } catch (error: any) {
    if (error?.status === 404) {
      getLogger().warn('TradingApiClient', 'fetchQuote', 'Quote 404', {
        chainIdIn: params.tokenInChainId,
        chainIdOut: params.tokenOutChainId,
        tradeType: params.type,
        isBridging: params.tokenInChainId !== params.tokenOutChainId,
      })
    }
    throw error
  }
}

export async function fetchIndicativeQuote(params: IndicativeQuoteRequest): Promise<IndicativeQuoteResponse> {
  return await __request<IndicativeQuoteResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/indicative_quote',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchSwap({ v4Enabled, ...params }: WithV4Flag<CreateSwapRequest>): Promise<CreateSwapResponse> {
  return await __request<CreateSwapResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/swap',
      headers: {
        'x-universal-router-version': v4Enabled ? UniversalRouterVersion._2_0 : UniversalRouterVersion._1_2,
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked or  Fee is not enabled.`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchSwap5792({
  v4Enabled,
  ...params
}: WithV4Flag<CreateSwap5792Request>): Promise<CreateSwap5792Response> {
  return await __request<CreateSwap5792Response>(
    OpenAPI,
    {
      method: 'POST',
      url: '/swap_5792',
      headers: {
        'x-universal-router-version': v4Enabled ? UniversalRouterVersion._2_0 : UniversalRouterVersion._1_2,
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked or  Fee is not enabled.`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        429: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchSwap7702({
  v4Enabled,
  ...params
}: WithV4Flag<CreateSwap7702Request>): Promise<CreateSwap7702Response> {
  return await __request<CreateSwap7702Response>(
    OpenAPI,
    {
      method: 'POST',
      url: '/swap_7702',
      headers: {
        'x-universal-router-version': v4Enabled ? UniversalRouterVersion._2_0 : UniversalRouterVersion._1_2,
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked or  Fee is not enabled.`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        429: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchCheckApproval(params: ApprovalRequest): Promise<ApprovalResponse> {
  return await __request<ApprovalResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/check_approval',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Token allowance not found or Gas info not found.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function submitOrder(params: OrderRequest): Promise<OrderResponse> {
  return await __request<OrderResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/order',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchOrders({ orderIds }: { orderIds: string[] }): Promise<GetOrdersResponse> {
  return await __request<GetOrdersResponse>(
    OpenAPI,
    {
      method: 'GET',
      url: '/orders',
      query: {
        orderIds: orderIds.join(','),
      },
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      errors: {
        400: `RequestValidationError eg. Token allowance not valid or Insufficient Funds.`,
        404: `Orders not found.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchSwappableTokens(params: SwappableTokensParams): Promise<GetSwappableTokensResponse> {
  return await __request<GetSwappableTokensResponse>(
    OpenAPI,
    {
      method: 'GET',
      url: '/swappable_tokens',
      query: {
        tokenIn: params.tokenIn,
        tokenInChainId: params.tokenInChainId,
      },
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        429: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function createLpPosition(params: CreateLPPositionRequest): Promise<CreateLPPositionResponse> {
  return await __request<CreateLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/create',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}
export async function decreaseLpPosition(params: DecreaseLPPositionRequest): Promise<DecreaseLPPositionResponse> {
  return await __request<DecreaseLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/decrease',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}
export async function increaseLpPosition(params: IncreaseLPPositionRequest): Promise<IncreaseLPPositionResponse> {
  return await __request<IncreaseLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/increase',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}
export async function checkLpApproval(
  params: CheckApprovalLPRequest,
  headers?: Record<string, string>,
): Promise<CheckApprovalLPResponse> {
  return await __request<CheckApprovalLPResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/approve',
      headers: {
        ...getFeatureFlaggedHeaders(),
        ...headers,
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Token allowance not found or Gas info not found.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function claimLpFees(params: ClaimLPFeesRequest): Promise<ClaimLPFeesResponse> {
  return await __request<ClaimLPFeesResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/claim',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchSwaps(params: { txHashes: TransactionHash[]; chainId: ChainId }): Promise<GetSwapsResponse> {
  return await __request<GetSwapsResponse>(
    OpenAPI,
    {
      method: 'GET',
      url: '/swaps',
      query: {
        txHashes: params.txHashes,
        chainId: params.chainId,
      },
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      errors: {
        400: `RequestValidationError, Bad Input`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function migrateLpPosition(params: MigrateLPPositionRequest): Promise<MigrateLPPositionResponse> {
  return await __request<MigrateLPPositionResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/migrate',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. Cant Find LP Position.`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchClaimLpIncentiveRewards(params: ClaimLPRewardsRequest): Promise<ClaimLPRewardsResponse> {
  return await __request<ClaimLPRewardsResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/lp/claim_rewards',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. No rewards found for wallet on given chain`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function fetchWalletEncoding7702(params: WalletEncode7702RequestBody): Promise<Encode7702ResponseBody> {
  return await __request<Encode7702ResponseBody>(
    OpenAPI,
    {
      method: 'POST',
      url: '/wallet/encode_7702',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

export async function checkWalletDelegation(
  params: WalletCheckDelegationRequestBody,
): Promise<WalletCheckDelegationResponseBody> {
  return await __request<WalletCheckDelegationResponseBody>(
    OpenAPI,
    {
      method: 'POST',
      url: '/wallet/check_delegation',
      headers: {
        ...getFeatureFlaggedHeaders(),
      },
      body: params,
      mediaType: 'application/json',
      errors: {
        400: `RequestValidationError, Bad Input`,
        401: `UnauthorizedError eg. Account is blocked.`,
        404: `ResourceNotFound eg. No quotes available or Gas fee/price not available`,
        419: `Ratelimited`,
        500: `Unexpected error`,
        504: `Request duration limit reached.`,
      },
    },
    configuredAxiosClient
  )
}

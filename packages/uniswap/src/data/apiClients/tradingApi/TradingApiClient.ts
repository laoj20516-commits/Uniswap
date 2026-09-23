// 初始化 OpenAPI 配置（在开发环境中覆盖 BASE URL）
import type {
  DiscriminatedQuoteResponse,
  WithV4Flag,
} from 'uniswap/src/data/apiClients/tradingApi/tradingApiClientTypes'
import { getFeatureFlaggedHeaders } from 'uniswap/src/data/apiClients/tradingApi/tradingApiClientTypes'
import { buildUniversalRouterVersionHeaders } from 'uniswap/src/data/apiClients/tradingApi/universalRouterVersionHeader'
import { SwappableTokensParams } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiSwappableTokensQuery'
import {
  ApprovalRequest,
  ApprovalResponse,
  ChainId,
  CreateSwap5792Request,
  CreateSwap5792Response,
  CreateSwap7702Request,
  CreateSwap7702Response,
  CreateSwapRequest,
  CreateSwapResponse,
  Encode7702ResponseBody,
  GetOrdersResponse,
  GetSwappableTokensResponse,
  GetSwapsResponse,
  IndicativeQuoteRequest,
  IndicativeQuoteResponse,
  OrderRequest,
  OrderResponse,
  QuoteRequest,
  QuoteResponse,
  TransactionHash,
  WalletCheckDelegationRequestBody,
  WalletCheckDelegationResponseBody,
  WalletEncode7702RequestBody,
} from 'uniswap/src/data/tradingApi/__generated__'
import type {
  CheckPermissionsRequest,
  CheckPermissionsResponse,
} from 'uniswap/src/data/tradingApi/types/checkPermissions'
import { ApiError } from 'uniswap/src/data/tradingApi/__generated__/core/ApiError'
import { OpenAPI } from 'uniswap/src/data/tradingApi/__generated__/core/OpenAPI'
import { request as __request } from 'uniswap/src/data/tradingApi/__generated__/core/request'
import 'uniswap/src/data/tradingApi/__generated__/initOpenAPI'
import { configuredAxiosClient } from 'uniswap/src/data/tradingApi/__generated__/initOpenAPI'
import { coalesceInflightCheckWalletDelegation } from 'uniswap/src/data/apiClients/tradingApi/checkWalletDelegationCoalesce'
import { getLogger } from 'utilities/src/logger/logger'

export type {
  BridgeQuoteResponse,
  ClassicQuoteEnvelopeMissingBody,
  ClassicQuoteResponse,
  DiscriminatedQuoteResponse,
  DutchQuoteResponse,
  DutchV3QuoteResponse,
  PriorityQuoteResponse,
  WithV4Flag,
} from 'uniswap/src/data/apiClients/tradingApi/tradingApiClientTypes'

export {
  checkLpApproval,
  claimLpFees,
  createLpPosition,
  decreaseLpPosition,
  fetchClaimLpIncentiveRewards,
  increaseLpPosition,
  migrateLpPosition,
} from 'uniswap/src/data/apiClients/tradingApi/tradingApiClientLp'

const CLIENT_ONLY_QUOTE_KEYS = [
  'v4Enabled',
  'isPermissionedToken',
  'permissionCheckTokenAddresses',
  'permissionCheckChainId',
  'gasStrategies',
  'gasEstimates',
] as const

function stripClientOnlyQuoteFields<T extends Record<string, unknown>>(
  params: T,
): Omit<T, keyof WithV4Flag<Record<string, never>>> {
  const body: Record<string, unknown> = { ...params }
  for (const key of CLIENT_ONLY_QUOTE_KEYS) {
    delete body[key]
  }
  return body as Omit<T, keyof WithV4Flag<Record<string, never>>>
}

function universalRouterHeadersFromV4Flag<T extends WithV4Flag<Record<string, unknown>>>(
  params: T,
): Record<string, string> {
  const chainId =
    params.permissionCheckChainId ??
    (typeof params.tokenInChainId === 'number' ? params.tokenInChainId : undefined)
  return buildUniversalRouterVersionHeaders({
    v4Enabled: params.v4Enabled,
    chainId,
    isPermissionedToken: params.isPermissionedToken,
    permissionCheckTokenAddresses:
      params.permissionCheckTokenAddresses ??
      (typeof params.tokenIn === 'string' || typeof params.tokenOut === 'string'
        ? [
            typeof params.tokenIn === 'string' ? params.tokenIn : undefined,
            typeof params.tokenOut === 'string' ? params.tokenOut : undefined,
          ]
        : undefined),
  })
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
  const headerParams = { v4Enabled, ...params }
  try {
    const response = await __request<QuoteResponse>(
      OpenAPI,
      {
        method: 'POST',
        url: '/quote',
        headers: {
          ...universalRouterHeadersFromV4Flag(headerParams),
          ...getFeatureFlaggedHeaders(),
        },
        body: stripClientOnlyQuoteFields(headerParams),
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
      configuredAxiosClient,
    )
    return response as DiscriminatedQuoteResponse
  } catch (error: unknown) {
    if (error instanceof ApiError && error.status === 404) {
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

export async function fetchIndicativeQuote(
  params: IndicativeQuoteRequest,
): Promise<IndicativeQuoteResponse> {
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
    configuredAxiosClient,
  )
}

export async function fetchSwap(params: WithV4Flag<CreateSwapRequest>): Promise<CreateSwapResponse> {
  return await __request<CreateSwapResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/swap',
      headers: {
        ...universalRouterHeadersFromV4Flag(params),
        ...getFeatureFlaggedHeaders(),
      },
      body: stripClientOnlyQuoteFields(params as unknown as Record<string, unknown>),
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
    configuredAxiosClient,
  )
}

export async function fetchSwap5792(
  params: WithV4Flag<CreateSwap5792Request>,
): Promise<CreateSwap5792Response> {
  return await __request<CreateSwap5792Response>(
    OpenAPI,
    {
      method: 'POST',
      url: '/swap_5792',
      headers: {
        ...universalRouterHeadersFromV4Flag(params),
        ...getFeatureFlaggedHeaders(),
      },
      body: stripClientOnlyQuoteFields(params as unknown as Record<string, unknown>),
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
    configuredAxiosClient,
  )
}

export async function fetchSwap7702(
  params: WithV4Flag<CreateSwap7702Request>,
): Promise<CreateSwap7702Response> {
  return await __request<CreateSwap7702Response>(
    OpenAPI,
    {
      method: 'POST',
      url: '/swap_7702',
      headers: {
        ...universalRouterHeadersFromV4Flag(params),
        ...getFeatureFlaggedHeaders(),
      },
      body: stripClientOnlyQuoteFields(params as unknown as Record<string, unknown>),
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
    configuredAxiosClient,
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
    configuredAxiosClient,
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
    configuredAxiosClient,
  )
}

export async function fetchOrders({
  orderIds,
}: {
  orderIds: string[]
}): Promise<GetOrdersResponse> {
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
    configuredAxiosClient,
  )
}

export async function fetchSwappableTokens(
  params: SwappableTokensParams,
): Promise<GetSwappableTokensResponse> {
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
    configuredAxiosClient,
  )
}

export async function fetchSwaps(params: {
  txHashes: TransactionHash[]
  chainId: ChainId
}): Promise<GetSwapsResponse> {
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
    configuredAxiosClient,
  )
}

export async function fetchWalletEncoding7702(
  params: WalletEncode7702RequestBody,
): Promise<Encode7702ResponseBody> {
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
    configuredAxiosClient,
  )
}

export async function checkWalletDelegation(
  params: WalletCheckDelegationRequestBody,
): Promise<WalletCheckDelegationResponseBody> {
  return coalesceInflightCheckWalletDelegation(params, () =>
    __request<WalletCheckDelegationResponseBody>(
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
      configuredAxiosClient,
    ),
  )
}

export async function fetchCheckPermissions(
  params: CheckPermissionsRequest,
): Promise<CheckPermissionsResponse> {
  return await __request<CheckPermissionsResponse>(
    OpenAPI,
    {
      method: 'POST',
      url: '/permissions',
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
    configuredAxiosClient,
  )
}

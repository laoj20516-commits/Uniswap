import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'
import { Protocol } from '@uniswap/router-sdk'
import ms from 'ms'
import {
  ClassicAPIConfig,
  GetQuoteArgs,
  INTERNAL_ROUTER_PREFERENCE_PRICE,
  LimitOrderAPIConfig,
  QuoteIntent,
  QuoteMethod,
  QuoteState,
  RouterPreference,
  RoutingConfig,
  TradeResult,
  URAQuoteResponse,
  URAQuoteType,
  UniswapXConfig,
  UniswapXPriorityOrdersConfig,
  UniswapXv2Config,
  UniswapXv3Config,
} from 'state/routing/types'
import { isQuoteLimitMarketPriceForceLimitOrderEnabled } from 'state/routing/quoteLimitMarketEnv'
import { isExactInput, transformQuoteToTrade } from 'state/routing/utils'
import { trace } from 'tracing/trace'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { logSwapQuoteFetch } from 'uniswap/src/features/transactions/swap/analytics'
import { getUniswapGatewayDnsUrl } from 'utilities/src/environment/gateway'
import { getLogger } from 'utilities/src/logger/logger'
import type { E2eJsonObject } from 'utilities/src/e2e/types'

/** Per-request so loopback absolute URLs coerce to same-origin `/api` under CSP. */
function routingApiQuoteUrl(): string {
  return `${getUniswapGatewayDnsUrl()}/quote`
}

const protocols: Protocol[] = [Protocol.V2, Protocol.V3, Protocol.MIXED]

/** JSON-serializable quote args for E2E trace spans (`TraceContext.data`). */
function buildQuoteTraceE2eData(args: GetQuoteArgs): E2eJsonObject {
  return {
    tokenInAddress: args.tokenInAddress,
    tokenInChainId: args.tokenInChainId,
    tokenInDecimals: args.tokenInDecimals,
    tokenOutAddress: args.tokenOutAddress,
    tokenOutChainId: args.tokenOutChainId,
    tokenOutDecimals: args.tokenOutDecimals,
    amount: args.amount,
    routerPreference: args.routerPreference,
    tradeType: args.tradeType,
    needsWrapIfUniswapX: args.needsWrapIfUniswapX,
    uniswapXForceSyntheticQuotes: args.uniswapXForceSyntheticQuotes,
    sendPortionEnabled: args.sendPortionEnabled,
    routingType: args.routingType,
    ...(args.tokenInSymbol !== undefined ? { tokenInSymbol: args.tokenInSymbol } : {}),
    ...(args.tokenOutSymbol !== undefined ? { tokenOutSymbol: args.tokenOutSymbol } : {}),
    ...(args.account !== undefined ? { account: args.account } : {}),
    ...(args.protocolPreferences !== undefined ? { protocolPreferences: args.protocolPreferences } : {}),
    ...(args.quoteIntent !== undefined ? { quoteIntent: args.quoteIntent } : {}),
  } satisfies E2eJsonObject
}

function resolveQuoteIntent(args: GetQuoteArgs): QuoteIntent {
  if (args.quoteIntent !== undefined) {
    return args.quoteIntent
  }
  return args.routerPreference === INTERNAL_ROUTER_PREFERENCE_PRICE ? QuoteIntent.Pricing : QuoteIntent.Quote
}

// routing API quote query params: https://github.com/Uniswap/routing-api/blob/main/lib/handlers/quote/schema/quote-schema.ts
const DEFAULT_QUERY_PARAMS = {}

/**
 * 验证响应是否为有效的 URAQuoteResponse
 */
function isValidURAQuoteResponse(data: unknown): data is URAQuoteResponse {
  if (!data || typeof data !== 'object') {
    return false
  }

  const response = data as Record<string, unknown>

  // 检查顶层必需字段
  if (!('routing' in response) || !('quote' in response) || !('allQuotes' in response)) {
    return false
  }

  // 检查 quote 对象的基本结构
  const quote = response.quote
  if (!quote || typeof quote !== 'object') {
    return false
  }

  const quoteObj = quote as Record<string, unknown>

  if (response.routing === URAQuoteType.LIMIT_ORDER) {
    const allQuotes = response.allQuotes
    if (!Array.isArray(allQuotes) || allQuotes.length === 0) {
      return false
    }
    const hasLimitAnchor =
      ('limitPrice' in quoteObj && quoteObj.limitPrice != null && quoteObj.limitPrice !== '') ||
      ('quoteId' in quoteObj && quoteObj.quoteId != null && quoteObj.quoteId !== '')
    return hasLimitAnchor
  }

  // Classic / spot quotes: nested classic shape on `quote`
  return (
    'blockNumber' in quoteObj &&
    'amount' in quoteObj &&
    'quote' in quoteObj &&
    'route' in quoteObj
  )
}

/**
 * 检查响应是否为错误格式
 */
function isErrorResponse(data: unknown): data is { errorCode: string; detail?: string } {
  return (
    typeof data === 'object' &&
    data !== null &&
    'errorCode' in data &&
    typeof (data as any).errorCode === 'string'
  )
}

function getRoutingAPIConfig(args: GetQuoteArgs): RoutingConfig {
  const {
    account,
    uniswapXForceSyntheticQuotes,
    routerPreference,
    protocolPreferences,
    routingType,
    tokenInChainId,
    tokenOutChainId,
  } = args

  const quoteIntent = resolveQuoteIntent(args)
  if (
    quoteIntent === QuoteIntent.LimitMarketPrice &&
    isQuoteLimitMarketPriceForceLimitOrderEnabled() &&
    tokenInChainId === tokenOutChainId
  ) {
    const limitOrderConfig: LimitOrderAPIConfig = {
      routingType: URAQuoteType.LIMIT_ORDER,
      ...(account ? { swapper: account } : {}),
    }
    return [limitOrderConfig]
  }

  const uniswapX: UniswapXConfig = {
    useSyntheticQuotes: uniswapXForceSyntheticQuotes,
    swapper: account,
    routingType: URAQuoteType.DUTCH_V1,
  }

  const uniswapXPriorityOrders: UniswapXPriorityOrdersConfig = {
    routingType: URAQuoteType.PRIORITY,
    swapper: account,
  }

  const uniswapXv2: UniswapXv2Config = {
    useSyntheticQuotes: uniswapXForceSyntheticQuotes,
    swapper: account,
    routingType: URAQuoteType.DUTCH_V2,
  }

  const uniswapXv3: UniswapXv3Config = {
    useSyntheticQuotes: uniswapXForceSyntheticQuotes,
    swapper: account,
    routingType: URAQuoteType.DUTCH_V3,
  }

  const classic: ClassicAPIConfig = {
    ...DEFAULT_QUERY_PARAMS,
    protocols:
      protocolPreferences && protocolPreferences.length > 0 ? protocolPreferences : protocols,
    routingType: URAQuoteType.CLASSIC,
    recipient: account,
    enableFeeOnTransferFeeFetching: true,
  }

  if (
    // If the user has opted out of UniswapX during the opt-out transition period, we should respect that preference and only request classic quotes.
    routerPreference === RouterPreference.API ||
    routerPreference === INTERNAL_ROUTER_PREFERENCE_PRICE ||
    routingType === URAQuoteType.CLASSIC
  ) {
    return [classic]
  }

  let uniswapXConfig:
    | UniswapXConfig
    | UniswapXPriorityOrdersConfig
    | UniswapXv2Config
    | UniswapXv3Config
  switch (routingType) {
    case URAQuoteType.PRIORITY:
      uniswapXConfig = uniswapXPriorityOrders
      break
    case URAQuoteType.DUTCH_V3:
      uniswapXConfig = uniswapXv3
      break
    case URAQuoteType.DUTCH_V2:
      uniswapXConfig = uniswapXv2
      break
    default:
      uniswapXConfig = uniswapX
  }

  return [uniswapXConfig, classic]
}

export const routingApi = createApi({
  reducerPath: 'routingApi',
  baseQuery: fetchBaseQuery(),
  endpoints: (build) => ({
    getQuote: build.query<TradeResult, GetQuoteArgs>({
      queryFn(args, _api, _extraOptions, fetch) {
        return trace({ name: 'Quote', op: 'quote', data: buildQuoteTraceE2eData(args) }, async (trace) => {
          logSwapQuoteFetch({
            chainId: args.tokenInChainId,
            isUSDQuote: args.routerPreference === INTERNAL_ROUTER_PREFERENCE_PRICE,
          })
          const {
            tokenInAddress: tokenIn,
            tokenInChainId,
            tokenOutAddress: tokenOut,
            tokenOutChainId,
            amount,
            tradeType,
            sendPortionEnabled,
          } = args

          // 构建 Unified Routing API 请求体
          // 参考: https://github.com/Uniswap/routing-api/blob/main/lib/handlers/quote/schema/quote-schema.ts
          const isUSDQuote = args.routerPreference === INTERNAL_ROUTER_PREFERENCE_PRICE
          const requestBody = {
            tokenInChainId,
            tokenIn,
            tokenOutChainId,
            tokenOut,
            amount,
            sendPortionEnabled,
            type: isExactInput(tradeType) ? 'EXACT_INPUT' : 'EXACT_OUTPUT',
            intent: resolveQuoteIntent(args),
            isUSDQuote,
            configs: getRoutingAPIConfig(args), // 路由配置数组，告诉后端需要哪些类型的报价
            useUniswapX: args.routerPreference === RouterPreference.X,
            swapper: args.account,
          }

          try {
            return trace.child({ name: 'Quote on server', op: 'quote.server' }, async () => {
              // Pass a plain object — fetchBaseQuery JSON-stringifies when Content-Type is JSON
              // (RTK fetchBaseQuery contract). Do not pre-stringify.
              const response = await fetch({
                method: 'POST',
                url: routingApiQuoteUrl(),
                body: requestBody,
                headers: {
                  'Content-Type': 'application/json',
                  'x-request-source': 'uniswap-web',
                },
              })

              // 处理错误响应
              if (response.error) {
                try {
                  const errorData = response.error.data as { errorCode?: string; detail?: string } | undefined

                  // NO_ROUTE 应该被视为有效响应，防止重试
                  if (
                    errorData &&
                    typeof errorData === 'object' &&
                    (errorData.errorCode === 'NO_ROUTE' ||
                      errorData.errorCode === 'BridgeQuoteUnavailable' ||
                      errorData.detail === 'No quotes available')
                  ) {
                    sendAnalyticsEvent(InterfaceEventNameLocal.NoQuoteReceivedFromRoutingAPI, {
                      requestBody,
                      response,
                      routerPreference: args.routerPreference,
                    })
                    return {
                      data: {
                        state: QuoteState.NOT_FOUND,
                        latencyMs: trace.now(),
                        ...(errorData.errorCode ? { errorCode: errorData.errorCode } : {}),
                      },
                    }
                  }

                  // 其他错误直接抛出
                  throw response.error
                } catch (error) {
                  // 如果处理错误时出错，抛出原始错误
                  throw error instanceof Error ? error : response.error
                }
              }

              // 检查响应数据是否存在且有效
              if (!response.data) {
                getLogger().warn('routing/slice', 'queryFn', 'No data in response', { response })
                return {
                  data: { state: QuoteState.NOT_FOUND, latencyMs: trace.now() },
                }
              }

              // 检查响应数据是否是错误格式
              if (isErrorResponse(response.data)) {
                getLogger().warn('routing/slice', 'queryFn', 'Error response from server', {
                  errorCode: response.data.errorCode,
                  detail: response.data.detail,
                })
                return {
                  error: {
                    status: 400,
                    data: response.data,
                  },
                }
              }

              // 验证 URAQuoteResponse 格式
              if (!isValidURAQuoteResponse(response.data)) {
                getLogger().warn('routing/slice', 'queryFn', 'Invalid URAQuoteResponse format', {
                  responseDataType: typeof response.data,
                  hasData: !!response.data,
                })
                return {
                  error: {
                    status: 500,
                    data: {
                      errorCode: 'InvalidResponseFormat',
                      detail: 'Response does not match URAQuoteResponse schema',
                    },
                  },
                }
              }

              const uraQuoteResponse = response.data as URAQuoteResponse
              const tradeResult = await transformQuoteToTrade(
                args,
                uraQuoteResponse,
                QuoteMethod.ROUTING_API,
              )
              return { data: { ...tradeResult, latencyMs: trace.now() } }
            })
          } catch (error: unknown) {
            const errorMessage =
              error instanceof Error
                ? error.message
                : typeof error === 'object' && error !== null && 'detail' in error
                  ? String((error as any).detail)
                  : String(error)

            getLogger().warn('routing/slice', 'queryFn', 'GetQuote failed on Unified Routing API', {
              error: errorMessage,
              chainId: args.tokenInChainId,
              tokenIn: args.tokenInAddress,
              tokenOut: args.tokenOutAddress,
            })

            // 返回错误而不是 NOT_FOUND，让调用方知道请求失败了
            return {
              error: {
                status: 'CUSTOM_ERROR',
                error: errorMessage,
              },
            }
          }
        })
      },
      keepUnusedDataFor: ms(`10s`),
      extraOptions: {
        maxRetries: 0,
      },
    }),
  }),
})

export const { useGetQuoteQuery } = routingApi
export const useGetQuoteQueryState = routingApi.endpoints.getQuote.useQueryState

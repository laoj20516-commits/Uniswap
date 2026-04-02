/**
 * Trading API 请求入口（与 ConnectRPC 共用 validateRequestBody 故事线）
 *
 * 1. 契约级请求体：本模块 → `parseRequest(req, { apiType: 'TradingAPI', requestType, mergeOrder: ['body'] })`
 *    → `validateTradingApiResponse.parseRequestBody`（Zod，与 OpenAPI 生成的类型名一致，如 `QuoteRequest`）。
 *    失败时路由层应 `res.status(400).json(toValidationErrorResponse(parsed))`（`RequestValidationError`）。
 * 2. 字段级细化：各 handler 在调用 `quoteService.generateQuote` / `swapService` 等之前，使用
 *    `graphql/utils/validation.AddressValidator`（链 ID、地址规范化、原生占位符等）。
 * 3. 业务层：现有 `quoteService`、`swapService` 等（如 `generateQuote`）。
 * 4. 契约级响应：`validateTradingApiResponse.validateAndLogResponse`（`VALIDATE_RESPONSES` 或 development 下
 *    对业务返回对象做 Trading API 响应 Zod 校验并打日志）。
 *
 * 历史行为：`parseRequestBody(req.body, requestType)` 只校验 body；此处 `mergeOrder: ['body']` 等价且避免
 * query/params 意外混入。
 */
import type { Request } from 'express'
import {
  parseRequest,
  toValidationErrorResponse,
  type ParseRequestResult,
  type TradingRequestType,
} from '../../utils/validateRequestBody.js'

export function parseTradingApiPostBody<T = Record<string, unknown>>(
  req: Request,
  requestType: TradingRequestType
): ParseRequestResult<T> {
  return parseRequest<T>(req, {
    apiType: 'TradingAPI',
    requestType,
    mergeOrder: ['body'],
  })
}

export { toValidationErrorResponse }

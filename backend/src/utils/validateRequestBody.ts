/**
 * Unified Request Body Parsing & Validation
 *
 * 统一请求体解析与校验入口，与 validateConnectRpc.ts、validateForApiResponse.ts 同级。
 * 从 req.params、req.query、req.body 提取并合并，按 API 类型路由到对应 parser，Zod 校验。
 *
 * 分层关系：
 *   req (Express)
 *   ├── req.params  → 路径参数
 *   ├── req.query   → 查询参数
 *   └── req.body    → 请求体
 *         ↓
 *   parseRequest(req, options)
 *   ├── ConnectRPC     → parseConnectMessage（仅 query.message + req.body，与前端 Connect transport 及 routes/connectrpc 约定一致；忽略 mergeOrder）
 *   ├── TradingAPI    → mergeRequestSources 后 → validateTradingApiResponse.parseRequestBody（Zod）。
 *   │                    POST JSON 路由请用 `routes/tradingApi/parseTradingApiRequest.parseTradingApiPostBody`，
 *   │                    内部固定 `apiType: 'TradingAPI'`、`mergeOrder: ['body']`；400 体用 `toValidationErrorResponse`。
 *   ├── TRM           → TRMScreenRequestSchema
 *   ├── Permit2       → Permit2SubmitRequestSchema
 *   ├── Solana        → SolanaApproveRequestSchema
 *   ├── For           → ForSessionRequestSchema
 *   └── Lists         → ListsBuildRequestSchema
 */

import type { Request } from 'express'
import { z } from 'zod'
import { parseSafe } from '../types/scalars.js'
import { parseConnectMessage, type ConnectRpcRequestType } from './validateConnectRpc.js'
import {
  parseRequestBody as parseTradingRequestBody,
  type ParseRequestBodyResult,
} from './validateTradingApiResponse.js'
import { getLogger } from './logger.js'

/** 统一校验结果 */
export type ParseRequestResult<T = Record<string, unknown>> =
  | { success: true; data: T }
  | { success: false; error: string }

/** 统一 400 响应结构 */
export const REQUEST_VALIDATION_ERROR = {
  errorCode: 'RequestValidationError' as const,
  formatDetail: (detail: string) => ({ errorCode: 'RequestValidationError' as const, detail }),
}

/** 支持的 API 类型 */
export const API_TYPES = [
  'ConnectRPC',
  'TradingAPI',
  'TRM',
  'Permit2',
  'Solana',
  'For',
  'Lists',
  'Custom',
] as const

export type ApiType = (typeof API_TYPES)[number]

/** Trading API 请求类型（与 validateTradingApiResponse 一致） */
export type TradingRequestType =
  | 'QuoteRequest'
  | 'ApprovalRequest'
  | 'CreateSendRequest'
  | 'CreateSwapRequest'
  | 'OrderRequest'
  | 'IndicativeQuoteRequest'
  | 'LimitOrderQuoteRequest'
  | 'CheckApprovalLPRequest'
  | 'CreateLPPositionRequest'
  | 'IncreaseLPPositionRequest'
  | 'DecreaseLPPositionRequest'
  | 'ClaimLPFeesRequest'
  | 'MigrateLPPositionRequest'
  | 'ClaimLPRewardsRequest'
  | 'WalletCheckDelegationRequestBody'
  | 'WalletEncode7702RequestBody'
  | 'CreateSwap5792Request'
  | 'CreateSwap7702Request'
  | 'ScreenRequest'

export interface ParseRequestOptions {
  /** API 类型，用于路由到对应 parser */
  apiType: ApiType
  /** ConnectRPC: ExploreStatsRequest 等；TradingAPI: QuoteRequest 等 */
  requestType?: ConnectRpcRequestType | TradingRequestType | string
  /** Custom 模式时传入的 Zod schema */
  schema?: z.ZodType<unknown>
  /**
   * 合并优先级，靠后覆盖靠前；默认 params → query → body。
   * ConnectRPC 不使用此字段（合并规则固定为 validateConnectRpc.parseConnectMessage：仅 message 查询参数 JSON + body）。
   */
  mergeOrder?: Array<'params' | 'query' | 'body'>
  /**
   * 是否解包代理包装的 body（{ body: string | object }），默认 true。
   * ConnectRPC 与前端 `packages/uniswap/src/data/rest` 一致：普通 JSON body 不受影响；仅在有嵌套 `body` 键时解包。
   */
  unwrapBody?: boolean
}

// ---------------------------------------------------------------------------
// Body 解包（与 Trading API 中间件逻辑一致）
// ---------------------------------------------------------------------------

/**
 * 若 req.body 被代理/中间件包装为 { body: string | object }，则解包到实际 body。
 * 避免在各路由重复解包逻辑。
 */
export function unwrapRequestBody(body: unknown): unknown {
  if (body != null && typeof body === 'object' && !Array.isArray(body) && 'body' in body) {
    const bodyValue = (body as { body: string | object }).body
    if (typeof bodyValue === 'string') {
      const parsed = parseSafe(bodyValue)
      if (parsed === null) {return null}
      return parsed
    }
    return bodyValue
  }
  return body
}

// ---------------------------------------------------------------------------
// 合并 params + query + body
// ---------------------------------------------------------------------------

/**
 * 从 req 提取并合并参数，按 mergeOrder 优先级（靠后覆盖靠前）
 */
function mergeRequestSources(
  req: Request,
  options: ParseRequestOptions
): Record<string, unknown> {
  const order = options.mergeOrder ?? ['params', 'query', 'body']
  const params = req.params && typeof req.params === 'object' ? req.params : {}
  const query = req.query && typeof req.query === 'object' ? req.query : {}
  let body = req.body
  if (options.unwrapBody !== false) {
    body = unwrapRequestBody(body) as Record<string, unknown>
  }
  const bodyObj =
    body != null && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {}

  const sources: Record<string, Record<string, unknown>> = {
    params: params as Record<string, unknown>,
    query: query as Record<string, unknown>,
    body: bodyObj,
  }

  const merged: Record<string, unknown> = {}
  for (const key of order) {
    const src = sources[key]
    if (src) {Object.assign(merged, src)}
  }
  return merged
}

// ---------------------------------------------------------------------------
// 其他路由的 Zod Schemas
// ---------------------------------------------------------------------------

/** TRM Screen: address 必填，chain 可选 */
const TRMScreenRequestSchema = z.object({
  address: z.string().min(1, 'Missing or invalid address parameter'),
  chain: z.string().optional(),
})

/** 完整 PermitSingle（与前端 SerializablePermitSingle 一致，供后端 EIP-712 验签） */
const Permit2SerializedPermitSchema = z.object({
  details: z.object({
    token: z.string().min(1),
    amount: z.union([z.string(), z.number()]),
    expiration: z.union([z.string(), z.number()]),
    nonce: z.union([z.string(), z.number()]),
  }),
  spender: z.string().min(1),
  sigDeadline: z.union([z.string(), z.number()]),
  chainId: z.union([z.string(), z.number()]).optional(),
})

/** 旧版仅 token+nonce（仅当 PERMIT2_SKIP_SIGNATURE_VERIFICATION 时由路由接受） */
const Permit2LegacyPermitSchema = z.object({
  token: z.string().min(1),
  nonce: z.union([z.string(), z.number()]),
})

/** Permit2 Submit: 优先完整 permitData；legacy 为兼容旧客户端 */
const Permit2SubmitRequestSchema = z
  .object({
    signature: z.string().min(1),
    permitData: z.union([Permit2SerializedPermitSchema, Permit2LegacyPermitSchema]),
    from: z.string().min(1),
    chainId: z.union([z.string(), z.number()]),
  })
  .superRefine((data, ctx) => {
    if ('details' in data.permitData && data.permitData.chainId !== undefined) {
      if (String(data.permitData.chainId) !== String(data.chainId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'permitData.chainId must match top-level chainId',
          path: ['permitData', 'chainId'],
        })
      }
    }
  })

/** Solana Approve: address, txHash, spender, token 必填 */
const SolanaApproveRequestSchema = z.object({
  address: z.string().min(1),
  txHash: z.string().min(1),
  spender: z.string().min(1),
  token: z.string().min(1),
})

/** For Session: sessionId 必填（Transaction, OffRampTransferDetails 等） */
const ForSessionRequestSchema = z.object({
  sessionId: z.string().min(1, 'sessionId is required'),
})

/** Lists Build: url 或 tokenList 二选一；url 需为有效 http(s) 地址 */
const ListsBuildRequestSchema = z
  .object({
    url: z.string().trim().optional(),
    tokenList: z
      .object({
        name: z.string(),
        version: z.unknown(),
        tokens: z.array(z.unknown()),
      })
      .optional(),
  })
  .refine(
    (d) => {
      if (d.tokenList) {return true}
      if (d.url) {
        try {
          const u = new URL(d.url)
          return u.protocol === 'http:' || u.protocol === 'https:'
        } catch {
          return false
        }
      }
      return false
    },
    { message: 'Provide { "url": "https://..." } or { "tokenList": { "name", "version", "tokens" } }' }
  )

// ---------------------------------------------------------------------------
// 统一入口
// ---------------------------------------------------------------------------

function formatZodError(issues: z.ZodIssue[]): string {
  return issues
    .map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message))
    .join('; ')
}

/**
 * 统一请求体解析与校验入口
 *
 * @param req Express Request
 * @param options 解析选项
 * @returns { success, data } 或 { success, error }
 *
 * @example
 * // ConnectRPC（与 parseConnectRpcRequest 等价）
 * const parsed = parseRequest(req, { apiType: 'ConnectRPC', requestType: 'ExploreStatsRequest' });
 * const parsed2 = parseConnectRpcRequest(req, 'ExploreStatsRequest');
 *
 * // Trading API
 * const parsed = parseRequest(req, { apiType: 'TradingAPI', requestType: 'QuoteRequest' });
 *
 * // TRM
 * const parsed = parseRequest(req, { apiType: 'TRM' });
 *
 * // Custom
 * const parsed = parseRequest(req, { apiType: 'Custom', schema: mySchema });
 */
export function parseRequest<T = Record<string, unknown>>(
  req: Request,
  options: ParseRequestOptions
): ParseRequestResult<T> {
  if (options.apiType === 'ConnectRPC') {
    if (!options.requestType) {
      return { success: false, error: 'ConnectRPC requires requestType' }
    }
    let body: unknown = req.body
    if (options.unwrapBody !== false) {
      body = unwrapRequestBody(body)
    }
    const rawMessage = typeof req.query?.message === 'string' ? req.query.message : undefined
    const result = parseConnectMessage(
      rawMessage,
      body,
      options.requestType as ConnectRpcRequestType
    )
    return result.success
      ? { success: true, data: result.data as T }
      : { success: false, error: result.error }
  }

  const merged = mergeRequestSources(req, options)

  switch (options.apiType) {
    case 'TradingAPI': {
      if (!options.requestType) {
        return { success: false, error: 'TradingAPI requires requestType' }
      }
      // Bypass overload/union complexity; parseTradingRequestBody handles runtime
      const result = (parseTradingRequestBody as (raw: unknown, rt: string) => ParseRequestBodyResult<unknown>)(
        merged,
        options.requestType
      )
      return result.success
        ? { success: true, data: result.data as T }
        : { success: false, error: result.error }
    }

    case 'TRM': {
      const result = TRMScreenRequestSchema.safeParse(merged)
      if (result.success) {
        return { success: true, data: result.data as T }
      }
      return {
        success: false,
        error: formatZodError(result.error.issues),
      }
    }

    case 'Permit2': {
      const result = Permit2SubmitRequestSchema.safeParse(merged)
      if (result.success) {
        return { success: true, data: result.data as T }
      }
      return {
        success: false,
        error: formatZodError(result.error.issues),
      }
    }

    case 'Solana': {
      const result = SolanaApproveRequestSchema.safeParse(merged)
      if (result.success) {
        return { success: true, data: result.data as T }
      }
      return {
        success: false,
        error: formatZodError(result.error.issues),
      }
    }

    case 'For': {
      const result = ForSessionRequestSchema.safeParse(merged)
      if (result.success) {
        return { success: true, data: result.data as T }
      }
      return {
        success: false,
        error: formatZodError(result.error.issues),
      }
    }

    case 'Lists': {
      const result = ListsBuildRequestSchema.safeParse(merged)
      if (result.success) {
        return { success: true, data: result.data as T }
      }
      return {
        success: false,
        error: formatZodError(result.error.issues),
      }
    }

    case 'Custom': {
      if (!options.schema) {
        return { success: false, error: 'Custom apiType requires schema' }
      }
      const result = options.schema.safeParse(merged)
      if (result.success) {
        return { success: true, data: result.data as T }
      }
      return {
        success: false,
        error: formatZodError(result.error.issues),
      }
    }

    default: {
      getLogger().warn('parseRequest: Unknown apiType', { apiType: options.apiType })
      return { success: false, error: `Unknown apiType: ${options.apiType}` }
    }
  }
}

/**
 * ConnectRPC 专用：与 `validateConnectRpc.parseConnectMessage` 及 `routes/connectrpc/index.ts` 行为一致。
 * - 仅 `req.query.message`（URL 编码的 JSON）与 `req.body` 参与合并；不把 `req.query` 其余键、`req.params` 混入请求体（与前端 `packages/uniswap/src/data/rest/base.ts` Connect transport 一致）。
 * - `unwrapBody: false`：传入 `parseConnectMessage` 的 body 为原始 `req.body`，与旧版直传 `req.body` 一致（`routes/connectrpc` 各端点均使用）。
 * - `unwrapBody` 未传或为 true：先 `unwrapRequestBody`，便于统一网关解包 `{ body: string | object }` 包装。
 */
export function parseConnectRpcRequest<T = Record<string, unknown>>(
  req: Request,
  requestType: ConnectRpcRequestType,
  options?: Pick<ParseRequestOptions, 'unwrapBody'>
): ParseRequestResult<T> {
  return parseRequest<T>(req, {
    apiType: 'ConnectRPC',
    requestType,
    unwrapBody: options?.unwrapBody,
  })
}

/**
 * 便捷方法：校验失败时返回 Express 400 响应的 JSON 体
 */
export function toValidationErrorResponse(result: ParseRequestResult): { errorCode: string; detail: string } | null {
  if (result.success) {return null}
  return REQUEST_VALIDATION_ERROR.formatDetail(result.error)
}

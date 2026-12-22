/**
 * ConnectRPC Request/Response Validation
 *
 * Dedicated validation for ConnectRPC v2 routes (server/src/routes/connectrpc/index.ts).
 * - parseConnectMessage: 统一解析 query.message + body，Zod 校验合并结果，非法时返回具体 error 供路由返回 400
 * - 与 validateTradingApiResponse.ts 类似，但适配 Connect 协议（message 查询参数 + POST body 合并）
 *
 * ---------------------------------------------------------------------------
 * REST 与前端查询约定一致性检查（ExploreStats / ProtocolStats / TokenRankings）
 * ---------------------------------------------------------------------------
 * 前端实现（请求含义）：
 *   - packages/uniswap/src/data/rest/base.ts: ALL_NETWORKS_ARG = 'ALL_NETWORKS'
 *   - ExploreStats: apps/web state/explore → chainId: isSupportedChain ? chainId?.toString() : ALL_NETWORKS_ARG
 *   - ExploreStats: apps/web pages/Pool, Pool/Positions/TopPools → chainId: chainId ? chainId.toString() : ALL_NETWORKS_ARG
 *   - ProtocolStats: state/explore → chainId: isSupportedChain ? chainId?.toString() : ALL_NETWORKS_ARG
 *   - TokenRankings: TokenSelector/useTrendingTokensCurrencyInfos → chainId: chainFilter?.toString() ?? ALL_NETWORKS_ARG
 *   → 请求体 chainId 类型：string（数字链 ID 如 "1"、"137" 或 'ALL_NETWORKS'），未选链时传 'ALL_NETWORKS'
 * 后端实现（完全一致匹配）：
 *   - constants/enabledChains.ts: ALL_NETWORKS_ARG = 'ALL_NETWORKS'（与前端同值）
 *   - constants/enabledChains.ts: ALL_NETWORKS_AGGREGATION_CHAINS = GQL_MAINNET_CHAINS（与前端 SUPPORTED_CHAIN_IDS 同源，15 条主网）
 *   - services/connectrpcService: getExploreStatsService/getProtocolStatsService/getTokenRankingsService 使用 normalizeChainIdForRest(request?.chainId)，未传/空 → ALL_NETWORKS_ARG
 *   - 当 isAllNetworksRequest(chainId) 时，ExploreStats/ProtocolStats/TokenRankings 使用 ALL_NETWORKS_AGGREGATION_CHAINS 做聚合
 * 校验：本文件 ExploreStatsRequestSchema / ProtocolStatsRequestSchema / TokenRankingsRequestSchema 的 chainId 为 string | number | 未传，与前端及入口一致
 */

import { z } from 'zod';
import { parseSafe } from '../types/scalars.js';
import { getLogger } from './logger.js';

/** 支持的 ConnectRPC 请求类型（用于日志与 Zod 校验） */
export const CONNECT_RPC_REQUEST_TYPES = [
  'ExploreStatsRequest',
  'GetPairRequest',
  'GetPoolRequest',
  'ListPoolsRequest',
  'GetRewardsRequest',
  'GetPositionRequest',
  'ListPositionsRequest',
  'ProtocolStatsRequest',
  'SearchTokensRequest',
  'TokenRankingsRequest',
  'ProxyRequest',
  'HookListRequest',
] as const;

export type ConnectRpcRequestType = (typeof CONNECT_RPC_REQUEST_TYPES)[number];

/** parseConnectMessage 成功时返回 data，失败时返回 error */
export type ParseConnectMessageResult<T = Record<string, unknown>> =
  | { success: true; data: T }
  | { success: false; error: string };

// ---------------------------------------------------------------------------
// Zod schemas 与 proto（@uniswap/client-pools api_pb）完全一致，仅允许 proto 字段名与类型
// ---------------------------------------------------------------------------

const chainIdOptional = z.number().int().positive().optional();
/**
 * ExploreStats/ProtocolStats/TokenRankings：chainId 为 string | number | 未传。
 * - string：数字链 ID（如 "1"、"137"）或 'ALL_NETWORKS'（见 constants/enabledChains.ts ALL_NETWORKS_ARG）表示全部主网聚合。
 * - number：数字链 ID，入口会规范化为 string。
 * - 未传或空：入口设为 ALL_NETWORKS_ARG，使用 ALL_NETWORKS_AGGREGATION_CHAINS 做聚合。
 */
const chainIdFlexOptional = z.union([z.string(), z.number().int().positive()]).optional();
const stringOptional = z.string().optional();
const chainIdsOptional = z.array(z.number().int().positive()).optional();

/**
 * TokenRankings limit：proto 为 number，合并后的 JSON 可能为数字字符串（query / 部分客户端）。
 * 使用 preprocess 而非 z.coerce.number()，避免 undefined 被 Number() 成 NaN 导致校验失败。
 */
const tokenRankingsLimitOptional = z.preprocess(
  (val) => {
    if (val === undefined || val === null) {return undefined}
    if (typeof val === 'number') {return val}
    if (typeof val === 'string') {
      const n = parseInt(val.trim(), 10)
      return Number.isInteger(n) && n > 0 ? n : NaN
    }
    return val
  },
  z.number().int().positive().optional(),
)

/** ExploreStatsRequest：getExploreStatsService 使用 request.chainId 为 string（'ALL_NETWORKS'）或未传 */
const ExploreStatsRequestSchema = z.looseObject({ chainId: chainIdFlexOptional });

/** GetPairRequest（proto）：仅 chainId, pairAddress */
const GetPairRequestSchema = z.looseObject({
  chainId: chainIdOptional,
  pairAddress: stringOptional,
});

/** GetPoolRequest（proto）：chainId, poolId, protocolVersion */
const GetPoolRequestSchema = z.looseObject({
  chainId: chainIdOptional,
  poolId: stringOptional,
  protocolVersion: z.union([z.string(), z.number().int().nonnegative()]).optional(),
});

/** ListPoolsRequest（proto）：chainId, token0, token1, protocolVersions, fee, tickSpacing, hooks, pageSize, pageToken */
const ListPoolsRequestSchema = z.looseObject({
  chainId: chainIdOptional,
  token0: stringOptional,
  token1: stringOptional,
  protocolVersions: z.array(z.union([z.string(), z.number()])).optional(),
  fee: z.number().int().nonnegative().optional(),
  tickSpacing: z.number().int().optional(),
  hooks: stringOptional,
  pageSize: z.number().int().positive().optional(),
  pageToken: stringOptional,
});

/** GetRewardsRequest（proto）：walletAddress, chainIds, reload */
const GetRewardsRequestSchema = z.looseObject({
  walletAddress: stringOptional,
  chainIds: chainIdsOptional,
  reload: z.boolean().optional(),
});

/** GetPositionRequest（proto）：chainId, protocolVersion, tokenId, pairAddress, owner */
const GetPositionRequestSchema = z.looseObject({
  chainId: chainIdOptional,
  protocolVersion: stringOptional,
  pairAddress: stringOptional,
  owner: stringOptional,
  tokenId: stringOptional,
});

/** ListPositionsRequest（proto）：address, chainIds, protocolVersions, positionStatuses, pageSize, pageToken, orderBy, ascending, poolId, token0, token1, includeHidden */
const ListPositionsRequestSchema = z.looseObject({
  address: stringOptional,
  chainIds: chainIdsOptional,
  protocolVersions: z.array(z.union([z.string(), z.number()])).optional(),
  positionStatuses: z.array(z.string()).optional(),
  pageSize: z.number().int().positive().optional(),
  pageToken: stringOptional,
  orderBy: z.union([z.string(), z.number()]).optional(),
  ascending: z.boolean().optional(),
  poolId: stringOptional,
  token0: stringOptional,
  token1: stringOptional,
  includeHidden: z.boolean().optional(),
});

/** ProtocolStatsRequest：getProtocolStatsService 使用 request.chainId 为 string（'ALL_NETWORKS'）或未传 */
const ProtocolStatsRequestSchema = z.looseObject({ chainId: chainIdFlexOptional });

/** SearchTokensRequest：searchTokensService 使用 searchQuery, chainIds, page, size 等 */
const SearchTokensRequestSchema = z.looseObject({
  searchQuery: stringOptional,
  chainIds: chainIdsOptional,
  searchType: stringOptional,
  page: z.number().int().nonnegative().optional(),
  size: z.number().int().positive().optional(),
});

/** TokenRankingsRequest：getTokenRankingsService 使用 request.chainId 为 string（'ALL_NETWORKS'）或未传；limit 可为 number 或正整数字符串 */
const TokenRankingsRequestSchema = z.looseObject({
  chainId: chainIdFlexOptional,
  limit: tokenRankingsLimitOptional,
});

/** ProxyRequest：conversionproxy.v1.ProxyRequest（api_pb.ts）requestType, identifier, to, method, body?: string, headers[] */
const ProxyRequestSchema = z.looseObject({
  requestType: stringOptional,
  identifier: stringOptional,
  to: stringOptional,
  method: stringOptional,
  body: z.string().optional(),
  headers: z.array(z.record(z.string(), z.unknown())).optional(),
});

/** HookListRequest（uniswap.liquidity.v2）：limit */
const HookListRequestSchema = z.looseObject({
  limit: tokenRankingsLimitOptional,
});

const CONNECT_RPC_SCHEMAS: Record<ConnectRpcRequestType, z.ZodType<Record<string, unknown>>> = {
  ExploreStatsRequest: ExploreStatsRequestSchema,
  GetPairRequest: GetPairRequestSchema,
  GetPoolRequest: GetPoolRequestSchema,
  ListPoolsRequest: ListPoolsRequestSchema,
  GetRewardsRequest: GetRewardsRequestSchema,
  GetPositionRequest: GetPositionRequestSchema,
  ListPositionsRequest: ListPositionsRequestSchema,
  ProtocolStatsRequest: ProtocolStatsRequestSchema,
  SearchTokensRequest: SearchTokensRequestSchema,
  TokenRankingsRequest: TokenRankingsRequestSchema,
  ProxyRequest: ProxyRequestSchema,
  HookListRequest: HookListRequestSchema,
};

function formatZodError(issues: z.ZodIssue[]): string {
  return issues
    .map((i) => (i.path.length > 0 ? `${i.path.join('.')}: ${i.message}` : i.message))
    .join('; ');
}

/**
 * 统一解析 ConnectRPC 请求：从 query.message（JSON 字符串）和 body 合并出请求体，并用 Zod 校验。
 * Connect 协议：?connect=v1&encoding=json&message={...} 或 POST body。
 *
 * - 若提供 message 且不是合法 JSON，返回 { success: false, error: 'Invalid JSON in message parameter' }。
 * - 合并后按 requestType 做 Zod 校验，失败时返回 { success: false, error: 具体校验信息 }。
 *
 * @param rawMessage - req.query.message（可能为 string 或 undefined）
 * @param body - req.body（POST 时可能为对象）
 * @param requestType - 请求类型名，用于选取 Zod schema；必填时才会做校验
 * @returns { success, data } 或 { success, error }
 *
 * @example
 * const parsed = parseConnectMessage(req.query.message as string | undefined, req.body, 'ExploreStatsRequest');
 * if (!parsed.success) {
 *   return res.status(400).json({ code: 'INVALID_ARGUMENT', message: parsed.error });
 * }
 * const requestData = parsed.data;
 */
export function parseConnectMessage<T = Record<string, unknown>>(
  rawMessage: string | undefined,
  body: unknown,
  requestType?: ConnectRpcRequestType
): ParseConnectMessageResult<T> {
  let merged: Record<string, unknown> = {};

  if (rawMessage != null && typeof rawMessage === 'string') {
    const decoded = decodeURIComponent(rawMessage);
    const parsed = parseSafe(decoded);
    if (parsed === null) {
      getLogger().warn('ConnectRPC: Invalid JSON in message parameter', {
        requestType: requestType ?? 'unknown',
      });
      return {
        success: false,
        error: 'Invalid JSON in message parameter',
      };
    }
    if (typeof parsed === 'object' && !Array.isArray(parsed)) {
      merged = { ...merged, ...(parsed as Record<string, unknown>) };
    }
  }

  if (body != null && typeof body === 'object' && !Array.isArray(body)) {
    merged = { ...merged, ...(body as Record<string, unknown>) };
  }

  if (requestType && CONNECT_RPC_REQUEST_TYPES.includes(requestType)) {
    const schema = CONNECT_RPC_SCHEMAS[requestType];
    const result = schema.safeParse(merged);
    if (!result.success) {
      const errorDetail = formatZodError(result.error.issues);
      getLogger().warn('ConnectRPC: Request validation failed', {
        requestType,
        error: errorDetail,
      });
      return {
        success: false,
        error: `Invalid ${requestType}: ${errorDetail}`,
      };
    }
    merged = result.data as Record<string, unknown>;
  }

  if (requestType) {
    getLogger().debug('ConnectRPC: Parsed message', { requestType, keys: Object.keys(merged) });
  }

  return { success: true, data: merged as T };
}

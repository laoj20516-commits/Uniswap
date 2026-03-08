/**
 * GET /v1/swaps Configuration
 *
 * 与前端实际查询参数与类型完全一致（参数名称必须一致）：
 * - 前端：TradingApiClient.fetchSwaps(params: { txHashes: TransactionHash[]; chainId: ChainId })
 *   - txHashes: TransactionHash[]（即 string[]）
 *   - chainId: ChainId（即 number，如 1）
 * - 请求：GET /v1/swaps?txHashes=0x...&txHashes=0x...&chainId=1（数组为重复 key 或逗号分隔）
 * - 响应：GetSwapsResponse，与 packages/uniswap/.../GetSwapsResponse 完全一致
 *
 * 前端使用：apps/web/src/state/activity/polling/bridge.ts
 * - usePollPendingBridgeTransactions → fetchSwaps({ txHashes, chainId }) → onActivityUpdate → finalizeTransaction + 弹窗
 */

import type {
  GetSwapsResponse,
  RequestId,
  TransactionHash,
} from '../../../types/tradingApi.js'

/** 单次请求允许的最大 txHash 数量（与前端轮询按 chainId 分组一致） */
export const MAX_TX_HASHES_PER_REQUEST = 50

/** requestId 前缀，用于 GET /v1/swaps 响应 */
export const SWAPS_REQUEST_ID_PREFIX = 'req'

/**
 * GetSwapsResponse 响应结构（与前端 GetSwapsResponse 完全一致）
 *
 * @example
 * ```json
 * {
 *   "requestId": "req_abc123",
 *   "swaps": [
 *     { "swapType": "CLASSIC", "status": "SUCCESS", "txHash": "0x...", "swapId": "0x..." },
 *     { "swapType": "CLASSIC", "status": "PENDING", "txHash": "0x...", "swapId": "0x..." }
 *   ]
 * }
 * ```
 */
export type SwapsResponseShape = GetSwapsResponse

/** 单条 swap 项（与前端 swaps 数组元素一致） */
export type SwapItemShape = NonNullable<GetSwapsResponse['swaps']>[number]

export type { GetSwapsResponse, RequestId, TransactionHash }

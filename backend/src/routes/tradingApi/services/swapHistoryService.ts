/**
 * Swap History Service
 *
 * 与前端 fetchSwaps 及桥接轮询流程一致：
 * - 请求：GET /v1/swaps?txHashes=...&chainId=...
 * - 响应：GetSwapsResponse（requestId + swaps[]），与 packages/uniswap/.../GetSwapsResponse 完全一致
 *
 * 前端使用：apps/web/src/state/activity/polling/bridge.ts
 * - usePollPendingBridgeTransactions → fetchSwaps → onActivityUpdate → finalizeTransaction + 弹窗
 */

import { getLogger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { ChainId, Routing } from '../../../types/tradingApi.js'
import { SwapStatus } from '../../../types/tradingApi.js'
import type { GetSwapsResponse } from '../../../types/tradingApi.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { MAX_TX_HASHES_PER_REQUEST, SWAPS_REQUEST_ID_PREFIX } from '../config/swapsConfig.js'
import { fromTradingApiChainId } from '../utils/tradingApiChainId.js'

/**
 * Get transaction status from chain.
 * Uses getTransactionReceipt; when receipt is null, uses getTransaction to distinguish
 * "tx not on chain" (NOT_FOUND) from "tx pending" (PENDING).
 */
async function getTransactionStatus(
  txHash: string,
  chainId: number
): Promise<SwapStatus | null> {
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      getLogger().warn('swapHistoryService', 'getTransactionStatus', 'RPC provider not configured', {
        chainId,
        txHash,
      })
      return null
    }

    const receipt = await provider.getTransactionReceipt(txHash)
    if (receipt) {
      if (receipt.status === 1) {
        return SwapStatus.SUCCESS
      }
      if (receipt.status === 0) {
        return SwapStatus.FAILED
      }
      return SwapStatus.PENDING
    }

    // No receipt: either tx not yet mined (PENDING) or not on chain (NOT_FOUND)
    const tx = await provider.getTransaction(txHash)
    if (tx) {
      return SwapStatus.PENDING
    }
    return SwapStatus.NOT_FOUND
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().warn('swapHistoryService', 'getTransactionStatus', 'Failed to get transaction status', {
      chainId,
      txHash,
      error: errorMessage,
    })
    return null
  }
}

/**
 * Get swap history by transaction hashes.
 * 返回结构与前端 GetSwapsResponse 完全一致（requestId、swaps[] 含 swapType/status/txHash/swapId）。
 *
 * @param txHashes - Array of transaction hashes
 * @param chainId - Chain ID (Trading API ChainId)
 * @returns GetSwapsResponse
 */
export async function getSwapHistoryService(
  txHashes: string[],
  chainId: ChainId
): Promise<GetSwapsResponse> {
  const requestId = generateRequestId(SWAPS_REQUEST_ID_PREFIX) as GetSwapsResponse['requestId']
  const chainIdNumber = fromTradingApiChainId(chainId)

  try {
    if (!txHashes || txHashes.length === 0) {
      const empty: GetSwapsResponse = { requestId, swaps: [] }
      return empty
    }

    const limited = txHashes.slice(0, MAX_TX_HASHES_PER_REQUEST)

    const swapPromises = limited.map(async (txHash) => {
      const status = await getTransactionStatus(txHash, chainIdNumber)
      return {
        swapType: Routing.CLASSIC,
        status: status ?? SwapStatus.PENDING,
        txHash,
        swapId: txHash,
      }
    })

    const swaps = await Promise.all(swapPromises)

    getLogger().info('swapHistoryService', 'getSwapHistoryService', 'Swap history retrieved', {
      requestId,
      chainId: chainIdNumber,
      swapCount: swaps.length,
    })

    const response: GetSwapsResponse = {
      requestId,
      swaps,
    }
    return response
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error)
    getLogger().error('swapHistoryService', 'getSwapHistoryService', 'Failed to get swap history', {
      requestId,
      chainId: chainIdNumber,
      error: errorMessage,
    })
    throw error
  }
}


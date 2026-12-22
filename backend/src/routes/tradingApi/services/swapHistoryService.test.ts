/**
 * swapHistoryService unit tests
 *
 * 使用 setRpcProviderOverride 注入 mock provider，验证按 txHash 查 receipt/getTransaction 后
 * 返回的 GetSwapsResponse 与 status（SUCCESS / FAILED / PENDING / NOT_FOUND）符合预期。
 *
 * Run: yarn test --testPathPattern="swapHistoryService.test"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

import { setRpcProviderOverride, clearRpcProviderOverride } from '../../../utils/rpc.js'
import { getSwapHistoryService } from './swapHistoryService.js'
import { ChainId } from '../../../types/tradingApi.js'
import { SwapStatus } from '../../../types/tradingApi.js'
import { MAX_TX_HASHES_PER_REQUEST } from '../config/swapsConfig.js'
import { fromTradingApiChainId } from '../utils/tradingApiChainId.js'

describe('swapHistoryService', () => {
  const tradingApiChainId = ChainId._1
  const rpcChainId = fromTradingApiChainId(tradingApiChainId)

  let mockGetTransactionReceipt: ReturnType<typeof jest.fn>
  let mockGetTransaction: ReturnType<typeof jest.fn>

  beforeEach(() => {
    mockGetTransactionReceipt = jest.fn()
    mockGetTransaction = jest.fn()
    const mockProvider = {
      getTransactionReceipt: mockGetTransactionReceipt,
      getTransaction: mockGetTransaction,
    }
    setRpcProviderOverride(rpcChainId, mockProvider)
  })

  afterEach(() => {
    clearRpcProviderOverride()
  })

  it('should return empty swaps when txHashes is empty', async () => {
    const res = await getSwapHistoryService([], tradingApiChainId)
    expect(res).toHaveProperty('requestId')
    expect(res.requestId).toMatch(/^req_/)
    expect(res.swaps).toEqual([])
    expect(mockGetTransactionReceipt).not.toHaveBeenCalled()
  })

  it('should return SUCCESS when receipt status is 1', async () => {
    mockGetTransactionReceipt.mockResolvedValue({ status: 1 })
    const txHash = '0xabc'
    const res = await getSwapHistoryService([txHash], tradingApiChainId)
    expect(res.swaps).toHaveLength(1)
    expect(res.swaps![0]).toEqual({
      swapType: 'CLASSIC',
      status: SwapStatus.SUCCESS,
      txHash,
      swapId: txHash,
    })
    expect(mockGetTransaction).not.toHaveBeenCalled()
  })

  it('should return FAILED when receipt status is 0', async () => {
    mockGetTransactionReceipt.mockResolvedValue({ status: 0 })
    const txHash = '0xdef'
    const res = await getSwapHistoryService([txHash], tradingApiChainId)
    expect(res.swaps).toHaveLength(1)
    expect(res.swaps![0].status).toBe(SwapStatus.FAILED)
    expect(mockGetTransaction).not.toHaveBeenCalled()
  })

  it('should return NOT_FOUND when receipt is null and getTransaction returns null', async () => {
    mockGetTransactionReceipt.mockResolvedValue(null)
    mockGetTransaction.mockResolvedValue(null)
    const txHash = '0x123'
    const res = await getSwapHistoryService([txHash], tradingApiChainId)
    expect(res.swaps).toHaveLength(1)
    expect(res.swaps![0].status).toBe(SwapStatus.NOT_FOUND)
    expect(mockGetTransaction).toHaveBeenCalledWith(txHash)
  })

  it('should return PENDING when receipt is null and getTransaction returns tx', async () => {
    mockGetTransactionReceipt.mockResolvedValue(null)
    mockGetTransaction.mockResolvedValue({ hash: '0x456' })
    const txHash = '0x456'
    const res = await getSwapHistoryService([txHash], tradingApiChainId)
    expect(res.swaps).toHaveLength(1)
    expect(res.swaps![0].status).toBe(SwapStatus.PENDING)
    expect(mockGetTransaction).toHaveBeenCalledWith(txHash)
  })

  it('should return PENDING when getTransactionStatus returns null (e.g. RPC error)', async () => {
    mockGetTransactionReceipt.mockRejectedValue(new Error('RPC error'))
    mockGetTransaction.mockRejectedValue(new Error('RPC error'))
    const res = await getSwapHistoryService(['0x789'], tradingApiChainId)
    expect(res.swaps).toHaveLength(1)
    expect(res.swaps![0].status).toBe(SwapStatus.PENDING)
  })

  it('should limit to MAX_TX_HASHES_PER_REQUEST and return one status per txHash', async () => {
    const manyHashes = Array.from({ length: MAX_TX_HASHES_PER_REQUEST + 5 }, (_, i) => `0x${i}`)
    mockGetTransactionReceipt.mockImplementation((hash: string) => {
      const idx = manyHashes.indexOf(hash)
      return Promise.resolve(idx >= 0 && idx % 2 === 0 ? { status: 1 } : null)
    })
    mockGetTransaction.mockResolvedValue(null)
    const res = await getSwapHistoryService(manyHashes, tradingApiChainId)
    expect(res.swaps).toHaveLength(MAX_TX_HASHES_PER_REQUEST)
    expect(mockGetTransactionReceipt).toHaveBeenCalledTimes(MAX_TX_HASHES_PER_REQUEST)
  })
})

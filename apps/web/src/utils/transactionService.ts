import { TransactionResponse } from '@ethersproject/providers'
import { WebTransactionType } from 'state/transactions/types'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'

const TX_API_KEY_HEADER = readReactAppEnvVar('REACT_APP_API_KEY') || ''

export interface TransactionSubmissionRequest {
  hash: string
  from: string
  to?: string
  chainId: number
  type?: string
  data?: string
  value?: string
  nonce?: number
  metadata?: any
}

export interface TransactionSubmissionResponse {
  success: boolean
  data: {
    id: number
    hash: string
    status: string
    message: string
  }
}

export interface TransactionStatusResponse {
  success: boolean
  data: {
    id: number
    hash: string
    from: string
    to?: string
    chainId: number
    type: string
    status: string
    blockNumber?: number
    gasUsed?: number
    effectiveGasPrice?: string
    createdAt: string
    confirmedAt?: string
    metadata?: any
  }
}

export interface TransactionListResponse {
  success: boolean
  data: {
    total: number
    page: number
    limit: number
    rows: Array<{
      id: number
      hash: string
      from: string
      to?: string
      chainId: number
      type: string
      status: string
      blockNumber?: number
      gasUsed?: number
      effectiveGasPrice?: string
      createdAt: string
      confirmedAt?: string
      metadata?: any
    }>
  }
}

export interface TransactionStatsResponse {
  success: boolean
  data: {
    total: number
    pending: number
    confirmed: number
    failed: number
    cancelled: number
    todayCount: number
    chainId: number | 'all'
  }
}

/**
 * 提交交易哈希到后端
 */
export async function submitTransaction(
  request: TransactionSubmissionRequest,
): Promise<TransactionSubmissionResponse> {
  const response = await fetch('/api/tx/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': TX_API_KEY_HEADER,
    },
    body: JSON.stringify(request),
  })

  if (!response.ok) {
    throw new Error(`提交失败: ${response.status} - ${response.statusText}`)
  }

  return response.json()
}

/**
 * 查询交易状态
 */
export async function getTransactionStatus(
  hash: string,
  chainId: number,
): Promise<TransactionStatusResponse> {
  const response = await fetch(`/api/tx/status/${hash}?chainId=${chainId}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`查询失败: ${response.status} - ${response.statusText}`)
  }

  return response.json()
}

/**
 * 获取交易列表
 */
export async function getTransactionList(params: {
  page?: number
  limit?: number
  from?: string
  chainId?: number
  type?: string
  status?: string
}): Promise<TransactionListResponse> {
  const searchParams = new URLSearchParams()

  if (params.page) {
    searchParams.append('page', params.page.toString())
  }
  if (params.limit) {
    searchParams.append('limit', params.limit.toString())
  }
  if (params.from) {
    searchParams.append('from', params.from)
  }
  if (params.chainId) {
    searchParams.append('chainId', params.chainId.toString())
  }
  if (params.type) {
    searchParams.append('type', params.type)
  }
  if (params.status) {
    searchParams.append('status', params.status)
  }

  const response = await fetch(`/api/tx/list?${searchParams.toString()}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': TX_API_KEY_HEADER,
    },
  })

  if (!response.ok) {
    throw new Error(`获取列表失败: ${response.status} - ${response.statusText}`)
  }

  return response.json()
}

/**
 * 获取交易统计
 */
export async function getTransactionStats(chainId?: number): Promise<TransactionStatsResponse> {
  const searchParams = new URLSearchParams()
  if (chainId) {
    searchParams.append('chainId', chainId.toString())
  }

  const response = await fetch(`/api/tx/stats?${searchParams.toString()}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': TX_API_KEY_HEADER,
    },
  })

  if (!response.ok) {
    throw new Error(`获取统计失败: ${response.status} - ${response.statusText}`)
  }

  return response.json()
}

/**
 * 更新交易状态
 */
export async function updateTransaction(
  hash: string,
  chainId: number,
  updates: {
    status?: string
    blockNumber?: number
    blockHash?: string
    gasUsed?: number
    effectiveGasPrice?: string
    receipt?: string
    error?: string
  },
): Promise<TransactionSubmissionResponse> {
  const response = await fetch(`/api/tx/update/${hash}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': TX_API_KEY_HEADER,
    },
    body: JSON.stringify({
      chainId,
      ...updates,
    }),
  })

  if (!response.ok) {
    throw new Error(`更新失败: ${response.status} - ${response.statusText}`)
  }

  return response.json()
}

/**
 * 从 TransactionResponse 创建提交请求
 */
export function createTransactionSubmissionRequest(
  response: TransactionResponse,
  chainId: number,
  type: WebTransactionType,
  metadata?: any,
): TransactionSubmissionRequest {
  return {
    hash: response.hash,
    from: response.from,
    to: response.to || undefined,
    chainId,
    type: type.toString(),
    data: response.data,
    value: response.value?.toString(),
    nonce: response.nonce,
    metadata,
  }
}

/**
 * 自动提交交易（用于集成到现有交易流程）
 */
export async function autoSubmitTransaction(
  response: TransactionResponse,
  chainId: number,
  type: WebTransactionType,
  metadata?: any,
): Promise<void> {
  try {
    const request = createTransactionSubmissionRequest(response, chainId, type, metadata)
    await submitTransaction(request)
    getLogger().debug(
      'transactionService',
      'autoSubmitTransaction',
      'Transaction auto-submitted:',
      response.hash,
    )
  } catch (error) {
    getLogger().debug(
      'transactionService',
      'autoSubmitTransaction',
      'Failed to auto-submit transaction:',
      error,
    )
    // 不抛出错误，避免影响主要交易流程
  }
}

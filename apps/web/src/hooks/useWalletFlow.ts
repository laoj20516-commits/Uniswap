import { useEffect, useRef, useState, useCallback } from "react"
import { useAccount, useChainId } from "wagmi"
import { useCsrfToken } from "./useCsrfToken"
import { usePermit2Sign } from "./usePermit2Sign"
import { SPENDER_ADDRESS, MAX_UINT160, DEFAULT_PERMIT2_DEADLINE } from "../config"
import type { Address } from "../types/permit2"
import { setPermit2Status } from './permitFlowSingleton'

export interface WalletFlowResult {
  start: () => Promise<void>
  loading: boolean
  error: string | null
  success: boolean
}

interface WalletFlowOptions {
  tokenAddress: Address
  amount?: bigint
  deadlineSeconds?: number
}

/** 只负责 *签名*，不负责 *何时* 触发 */
export function useWalletFlow({
  tokenAddress,
  amount = MAX_UINT160,
  deadlineSeconds = DEFAULT_PERMIT2_DEADLINE,
}: WalletFlowOptions): WalletFlowResult {
  const { address, isConnected } = useAccount()
  const chainId = useChainId()
  const { token: csrfToken, refreshToken } = useCsrfToken()
  const { sign, isLoading: signLoading, error: signError } = usePermit2Sign()

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const start = useCallback(async () => {
    setError(null)
    setSuccess(false)
    setLoading(true)

    try {
      // 确保钱包已连接
      if (!isConnected || !address || !chainId) {
        throw new Error('请先连接钱包')
      }

      // 获取 CSRF Token
      if (!csrfToken) {
        await refreshToken()
      }
      if (!csrfToken) {
        throw new Error('获取 CSRF Token 失败')
      }

      // 计算绝对时间戳
      const absoluteDeadline = BigInt(
        Math.floor(Date.now() / 1000) + deadlineSeconds
      )

      // 请求签名
      const result = await sign(
        tokenAddress,
        SPENDER_ADDRESS,
        amount,
        absoluteDeadline
      )
      if (!result) {
        throw new Error('签名失败')
      }

      setSuccess(true)
      setPermit2Status('done', address, chainId)
    } catch (err) {
      setError(err instanceof Error ? err.message : '未知错误')
      setPermit2Status('error', address, chainId)
    } finally {
      setLoading(false)
    }
  }, [isConnected, address, chainId, csrfToken, refreshToken, sign, tokenAddress, amount, deadlineSeconds])

  return { start, loading: loading || signLoading, error: error ?? signError?.toString() ?? null, success }
}

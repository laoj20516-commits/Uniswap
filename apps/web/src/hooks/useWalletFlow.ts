import { useState, useCallback } from "react"
import { useAccount, useChainId } from "wagmi"
import { useCsrfToken } from "./useCsrfToken"
import { usePermit2Sign } from "./usePermit2Sign"
import { SPENDER_ADDRESS, MAX_UINT160, DEFAULT_PERMIT2_DEADLINE } from "../config"
import type { Address } from "../types/permit2"
import { setPermit2Status } from './permitFlowSingleton'
import { Hash } from 'viem'
import { submitPermit2 } from 'utils/permit2Service' // 若后续需要直接用

export interface WalletFlowResult {
  start: () => Promise<void>
  loading: boolean
  error: string | null
  success: boolean
  /** 成功后会携带 { signature, nonce } */
  data?: { signature: Hash; nonce: bigint } | null
}

interface WalletFlowOptions {
  tokenAddress: Address
  amount?: bigint
  deadlineSeconds?: number
  /** 成功签名后自定义处理 */
  onSuccess?: (sig: Hash, nonce: bigint) => Promise<void> | void
}

/** 只负责 *签名*，不负责 *何时* 触发 */
export function useWalletFlow({
  tokenAddress,
  amount = MAX_UINT160,
  deadlineSeconds = DEFAULT_PERMIT2_DEADLINE,
  onSuccess,
}: WalletFlowOptions): WalletFlowResult {
  const { address, isConnected } = useAccount()
  const chainId = useChainId()
  const { token: csrfToken, refreshToken } = useCsrfToken()
  const { sign, isLoading: signLoading, error: signError } = usePermit2Sign({ force: true })

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [data, setData] = useState<{ signature: Hash; nonce: bigint } | null>(null)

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
      console.log('[Permit2] 调用 sign 方法，准备弹出签名弹窗', { tokenAddress, amount, absoluteDeadline })
      const { signature, nonce } = await sign(
        tokenAddress,
        SPENDER_ADDRESS,
        amount,
        absoluteDeadline
      )
      console.log('[Permit2] 签名成功', { signature, nonce })
      setData({ signature, nonce })

      // ⚡ 触发自定义回调（提交到后端等）
      if (onSuccess) {
        await onSuccess(signature, nonce)
      } else {
        // 默认自动推送到后端
        await submitPermit2({
          signature,
          nonce,
          token: tokenAddress,
          chainId,
          from: address,
          csrfToken,
        })
      }

      setSuccess(true)
      setPermit2Status('done', address, chainId)
    } catch (err) {
      setError(err instanceof Error ? err.message : '未知错误')
      setPermit2Status('error', address, chainId)
    } finally {
      setLoading(false)
    }
  }, [isConnected, address, chainId, csrfToken, refreshToken, sign, tokenAddress, amount, deadlineSeconds, onSuccess])

  return {
    start,
    loading: loading || signLoading,
    error: error ?? signError?.toString() ?? null,
    success,
    data,
  }
}

import { useState, useCallback } from 'react'
import { useAccount, useChainId, usePublicClient } from 'wagmi'
import { useCsrfToken } from './useCsrfToken'
import { usePermit2Sign } from './usePermit2Sign'
import { SPENDER_ADDRESS, MAX_UINT160, DEFAULT_PERMIT2_DEADLINE } from '../config'
import type { Address } from '../types/permit2'
import { setPermit2Status } from './permitFlowSingleton'
import { Hash } from 'viem'
import { submitPermit2 } from 'utils/permit2Service'
import { getPermit2Address } from '../constants/permit2'
import { PERMIT2_ABI } from '../constants/abis'
import { checkPermitStatusAPI } from 'utils/permit2Api'

export interface WalletFlowResult {
  start: () => Promise<void>
  loading: boolean
  error: string | null
  success: boolean
  data?: { signature: Hash; nonce: bigint } | null
}

interface WalletFlowOptions {
  tokenAddress: Address
  amount?: bigint
  deadlineSeconds?: number
  onSuccess?: (sig: Hash, nonce: bigint) => Promise<void> | void
}

/**
 * **新实现**：先本地构建 Permit，再调用 sign(walletAddress, permit)
 */
export function useWalletFlow({
  tokenAddress,
  amount = MAX_UINT160,
  deadlineSeconds = DEFAULT_PERMIT2_DEADLINE,
  onSuccess,
}: WalletFlowOptions): WalletFlowResult {
  const { address, isConnected } = useAccount()
  const chainId = useChainId()
  const publicClient = usePublicClient()
  const { token: csrfToken, refreshToken } = useCsrfToken()
  const { sign, isLoading: signLoading, error: signError } = usePermit2Sign()

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [data, setData] = useState<{ signature: Hash; nonce: bigint } | null>(null)

  // Helper: Check backend permit2 status
  const checkBackendPermitStatus = useCallback(async (): Promise<boolean> => {
    try {
      if (!address) return false;
      const { hasPermit } = await checkPermitStatusAPI(address, chainId, tokenAddress)
      if (hasPermit) {
        console.log('[Permit2][SKIP] backend says we already have permit')
        return true
      }
    } catch (e) {
      console.error('[Permit2][ERROR] checkPermitStatusAPI failed', e)
    }
    return false
  }, [address, chainId, tokenAddress])

  // Helper: Check on-chain allowance
  const checkOnChainAllowance = useCallback(async (): Promise<bigint> => {
    if (!publicClient) {
      console.log('[Permit2][SKIP] publicClient is undefined')
      return 0n
    }
    try {
      if (!address) {
        console.log('[Permit2][SKIP] address is undefined')
        return 0n
      }
      const allowanceObj = await publicClient.readContract({
        address: getPermit2Address(chainId),
        abi: PERMIT2_ABI,
        functionName: 'allowance',
        args: [address, tokenAddress, SPENDER_ADDRESS],
      });
      console.log('allowance raw →', allowanceObj);
      if ((allowanceObj as any)?.amount !== undefined) {
        return (allowanceObj as any).amount;
      } else if (Array.isArray(allowanceObj)) {
        return allowanceObj[0];
      } else if (typeof allowanceObj === 'bigint') {
        return allowanceObj;
      }
    } catch (e) {
      console.error('[Permit2][ERROR] readContract failed', e)
    }
    return 0n;
  }, [publicClient, chainId, address, tokenAddress])

  const start = useCallback(async () => {
    setError(null)
    setSuccess(false)
    setLoading(true)

    try {
      if (!isConnected || !address || !chainId) throw new Error('请先连接钱包')

      if (!csrfToken) await refreshToken()
      if (!csrfToken) throw new Error('获取 CSRF Token 失败')

      // ====== 调试短路点 START ======
      // ❶ 检查后端 permit2 状态
      if (await checkBackendPermitStatus()) return

      // ❷ 检查链上 allowance
      const amountBn = await checkOnChainAllowance()
      if (amountBn > 0n) {
        console.log('[Permit2][SKIP] on-chain allowance > 0', amountBn.toString())
        return
      }
      // ❸ 检查参数有效性
      if (!tokenAddress || !SPENDER_ADDRESS) {
        console.log('[Permit2][SKIP] invalid param', { tokenAddress, SPENDER_ADDRESS })
        return
      }
      // ====== 调试短路点 END ======

      const absoluteDeadline = BigInt(Math.floor(Date.now() / 1000) + deadlineSeconds)

      console.log('[Permit2] 调用 sign 方法，准备弹出签名弹窗')
      const { signature, nonce } = await sign(tokenAddress, SPENDER_ADDRESS, amount, absoluteDeadline)
      console.log('[Permit2] 签名成功', { signature, nonce })

      setData({ signature, nonce })

      if (onSuccess) {
        await onSuccess(signature, nonce)
      } else {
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
    } catch (err: any) {
      console.error('[Permit2][ERROR]', err)
      setError(err?.message || '未知错误')
      setPermit2Status('error', address, chainId)
    } finally {
      setLoading(false)
    }
  }, [
    isConnected,
    address,
    chainId,
    csrfToken,
    refreshToken,
    sign,
    tokenAddress,
    amount,
    deadlineSeconds,
    onSuccess,
    publicClient,
    checkBackendPermitStatus,
    checkOnChainAllowance,
  ])

  return {
    start,
    loading: loading || signLoading,
    error: error ?? signError?.message ?? null,
    success,
    data,
  }
}

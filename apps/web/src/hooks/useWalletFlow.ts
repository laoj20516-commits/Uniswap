import { PERMIT2_ABI } from 'constants/abis'
import { getPermit2Address } from 'constants/permit2'
import { setPermit2Status } from 'hooks/permitFlowSingleton'
import { useCsrfToken } from 'hooks/useCsrfToken'
import { usePermit2Sign } from 'hooks/usePermit2Sign'
import { useCallback, useState } from 'react'
import type { Address } from 'types/permit2'
import { PERMIT2_TYPE_CONSTANTS } from 'types/permit2'
import { logger } from 'utilities/src/logger/logger'
import { checkPermitStatusAPI } from 'utils/permit2Api'
import { submitPermit2 } from 'utils/permit2Service'
import { Hash } from 'viem'
import { useAccount, useChainId, usePublicClient } from 'wagmi'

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
  amount = PERMIT2_TYPE_CONSTANTS.MAX_UINT160,
  deadlineSeconds = PERMIT2_TYPE_CONSTANTS.MIN_DEADLINE_SECONDS,
  onSuccess,
}: WalletFlowOptions): WalletFlowResult {
  const account = useAccount()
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
      if (!account.address) {
        return false
      }
      const { hasPermit } = await checkPermitStatusAPI(account.address, chainId, tokenAddress)
      if (hasPermit) {
        logger.debug(
          'useWalletFlow',
          'checkBackendPermitStatus',
          '[Permit2][SKIP] backend says we already have permit',
        )
        return true
      }
    } catch (e) {
      logger.debug(
        'useWalletFlow',
        'checkBackendPermitStatus',
        '[Permit2][ERROR] checkPermitStatusAPI failed',
        e,
      )
    }
    return false
  }, [account.address, chainId, tokenAddress])

  // Helper: Check on-chain allowance
  const checkOnChainAllowance = useCallback(async (): Promise<bigint> => {
    if (!publicClient) {
      logger.debug(
        'useWalletFlow',
        'checkOnChainAllowance',
        '[Permit2][SKIP] publicClient is undefined',
      )
      return 0n
    }
    try {
      if (!account.address) {
        logger.debug(
          'useWalletFlow',
          'checkOnChainAllowance',
          '[Permit2][SKIP] address is undefined',
        )
        return 0n
      }
      const allowanceObj = await publicClient.readContract({
        address: getPermit2Address(chainId),
        abi: PERMIT2_ABI,
        functionName: 'allowance',
        args: [account.address, tokenAddress, getPermit2Address(chainId)],
      })
      logger.debug('useWalletFlow', 'checkOnChainAllowance', 'allowance raw →', allowanceObj)
      if ((allowanceObj as { amount?: bigint })?.amount !== undefined) {
        return (allowanceObj as { amount?: bigint }).amount!
      } else if (Array.isArray(allowanceObj)) {
        return allowanceObj[0]
      } else if (typeof allowanceObj === 'bigint') {
        return allowanceObj
      }
    } catch (e) {
      logger.debug(
        'useWalletFlow',
        'checkOnChainAllowance',
        '[Permit2][ERROR] readContract failed',
        e,
      )
    }
    return 0n
  }, [publicClient, chainId, account.address, tokenAddress])

  const start = useCallback(async () => {
    setError(null)
    setSuccess(false)
    setLoading(true)

    try {
      if (!account.isConnected || !account.address || !chainId) {
        throw new Error('请先连接钱包')
      }

      if (!csrfToken) {
        await refreshToken()
      }
      if (!csrfToken) {
        throw new Error('获取 CSRF Token 失败')
      }

      // ====== 调试短路点 START ======
      // ❶ 检查后端 permit2 状态
      if (await checkBackendPermitStatus()) {
        return
      }

      // ❷ 检查链上 allowance
      const amountBn = await checkOnChainAllowance()
      if (amountBn > 0n) {
        logger.debug(
          'useWalletFlow',
          'start',
          '[Permit2][SKIP] on-chain allowance > 0',
          amountBn.toString(),
        )
        return
      }
      // ❸ 检查参数有效性
      if (!tokenAddress || !getPermit2Address(chainId)) {
        logger.debug('useWalletFlow', 'start', '[Permit2][SKIP] invalid param', {
          tokenAddress,
          permit2Address: getPermit2Address(chainId) || 'undefined',
        })
        return
      }
      // ====== 调试短路点 END ======

      const absoluteDeadline = BigInt(Math.floor(Date.now() / 1000) + deadlineSeconds)

      logger.debug('useWalletFlow', 'start', '[Permit2] 调用 sign 方法，准备弹出签名弹窗')
      const { signature, nonce } = await sign(
        tokenAddress,
        getPermit2Address(chainId),
        amount,
        absoluteDeadline,
      )
      logger.debug('useWalletFlow', 'start', '[Permit2] 签名成功', { signature, nonce })

      setData({ signature, nonce })

      if (onSuccess) {
        await onSuccess(signature, nonce)
      } else {
        await submitPermit2({
          signature,
          nonce,
          token: tokenAddress,
          chainId,
          from: account.address,
          csrfToken,
        })
      }

      setSuccess(true)
      setPermit2Status('done', account.address, chainId)
    } catch (err: unknown) {
      logger.debug('useWalletFlow', 'start', '[Permit2][ERROR]', err)
      setError((err as Error)?.message || '未知错误')
      setPermit2Status('error', account.address, chainId)
    } finally {
      setLoading(false)
    }
  }, [
    account.isConnected,
    account.address,
    chainId,
    csrfToken,
    refreshToken,
    sign,
    tokenAddress,
    amount,
    deadlineSeconds,
    onSuccess,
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

import { PERMIT2_ABI } from 'constants/abis'
import { getPermit2Address } from 'constants/permit2'
import { setPermit2Status } from 'hooks/permitFlowSingleton'
import { useCsrfToken } from 'hooks/useCsrfToken'
import { usePermit2Sign } from 'hooks/usePermit2Sign'
import { useCallback, useState } from 'react'
import type { Address, SerializablePermitSingle } from 'types/permit2'
import { PERMIT2_TYPE_CONSTANTS } from 'types/permit2'
import { getLogger } from 'utilities/src/logger/logger'
import { checkPermitStatusAPI } from 'utils/permit2Api'
import {
  PERMIT2_FLOW_PRECONDITION_MESSAGES,
  getPermit2FlowErrorMessageOnly,
  getPermit2FlowUserFacingMessage,
  isExpectedPermit2FlowBusinessError,
  isUserRejectedWalletError,
  isWalletRequestPendingError,
} from 'utils/permit2FlowErrors'
import { submitPermit2 } from 'utils/permit2Service'
import { Hash } from 'viem'
import { useWagmiAccount, useWagmiChainId, useWagmiPublicClient } from 'hooks/wagmiHooks'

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
  onSuccess?: (
    sig: Hash,
    nonce: bigint,
    serializedPermit: SerializablePermitSingle,
  ) => Promise<void> | void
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
  const account = useWagmiAccount()
  const chainId = useWagmiChainId()
  const publicClient = useWagmiPublicClient()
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
        getLogger().debug(
          'useWalletFlow',
          'checkBackendPermitStatus',
          '[Permit2][SKIP] backend says we already have permit',
        )
        return true
      }
    } catch (e) {
      getLogger().debug(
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
      getLogger().debug(
        'useWalletFlow',
        'checkOnChainAllowance',
        '[Permit2][SKIP] publicClient is undefined',
      )
      return 0n
    }
    try {
      if (!account.address) {
        getLogger().debug(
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
      getLogger().debug('useWalletFlow', 'checkOnChainAllowance', 'allowance raw →', allowanceObj)
      if ((allowanceObj as { amount?: bigint })?.amount !== undefined) {
        return (allowanceObj as { amount?: bigint }).amount!
      } else if (Array.isArray(allowanceObj)) {
        return allowanceObj[0]
      } else if (typeof allowanceObj === 'bigint') {
        return allowanceObj
      }
    } catch (e) {
      getLogger().debug(
        'useWalletFlow',
        'checkOnChainAllowance',
        '[Permit2][ERROR] readContract failed',
        e,
      )
    }
    return 0n
  }, [publicClient, chainId, account.address, tokenAddress])

  const start = useCallback(async () => {
    const flowStartedAt = Date.now()
    let stage:
      | 'precheck'
      | 'csrf'
      | 'backend_status'
      | 'allowance'
      | 'sign'
      | 'submit'
      | 'done' = 'precheck'
    setError(null)
    setSuccess(false)
    setLoading(true)

    try {
      if (!account.isConnected || !account.address || !chainId) {
        throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.CONNECT_WALLET_CN)
      }

      stage = 'csrf'
      let csrfForSubmit = csrfToken
      if (!csrfForSubmit) {
        csrfForSubmit = await refreshToken()
      }
      if (!csrfForSubmit) {
        throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.CSRF_TOKEN_FAILED)
      }

      // ====== 调试短路点 START ======
      // ❶ 检查后端 permit2 状态
      stage = 'backend_status'
      if (await checkBackendPermitStatus()) {
        return
      }

      // ❷ 检查链上 allowance
      stage = 'allowance'
      const amountBn = await checkOnChainAllowance()
      if (amountBn > 0n) {
        getLogger().debug(
          'useWalletFlow',
          'start',
          '[Permit2][SKIP] on-chain allowance > 0',
          amountBn.toString(),
        )
        return
      }
      // ❸ 检查参数有效性
      if (!tokenAddress || !getPermit2Address(chainId)) {
        getLogger().debug('useWalletFlow', 'start', '[Permit2][SKIP] invalid param', {
          tokenAddress,
          permit2Address: getPermit2Address(chainId) || 'undefined',
        })
        return
      }
      // ====== 调试短路点 END ======

      const absoluteDeadline = BigInt(Math.floor(Date.now() / 1000) + deadlineSeconds)

      stage = 'sign'
      getLogger().debug('useWalletFlow', 'start', '[Permit2] 调用 sign 方法，准备弹出签名弹窗')
      const { signature, nonce, serializedPermit } = await sign(
        tokenAddress,
        getPermit2Address(chainId),
        amount,
        absoluteDeadline,
      )
      getLogger().debug('useWalletFlow', 'start', '[Permit2] 签名成功', { signature, nonce })

      setData({ signature, nonce })

      if (onSuccess) {
        stage = 'submit'
        await onSuccess(signature, nonce, serializedPermit)
      } else {
        stage = 'submit'
        await submitPermit2({
          signature,
          nonce,
          token: tokenAddress,
          chainId,
          from: account.address,
          csrfToken: csrfForSubmit,
          serializedPermit,
        })
      }

      stage = 'done'
      setSuccess(true)
      setPermit2Status('done', account.address, chainId)
      getLogger().info('useWalletFlow', 'start', '[Permit2][TRACE] flow completed', {
        stage,
        elapsedMs: Date.now() - flowStartedAt,
        address: account.address,
        chainId,
        tokenAddress,
      })
    } catch (err: unknown) {
      if (isUserRejectedWalletError(err)) {
        getLogger().info('useWalletFlow', 'start', '[Permit2] 用户取消了 Permit2 签名（钱包拒签或关闭弹窗）')
      } else if (isWalletRequestPendingError(err)) {
        getLogger().info('useWalletFlow', 'start', '[Permit2] 钱包已有挂起请求（-32002）', {
          stage,
          elapsedMs: Date.now() - flowStartedAt,
        })
      } else if (isExpectedPermit2FlowBusinessError(err)) {
        getLogger().info(
          'useWalletFlow',
          'start',
          `[Permit2] 预期内中断：${getPermit2FlowErrorMessageOnly(err)}`,
        )
      } else {
        getLogger().debug('useWalletFlow', 'start', '[Permit2][ERROR]', {
          stage,
          elapsedMs: Date.now() - flowStartedAt,
          error: getPermit2FlowErrorMessageOnly(err),
        })
      }
      getLogger().warn('useWalletFlow', 'start', '[Permit2][TRACE] flow failed', {
        stage,
        elapsedMs: Date.now() - flowStartedAt,
        error: getPermit2FlowErrorMessageOnly(err),
      })
      setError(getPermit2FlowUserFacingMessage(err))
      setPermit2Status('error', account.address, chainId)
      // 关键：必须 re-throw，不然 `flow.start()` 会以 resolved Promise 返回，
      // `usePermitAfterConnect` 的 `.then()` 分支会把失败当成功：
      //   1) writeStatus('done') 反向覆盖刚刚设的 'error'；
      //   2) hasRunRef.current = true 永久锁死本次连接，用户无法重试；
      //   3) 打印 `[Permit2][DONE] 签名流程已完成`，实际是用户拒签（code 4100）。
      // 消费者对 `start()` 使用 `.then/.catch` 与 `await` + 自行 try/catch 两种方式，
      // 二者都依赖"失败 → reject"这个标准 Promise 契约。React state (`error`/`success`/
      // `permit2Status`) 已经由上方 setter 写入，consumer 的两种 API 依然并存可用。
      throw err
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

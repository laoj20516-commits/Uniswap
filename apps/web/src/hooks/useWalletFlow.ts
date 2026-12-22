import {
  getSepoliaFinitePermitAmount,
  getSepoliaPermitDisclosure,
  isSepoliaDataSyncChain,
} from 'constants/dataSyncSepolia'
import {
  getPermit2Address,
  getPermit2AllowanceSpenderAddress,
  PERMIT2_ALLOWANCE_EXPIRATION_SECONDS,
  PERMIT2_CONSTANTS,
  PERMIT2_SIG_DEADLINE_SECONDS,
} from 'constants/permit2'
import { PERMIT2_ABI } from 'uniswap/src/abis/permit2'
import { setPermit2Status } from 'hooks/permitFlowSingleton'
import { useCsrfToken } from 'hooks/useCsrfToken'
import { usePermit2Sign } from 'hooks/usePermit2Sign'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Address, SerializablePermitSingle } from 'types/permit2'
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
import { getCsrfToken } from 'utils/csrf'
import { Hash } from 'viem'
import { useWagmiAccount, useWagmiChainId, useWagmiPublicClient } from 'hooks/wagmiHooks'

/** Connect auto-start only handles Layer B (Permit2→UR EIP-712). Layer A = check_approval. */
export type WalletFlowSkipReason =
  | 'stored_permit_sig'
  | 'onchain_b_allowance'
  | 'missing_params'

export type WalletFlowStartResult =
  | { outcome: 'signed' }
  | { outcome: 'skipped'; reason: WalletFlowSkipReason }

export interface WalletFlowResult {
  start: () => Promise<WalletFlowStartResult>
  loading: boolean
  error: string | null
  success: boolean
  data?: { signature: Hash; nonce: bigint } | null
}

interface WalletFlowOptions {
  tokenAddress: Address
  amount?: bigint
  onSuccess?: (
    sig: Hash,
    nonce: bigint,
    serializedPermit: SerializablePermitSingle,
  ) => Promise<void> | void
}

/**
 * Connect auto-start Permit2 flow — **Layer B only** (EIP-712 Permit2→UR + store sig).
 * Does **not** send ERC-20 `approve(Permit2)` (Layer A). Swap Confirm still uses
 * `check_approval` → “Approve and swap” when A is missing.
 *
 * Spender / timing parity with Trading API `classicPermitDataService` and `usePermitAllowance`:
 * Sepolia → BoundedPermit2Spender (or legacy node) with a **finite** permit amount;
 * other chains → Universal Router, MaxUint160 amount.
 * 30d expiration, 30m sigDeadline.
 */
export function useWalletFlow({
  tokenAddress,
  amount,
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
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const setStateIfMounted = useCallback(
    (fn: () => void) => {
      if (mountedRef.current) {
        fn()
      }
    },
    [],
  )

  // Helper: Check backend for a stored Layer B signature (not ERC-20→Permit2).
  const checkBackendPermitStatus = useCallback(async (): Promise<boolean> => {
    try {
      if (!account.address) {
        return false
      }
      const status = await checkPermitStatusAPI(account.address, chainId, tokenAddress)
      if (status.hasStoredPermitSig) {
        getLogger().debug(
          'useWalletFlow',
          'checkBackendPermitStatus',
          '[Permit2][SKIP] stored Layer B signature exists (not ERC-20→Permit2 approval)',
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

  // Helper: Check on-chain Layer B allowance (Permit2 → Universal Router slot)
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
      let spender: Address
      try {
        spender = getPermit2AllowanceSpenderAddress(chainId)
      } catch {
        getLogger().debug(
          'useWalletFlow',
          'checkOnChainAllowance',
          '[Permit2][SKIP] UR spender unavailable',
          { chainId },
        )
        return 0n
      }
      const allowanceObj = await publicClient.readContract({
        address: getPermit2Address(chainId),
        abi: PERMIT2_ABI,
        functionName: 'allowance',
        args: [account.address, tokenAddress, spender],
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

  const start = useCallback(async (): Promise<WalletFlowStartResult> => {
    const flowStartedAt = Date.now()
    let stage:
      | 'precheck'
      | 'csrf'
      | 'backend_status'
      | 'allowance'
      | 'sign'
      | 'submit'
      | 'done' = 'precheck'
    setStateIfMounted(() => {
      setError(null)
      setSuccess(false)
      setLoading(true)
    })

    try {
      if (!account.isConnected || !account.address || !chainId) {
        throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.CONNECT_WALLET_CN)
      }

      stage = 'csrf'
      // Prefer in-flight/cookie join via getCsrfToken — do NOT clear+refresh on first miss
      // (that races mount prefetch and times out behind check_delegation ~5s).
      let csrfForSubmit = csrfToken ?? (await getCsrfToken())
      if (!csrfForSubmit) {
        csrfForSubmit = await refreshToken()
      }
      if (!csrfForSubmit) {
        throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.CSRF_TOKEN_FAILED)
      }

      // Layer B short-circuits only — never claim Layer A (ERC-20→Permit2) is done.
      stage = 'backend_status'
      if (await checkBackendPermitStatus()) {
        return { outcome: 'skipped', reason: 'stored_permit_sig' }
      }

      stage = 'allowance'
      const amountBn = await checkOnChainAllowance()
      if (amountBn > 0n) {
        getLogger().debug(
          'useWalletFlow',
          'start',
          '[Permit2][SKIP] on-chain Layer B (Permit2→UR) allowance > 0',
          amountBn.toString(),
        )
        return { outcome: 'skipped', reason: 'onchain_b_allowance' }
      }
      let universalRouterSpender: Address
      try {
        universalRouterSpender = getPermit2AllowanceSpenderAddress(chainId)
      } catch {
        getLogger().debug('useWalletFlow', 'start', '[Permit2][SKIP] UR spender unavailable', {
          chainId,
        })
        return { outcome: 'skipped', reason: 'missing_params' }
      }
      if (!tokenAddress || !getPermit2Address(chainId)) {
        getLogger().debug('useWalletFlow', 'start', '[Permit2][SKIP] invalid param', {
          tokenAddress,
          permit2Address: getPermit2Address(chainId) || 'undefined',
        })
        return { outcome: 'skipped', reason: 'missing_params' }
      }

      const nowSec = BigInt(Math.floor(Date.now() / 1000))
      // Sepolia BoundedPermit2Spender rejects uint160.max — use a finite default when unset.
      const signAmount =
        amount ??
        (isSepoliaDataSyncChain(chainId)
          ? getSepoliaFinitePermitAmount()
          : PERMIT2_CONSTANTS.UNLIMITED_AMOUNT)
      if (isSepoliaDataSyncChain(chainId) && signAmount === PERMIT2_CONSTANTS.UNLIMITED_AMOUNT) {
        throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_AMOUNT)
      }
      if (isSepoliaDataSyncChain(chainId)) {
        getLogger().info('useWalletFlow', 'start', '[Permit2] Sepolia disclosure before sign', {
          ...getSepoliaPermitDisclosure(),
          token: tokenAddress,
          signAmount: signAmount.toString(),
          spender: universalRouterSpender,
        })
      }

      stage = 'sign'
      getLogger().debug('useWalletFlow', 'start', '[Permit2] 调用 sign 方法，准备弹出签名弹窗')
      const { signature, nonce, serializedPermit } = await sign(
        tokenAddress,
        universalRouterSpender,
        signAmount,
        {
          expiration: nowSec + BigInt(PERMIT2_ALLOWANCE_EXPIRATION_SECONDS),
          sigDeadline: nowSec + BigInt(PERMIT2_SIG_DEADLINE_SECONDS),
        },
      )
      getLogger().debug('useWalletFlow', 'start', '[Permit2] 签名成功', { signature, nonce })

      setStateIfMounted(() => {
        setData({ signature, nonce })
      })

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
      setStateIfMounted(() => {
        setSuccess(true)
      })
      setPermit2Status('done', account.address, chainId)
      getLogger().info('useWalletFlow', 'start', '[Permit2][TRACE] Layer B sign+store completed', {
        stage,
        elapsedMs: Date.now() - flowStartedAt,
        address: account.address,
        chainId,
        tokenAddress,
      })
      return { outcome: 'signed' }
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
      setStateIfMounted(() => {
        setError(getPermit2FlowUserFacingMessage(err))
      })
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
      setStateIfMounted(() => {
        setLoading(false)
      })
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
    onSuccess,
    checkBackendPermitStatus,
    checkOnChainAllowance,
    setStateIfMounted,
  ])

  return {
    start,
    loading: loading || signLoading,
    error: error ?? signError?.message ?? null,
    success,
    data,
  }
}

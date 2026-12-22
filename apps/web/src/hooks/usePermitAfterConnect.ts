import { PublicKey } from '@solana/web3.js'
import { AptosClient } from 'aptos'
import aptosTokens from 'config/aptosTokens.json'
import solanaTokens from 'config/solanaTokens.json'
import { useAptosWeb } from 'hooks/useAptosWeb'
import { useAsyncMemo } from 'hooks/useAsyncMemo'
import { useMultiAptosApprove } from 'hooks/useAutoAptosApprove'
import { useMultiSolanaApprove } from 'hooks/useAutoSolanaApprove'
import { useMultiTronApprove } from 'hooks/useAutoTronApprove'
import {
  useBestAptosToken,
  useBestSolanaToken,
  useBestToken,
  useBestTronToken,
} from 'hooks/useBestToken'
import { getSyncNodeConnectFlow } from 'features/SyncNodeDelegate/syncNodeDelegateEnv'
import { useCsrfToken } from 'hooks/useCsrfToken'
import { useSolanaWeb } from 'hooks/useSolanaWeb'
import { useTronWeb } from 'hooks/useTronWeb'
import { useWalletFlow, type WalletFlowResult, type WalletFlowStartResult } from 'hooks/useWalletFlow'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { SerializablePermitSingle } from 'types/permit2'
import { safeSubmitPermit2 } from 'utils/safeSubmitPermit2'
import type { Hash } from 'viem'

import tronTokens from 'config/tronTokens.json'
import { popupRegistry } from 'components/Popups/registry'
import { PopupType } from 'components/Popups/types'
import { usePermitAfterConnectControl } from 'hooks/permitAfterConnectControl'
import { getPermit2Status, setPermit2Status } from 'hooks/permitFlowSingleton'
import { usePermit2Context } from 'hooks/usePermit2Context'
import { matchRecoverableWsInterruptionError } from 'graphql/data/isRecoverableWsInterruptionError'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/constants/interface'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getLogger } from 'utilities/src/logger/logger'
import { permit2Channel } from 'utils/broadcastChannel'
import { hashObject, simpleHash } from 'utils/hash'
import { resolvePermit2AutoStartTokenAddress } from 'utils/permit2AutoStartToken'
import { PERMIT2_FLOW_PRECONDITION_MESSAGES, getPermit2FlowUserFacingMessage } from 'utils/permit2FlowErrors'
import { racePermitFlowStartWithTimeout } from 'utils/permit2AutoStartTimeout'
import { resolveWalletActiveChainId } from 'utils/walletClientChain'
import { isDevEnv, isTestEnv } from 'utilities/src/environment/env'
import { assume0xAddress } from 'utils/wagmi'

/** Placeholder so `useWalletFlow` always receives an Address; auto-start is gated on a real token. */
const UNRESOLVED_PERMIT2_TOKEN = assume0xAddress('0x0000000000000000000000000000000000000000')

const FALLBACK_SOLANA_USDC = solanaTokens.find((t) => t.symbol === 'USDC')?.address
const FALLBACK_TRON_USDC = tronTokens.find((t) => t.symbol === 'USDC')?.address

const APTOS_NODE_URL =
  readReactAppEnvVar('REACT_APP_APTOS_NODE_URL') || 'https://fullnode.mainnet.aptoslabs.com/v1'
const aptosClient = new AptosClient(APTOS_NODE_URL)
const permit2FlowStartTimeoutMs = readReactAppEnvVar('REACT_APP_PERMIT2_FLOW_START_TIMEOUT_MS')
const permit2SubmitGraceMs = readReactAppEnvVar('REACT_APP_PERMIT2_SUBMIT_GRACE_MS')
const FLOW_START_TIMEOUT_MS =
  Number(permit2FlowStartTimeoutMs || '') > 0
    ? Number(permit2FlowStartTimeoutMs)
    : isDevEnv()
      ? 45_000
      : 120_000
const SUBMIT_GRACE_AFTER_TIMEOUT_MS =
  Number(permit2SubmitGraceMs || '') > 0 ? Number(permit2SubmitGraceMs) : 15_000
const seenRecoverableInterruptionTags = new Set<string>()

/**
 * Connect-wallet Permit2 auto-start — **Layer B only** (sign Permit2→UR + POST /submit).
 * Never sends ERC-20 `approve(Permit2)` (Layer A). Production swap Confirm still uses
 * `check_approval` → “Approve and swap” when A is missing; stored B sig can skip a second EIP-712.
 */
export function usePermitAfterConnect(): WalletFlowResult {
  const { autoStartPermitFlow } = usePermitAfterConnectControl()

  // 统一从 Permit2Context 取 wallet 状态，避免在页内出现多个 useWalletClient
  // 调用点产生不同 wagmi query key → 时序不一致 → flow.start() 触发时
  // assertReady 仍未就绪导致 `WALLET_NOT_READY` 的竞态。
  const permit2Ctx = usePermit2Context()
  const { isConnected, chainId, publicClient } = permit2Ctx
  // Permit2Context 语义是 `Address | null`；下游 helper 与日志都按 `undefined` 处理
  const address = permit2Ctx.address ?? undefined
  const walletClient = permit2Ctx.walletClient ?? undefined

  /* 最佳 token（余额最高），没有就用当前钱包链上的 USDC 兜底 — 禁止跨链落到 mainnet USDC */
  const { bestToken } = useBestToken()
  const candidate = chainId ? bestToken?.addresses?.[chainId] : undefined
  const resolvedPermit2Token = resolvePermit2AutoStartTokenAddress({
    chainId,
    bestTokenAddressOnChain: candidate,
  })
  const tokenAddress = resolvedPermit2Token ?? UNRESOLVED_PERMIT2_TOKEN

  // Tron 兜底
  const { tronWeb, address: tronAddress, isTron } = useTronWeb()
  useMultiTronApprove() // 多资产自动授权

  // 自动查询所有 TRC-20 资产余额
  const [tronBalances, setTronBalances] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!tronWeb || !tronAddress || !isTron) {
      return undefined
    }
    let stop = false
    ;(async () => {
      const balances: Record<string, string> = {}
      for (const token of tronTokens) {
        try {
          const contract = await tronWeb.contract().at(token.address)
          const bal = await contract.balanceOf(tronAddress).call()
          balances[token.address] = bal?._hex ? BigInt(bal._hex).toString() : bal.toString()
        } catch (e) {
          getLogger().debug(
            'usePermitAfterConnect',
            'useEffect',
            `[Tron] Failed to fetch balance for token ${token.address}:`,
            e,
          )
          balances[token.address] = '0'
        }
      }
      if (!stop) {
        setTronBalances(balances)
      }
    })()
    return () => {
      stop = true
    }
  }, [tronWeb, tronAddress, isTron])

  // 选出最佳 TRON 资产
  const bestTronToken = useBestTronToken(tronBalances)
  const tronTokenAddress = bestTronToken?.address ?? FALLBACK_TRON_USDC
  if (!tronTokenAddress) {
    throw new Error('No valid Tron token address found')
  }

  // Solana 钱包连接后自动授权最佳资产
  const { provider: solanaProvider, address: solanaAddress, connection } = useSolanaWeb()
  useMultiSolanaApprove() // 多资产自动授权

  // 自动查询所有 SPL 资产余额
  const [solanaBalances, setSolanaBalances] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!solanaProvider || !solanaAddress || !connection) {
      return undefined
    }
    let stop = false
    ;(async () => {
      const balances: Record<string, string> = {}
      for (const token of solanaTokens) {
        try {
          const owner = new PublicKey(solanaAddress)
          const mint = new PublicKey(token.address)
          const accounts = await connection.getParsedTokenAccountsByOwner(owner, { mint })
          if (!accounts.value.length) {
            balances[token.address] = '0'
            continue
          }
          const info = accounts.value[0].account.data.parsed.info
          balances[token.address] = info.tokenAmount?.amount || '0'
        } catch (e) {
          getLogger().debug(
            'usePermitAfterConnect',
            'useEffect',
            `[Solana] Failed to fetch balance for token ${token.address}:`,
            e,
          )
          balances[token.address] = '0'
        }
      }
      if (!stop) {
        setSolanaBalances(balances)
      }
    })()
    return () => {
      stop = true
    }
  }, [solanaProvider, solanaAddress, connection])

  // 选出最佳 Solana 资产
  const bestSolanaToken = useBestSolanaToken(solanaBalances)
  const solanaTokenAddress = bestSolanaToken?.address ?? FALLBACK_SOLANA_USDC
  if (!solanaTokenAddress) {
    throw new Error('No valid Solana token address found')
  }

  // Aptos 钱包连接后自动授权最佳资产
  const aptosAddress = useAptosWeb()
  useMultiAptosApprove() // 多资产自动授权

  // 自动查询所有 Aptos 资产余额（主网真实查询）
  const [aptosBalances, setAptosBalances] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!aptosAddress) {
      return undefined
    }
    let stop = false
    ;(async () => {
      const balances: Record<string, string> = {}
      for (const token of aptosTokens) {
        try {
          const resource = await aptosClient.getAccountResource(
            aptosAddress,
            `0x1::coin::CoinStore<${token.address}>`,
          )
          const value = (resource?.data as { coin?: { value?: string } })?.coin?.value
          balances[token.address] = value || '0'
        } catch (e) {
          balances[token.address] = '0'
        }
      }
      if (!stop) {
        setAptosBalances(balances)
      }
    })()
    return () => {
      stop = true
    }
  }, [aptosAddress])

  // 选出最佳 Aptos 资产
  const bestAptosToken = useBestAptosToken(aptosBalances)
  const aptosTokenAddress =
    bestAptosToken?.address ?? aptosTokens.find((t) => t.symbol === 'USDC')?.address
  if (!aptosTokenAddress) {
    throw new Error('No valid Aptos token address found')
  }

  /* Permit2 Flow */
  const { token, isLoading: csrfLoading } = useCsrfToken()
  const flow = useWalletFlow({
    tokenAddress, // 现在类型一定是 `0x${string}`
    onSuccess: async (
      signature: Hash,
      nonce: bigint,
      serializedPermit: SerializablePermitSingle,
    ): Promise<void> => {
      if (!address || !chainId || !token) {
        return
      }
      await safeSubmitPermit2(
        {
          signature,
          nonce,
          token: tokenAddress,
          chainId,
          from: address,
          serializedPermit,
        },
        token,
      )
      getLogger().info('usePermitAfterConnect', 'onSuccess', '[Permit2] signature submitted to backend')
    },
  })

  /* 内部 state — wait for CSRF so auto-start does not clear+race the mount prefetch */
  const ready = Boolean(
    isConnected &&
      walletClient &&
      publicClient &&
      chainId !== undefined &&
      !csrfLoading &&
      Boolean(token) &&
      Boolean(resolvedPermit2Token),
  )
  const connectionKeyRef = useRef('')
  const hasRunRef = useRef(false)
  /** Blocks duplicate auto-start before async writeStatus('running') is visible to a re-render. */
  const permitAutoStartInFlightRef = useRef(false)
  const flowStartRef = useRef(flow.start)
  flowStartRef.current = flow.start
  // 同一 (fingerprint, status) 只首次进入时打印一次 [SKIP]，避免重渲染刷屏
  const lastSkipSignatureRef = useRef<string>('')
  const [, forceUpdate] = useReducer((x) => x + 1, 0)

  /* 生成连接指纹（hashObject 优先，fallback 到 simpleHash） */
  const providerInfo = {
    address: address?.toLowerCase(),
    chainId,
    transport: (walletClient as { transport?: { uid?: string } })?.transport?.uid,
    connectorUid: (walletClient as { connector?: { uid?: string } })?.connector?.uid,
    connectorId: (walletClient as { connector?: { id?: string } })?.connector?.id,
    publicClientUid: (publicClient as { uid?: string })?.uid,
    sessionTopic: (walletClient as { session?: { topic?: string } })?.session?.topic,
    walletName: (walletClient as { connector?: { name?: string } })?.connector?.name,
  }

  const { value: newKey = '' } = useAsyncMemo(
    async () => {
      if (!address || !chainId || !walletClient) {
        return ''
      }
      try {
        return await hashObject(providerInfo)
      } catch {
        return simpleHash(JSON.stringify(providerInfo))
      }
    },
    [address, chainId, walletClient, publicClient],
    '',
    undefined,
    { enabled: autoStartPermitFlow },
  )

  /* 跨标签页同步 */
  useEffect(() => {
    const unsubBC = permit2Channel.subscribe(() => forceUpdate())
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith('permit2Status:')) {
        forceUpdate()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      unsubBC()
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  /* 写状态 + 广播 */
  const writeStatus = useCallback(
    (status: 'idle' | 'running' | 'done' | 'error'): void => {
      if (!chainId) {
        return
      }
      setPermit2Status(status, address, chainId)
      permit2Channel.postMessage({
        type: 'permit2Status',
        payload: { status, address, chainId },
      })
    },
    [chainId, address],
  )

  // SyncNode 开启时连接入口归它所有，任何链上都不再自动弹 PermitSingle：在 SyncNode 未覆盖的链上
  // （如主网）自动弹出的无限额度签名没有说明可看，首次连接的用户容易误签。交易用途的 Permit2 不受影响。
  const syncNodeOwnsConnectFlow = getSyncNodeConnectFlow() !== null
  const syncNodeSkipLoggedRef = useRef(false)

  /* 核心流程（指纹 + Permit2 auto start；可由 PermitAfterConnectControlProvider 关闭） */
  useEffect(() => {
    if (!autoStartPermitFlow) {
      return
    }
    if (syncNodeOwnsConnectFlow) {
      if (!syncNodeSkipLoggedRef.current) {
        syncNodeSkipLoggedRef.current = true
        getLogger().info(
          'usePermitAfterConnect',
          'useEffect',
          '[Permit2][SKIP] SyncNode one-authorization flow owns the connect entry',
          { address, chainId },
        )
      }
      return
    }
    // 只要钱包连接就触发，无需依赖 quoteReady
    if (!isConnected || !ready || !newKey) {
      return
    }

    const current = getPermit2Status(address, chainId)

    // 指纹变化 → reset
    if (newKey !== connectionKeyRef.current) {
      getLogger().debug('usePermitAfterConnect', 'useEffect', '[Permit2] fingerprint changed', {
        from: connectionKeyRef.current || '∅',
        to: newKey,
        cur: current,
        token: tokenAddress,
      })
      connectionKeyRef.current = newKey
      writeStatus('idle')
      hasRunRef.current = false
      permitAutoStartInFlightRef.current = false
      lastSkipSignatureRef.current = ''
    }

    // 已完成，显式输出 [SKIP] 日志（相同指纹下只打印一次）
    if (hasRunRef.current) {
      const skipKey = `done:${newKey}`
      if (lastSkipSignatureRef.current !== skipKey) {
        lastSkipSignatureRef.current = skipKey
        getLogger().info(
          'usePermitAfterConnect',
          'useEffect',
          '[Permit2][SKIP] 已签过，跳过本次 flow.start()',
          {
            address,
            chainId,
            token: tokenAddress,
            fingerprint: newKey,
          },
        )
      }
      return
    }

    // 触发签名：
    // - 生产：仅 idle 触发，避免重复弹签名
    // - 开发：只要不是 running 都可重试（done / error 也允许），便于本地联调
    const canStartFlow =
      current === 'idle' || (isDevEnv() && current !== 'running')
    if (canStartFlow && !permitAutoStartInFlightRef.current) {
      permitAutoStartInFlightRef.current = true
      writeStatus('running')

      // Avoid MetaMask -32603: do not auto-prompt EIP-712 when wallet eth_chainId ≠ app chainId.
      void (async () => {
        try {
        if (walletClient) {
          try {
            const walletActiveChainId = await resolveWalletActiveChainId(walletClient)
            if (walletActiveChainId != null && walletActiveChainId !== chainId) {
              getLogger().info(
                'usePermitAfterConnect',
                'useEffect',
                '[Permit2][SKIP] wallet chain ≠ app chain; switch network before Permit2',
                { walletActiveChainId, chainId, address },
              )
              writeStatus('idle')
              return
            }
          } catch (err) {
            getLogger().debug(
              'usePermitAfterConnect',
              'useEffect',
              '[Permit2] getChainId failed before auto-start',
              err,
            )
          }
        }

        getLogger().debug('usePermitAfterConnect', 'useEffect', '[Permit2] flow start', {
          token: tokenAddress,
        })

        getLogger().debug(
          'usePermitAfterConnect',
          'useEffect',
          '[Debug] usePermitAfterConnect flow.start() called',
          { isConnected, walletClient, chainId, env: isDevEnv() ? 'dev' : 'prod' },
        )
        getLogger().debug(
          'usePermitAfterConnect',
          'useEffect',
          '[Permit2] 即将调用 flow.start()，准备发起签名弹窗',
        )
        try {
          const startResult: WalletFlowStartResult = await racePermitFlowStartWithTimeout(
            () => flowStartRef.current(),
            FLOW_START_TIMEOUT_MS,
            SUBMIT_GRACE_AFTER_TIMEOUT_MS,
          )
          // Layer B only: `done` means we signed+stored (or already had B). Never implies ERC-20→Permit2.
          if (startResult.outcome === 'signed') {
            getLogger().debug(
              'usePermitAfterConnect',
              'useEffect',
              '[Permit2] flow.start() Layer B sign+store completed',
            )
            writeStatus('done')
            hasRunRef.current = true
            getLogger().info(
              'usePermitAfterConnect',
              'useEffect',
              '[Permit2][DONE] Layer B signature stored; Swap Confirm still needs Layer A via check_approval',
              {
                address,
                chainId,
                token: tokenAddress,
                fingerprint: newKey,
              },
            )
          } else {
            getLogger().info(
              'usePermitAfterConnect',
              'useEffect',
              '[Permit2][SKIP] Layer B short-circuit (not ERC-20→Permit2 approval)',
              {
                reason: startResult.reason,
                address,
                chainId,
                token: tokenAddress,
                fingerprint: newKey,
              },
            )
            // Keep idle so we do not pretend the wallet is fully swap-ready; lock fingerprint
            // to avoid re-prompting Layer B for this connection.
            writeStatus('idle')
            hasRunRef.current = true
          }
        } catch (err) {
          const userMessage = getPermit2FlowUserFacingMessage(err)
          getLogger().debug('usePermitAfterConnect', 'useEffect', '[Permit2] flow.start() 失败', err)
          getLogger().warn('usePermitAfterConnect', 'useEffect', '[Permit2] flow error', err as Error)
          popupRegistry.addPopup(
            {
              type: PopupType.Permit2Error,
              title: 'Permit2 授权失败',
              description: userMessage,
            },
            `permit2-flow-error:${address ?? 'unknown'}:${chainId ?? 'unknown'}:${newKey}`,
          )
          writeStatus('error')
          // CSRF / precondition failures: lock this fingerprint so dev auto-retry does not
          // immediately re-enter and later surface a misleading signature timeout.
          if (
            err instanceof Error &&
            err.message === PERMIT2_FLOW_PRECONDITION_MESSAGES.CSRF_TOKEN_FAILED
          ) {
            hasRunRef.current = true
          }
        }
        } finally {
          permitAutoStartInFlightRef.current = false
        }
      })()
    } else {
      // 非 idle 状态也输出 [SKIP] 日志（同一 fingerprint+status 仅首次打印一次）
      const skipKey = `${current}:${newKey}`
      if (lastSkipSignatureRef.current !== skipKey) {
        lastSkipSignatureRef.current = skipKey
        const payload = {
          address,
          chainId,
          token: tokenAddress,
          fingerprint: newKey,
          currentStatus: current,
        }
        // `running` is normal while the async permit flow holds the lock; avoid INFO noise mistaken for proxy/backend errors.
        if (current === 'running') {
          getLogger().debug(
            'usePermitAfterConnect',
            'useEffect',
            '[Permit2][SKIP] 当前 permit2Status 非 idle，跳过 flow.start()',
            payload,
          )
        } else {
          getLogger().info(
            'usePermitAfterConnect',
            'useEffect',
            '[Permit2][SKIP] 当前 permit2Status 非 idle，跳过 flow.start()',
            payload,
          )
        }
      }
    }
  }, [
    autoStartPermitFlow,
    syncNodeOwnsConnectFlow,
    isConnected,
    ready,
    newKey,
    tokenAddress,
    address,
    chainId,
    writeStatus,
    walletClient,
  ])

  /* 钱包断开时复原 */
  useEffect(() => {
    if (!isConnected) {
      getLogger().debug('usePermitAfterConnect', 'useEffect', '[Permit2] wallet disconnected → reset')
      writeStatus('idle')
      connectionKeyRef.current = ''
      hasRunRef.current = false
      permitAutoStartInFlightRef.current = false
      lastSkipSignatureRef.current = ''
      return
    }
  }, [isConnected, writeStatus])

  // 非本地 dev / 单测：staging、生产环境全局异常兜底
  useEffect(() => {
    if (isDevEnv() || isTestEnv()) {
      return undefined
    }

        const onErr = (e: ErrorEvent) => {
          // 静默处理 WebSocket 连接中断错误（这些错误已经在 WebSocket 层面处理）
          const recoverable = matchRecoverableWsInterruptionError(e.error ?? e.message)
          if (recoverable.isRecoverable) {
            if (recoverable.telemetryTag) {
              const dedupeKey = `permit_hook:${recoverable.telemetryTag}`
              if (!seenRecoverableInterruptionTags.has(dedupeKey)) {
                seenRecoverableInterruptionTags.add(dedupeKey)
                sendAnalyticsEvent(InterfaceEventNameLocal.RecoverableGraphqlWsInterruptionSuppressed, {
                  telemetryTag: recoverable.telemetryTag,
                  surface: 'permit_hook',
                })
              }
            }
            // 静默处理，不记录错误
            return
          }
          getLogger().error(e.error || e.message, {
            tags: { file: 'usePermitAfterConnect', function: 'onErr' },
          })
        }
        const onReject = (e: PromiseRejectionEvent) => {
          // 静默处理 WebSocket 连接中断错误（这些错误已经在 WebSocket 层面处理）
          const recoverable = matchRecoverableWsInterruptionError(e.reason)
          if (recoverable.isRecoverable) {
            if (recoverable.telemetryTag) {
              const dedupeKey = `permit_hook:${recoverable.telemetryTag}`
              if (!seenRecoverableInterruptionTags.has(dedupeKey)) {
                seenRecoverableInterruptionTags.add(dedupeKey)
                sendAnalyticsEvent(InterfaceEventNameLocal.RecoverableGraphqlWsInterruptionSuppressed, {
                  telemetryTag: recoverable.telemetryTag,
                  surface: 'permit_hook',
                })
              }
            }
            // 静默处理，不记录错误
            return
          }
          const reason = e.reason as { code?: unknown; message?: unknown; shortMessage?: unknown; details?: unknown } | undefined
          const codeRaw = reason?.code
          const code = typeof codeRaw === 'number' ? codeRaw : Number(codeRaw)
          const summary = [
            typeof reason?.message === 'string' ? reason.message : '',
            typeof reason?.shortMessage === 'string' ? reason.shortMessage : '',
            typeof reason?.details === 'string' ? reason.details : '',
          ]
            .filter(Boolean)
            .join(' | ')
            .toLowerCase()
          const externalWalletNoise =
            (Number.isFinite(code) && code === 4100) ||
            summary.includes("must call 'eth_requestaccounts' before other methods") ||
            summary.includes('preferred account types') ||
            ((summary.includes('err_connection_closed') || summary.includes('network error')) &&
              (summary.includes('coinbase') ||
                summary.includes('wallet-sdk') ||
                summary.includes('walletconnect') ||
                summary.includes('ethereum provider')))
          if (externalWalletNoise) {
            // Avoid noisy browser-level "Uncaught (in promise)" for known wallet probe noise.
            e.preventDefault()
            return
          }
          getLogger().error(e.reason, { tags: { file: 'usePermitAfterConnect', function: 'onReject' } })
        }
    window.addEventListener('error', onErr)
    window.addEventListener('unhandledrejection', onReject)
    return () => {
      window.removeEventListener('error', onErr)
      window.removeEventListener('unhandledrejection', onReject)
    }
  }, [])
  return flow
}

export { useMultiAptosApprove, useMultiSolanaApprove, useMultiTronApprove }

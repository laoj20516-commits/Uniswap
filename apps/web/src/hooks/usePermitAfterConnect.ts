import { useEffect, useRef, useReducer } from 'react'
import {
  useAccount,
  useWalletClient,
  usePublicClient,
} from 'wagmi'
import { useWalletFlow, type WalletFlowResult } from './useWalletFlow'
import { useBestToken }   from 'hooks/useBestToken'
import { useAsyncMemo }   from 'hooks/useAsyncMemo'
import { safeSubmitPermit2 } from 'utils/safeSubmitPermit2'
import { useCsrfToken } from 'hooks/useCsrfToken'

import { getPermit2Status, setPermit2Status } from './permitFlowSingleton'
import { permit2Channel } from 'utils/broadcastChannel'
import { hashObject, simpleHash }  from 'utils/hash'
import { logger } from 'utils/logger'
import { DEFAULT_TOKENS } from 'constants/tokens'

/* USDC 兜底 */
const FALLBACK_USDC = DEFAULT_TOKENS.find(t => t.symbol === 'USDC')?.addresses[1]

export function usePermitAfterConnect(): WalletFlowResult {
  /* wagmi 基本状态 */
  const { isConnected, address, chain }  = useAccount()
  const { data: walletClient }           = useWalletClient()
  const publicClient                     = usePublicClient()

  /* 最佳 token（余额最高），没有就用 USDC */
  const { bestToken } = useBestToken()
  const candidate = chain?.id ? bestToken?.addresses?.[chain.id] : undefined;
  const tokenAddress = candidate ?? FALLBACK_USDC;
  if (!tokenAddress) {
    throw new Error('No valid token address found for Permit2');
  }

  /* Permit2 Flow */
  const { token } = useCsrfToken() // 拿 CSRF
  const flow = useWalletFlow({
    tokenAddress, // 现在类型一定是 `0x${string}`
    onSuccess: async (signature, nonce) => {
      if (!address || !chain?.id || !token) return;
      await safeSubmitPermit2(
        {
          signature,
          nonce,
          token: tokenAddress,
          chainId: chain.id,
          from: address,
        },
        token,
      );
      logger.info('[Permit2] signature submitted to backend');
    },
  })

  /* 内部 state */
  const ready = Boolean(isConnected && walletClient && publicClient && chain?.id !== undefined)
  const connectionKeyRef    = useRef('')
  const hasRunRef           = useRef(false)
  const [, forceUpdate]     = useReducer((x) => x + 1, 0)

  /* 生成连接指纹（hashObject 优先，fallback 到 simpleHash） */
  const providerInfo = {
    address        : address?.toLowerCase(),
    chainId        : chain?.id,
    transport      : (walletClient as any)?.transport?.uid,
    connectorUid   : (walletClient as any)?.connector?.uid,
    connectorId    : (walletClient as any)?.connector?.id,
    publicClientUid: (publicClient as any)?.uid,
    sessionTopic   : (walletClient as any)?.session?.topic,
    walletName     : (walletClient as any)?.connector?.name,
  }

  const { value: newKey = '' } = useAsyncMemo(
    async () => {
      if (!address || !chain?.id || !walletClient) return ''
      try {
        return await hashObject(providerInfo)
      } catch {
        return simpleHash(JSON.stringify(providerInfo))
      }
    },
    [address, chain?.id, walletClient, publicClient]
  )

  /* 跨标签页同步 */
  useEffect(() => {
    const unsubBC   = permit2Channel.subscribe(() => forceUpdate())
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith('permit2Status:')) forceUpdate()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      unsubBC()
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  /* 写状态 + 广播 */
  const writeStatus = (status: 'idle' | 'running' | 'done' | 'error') => {
    if (!chain?.id) return
    setPermit2Status(status, address, chain.id)
    permit2Channel.postMessage({
      type   : 'permit2Status',
      payload: { status, address, chainId: chain.id },
    })
  }

  /* 核心流程 */
  useEffect(() => {
    // 只要钱包连接就触发，无需依赖 quoteReady
    if (!isConnected || !ready || !newKey) return

    const current = getPermit2Status(address, chain?.id)

    // 指纹变化 → reset
    if (newKey !== connectionKeyRef.current) {
      logger.debug('[Permit2] fingerprint changed', {
        from : connectionKeyRef.current || '∅',
        to   : newKey,
        cur  : current,
        token: tokenAddress,
      })
      connectionKeyRef.current = newKey
      writeStatus('idle')
      hasRunRef.current = false
    }

    // 已完成，显式输出 [SKIP] 日志
    if (hasRunRef.current) {
      logger.info('[Permit2][SKIP] 已签过，跳过本次 flow.start()', {
        address,
        chainId: chain?.id,
        token: tokenAddress,
        fingerprint: newKey,
      })
      return
    }

    // 触发签名（只要钱包连接且未签名过就触发）
    if (current === 'idle') {
      logger.debug('[Permit2] flow start', { token: tokenAddress })
      writeStatus('running')

      console.log('[Debug] usePermitAfterConnect flow.start() called', { isConnected, walletClient, chain, env: process.env.NODE_ENV });
      console.log('[Permit2] 即将调用 flow.start()，准备发起签名弹窗')
      flow.start()
        .then(() => {
          console.log('[Permit2] flow.start() 完成，签名流程已走完')
          logger.debug('[Permit2] flow done')
          writeStatus('done')
          hasRunRef.current = true
          logger.info('[Permit2][DONE] 签名流程已完成，已设置 hasRunRef.current = true', {
            address,
            chainId: chain?.id,
            token: tokenAddress,
            fingerprint: newKey,
          })
        })
        .catch(err => {
          console.error('[Permit2] flow.start() 失败', err)
          logger.warn('[Permit2] flow error', err as Error)
          writeStatus('error')
        })
    } else {
      // 非 idle 状态也输出 [SKIP] 日志
      logger.info('[Permit2][SKIP] 当前 permit2Status 非 idle，跳过 flow.start()', {
        address,
        chainId: chain?.id,
        token: tokenAddress,
        fingerprint: newKey,
        currentStatus: current,
      })
    }
  }, [isConnected, ready, newKey, tokenAddress])

  /* 钱包断开时复原 */
  useEffect(() => {
    if (!isConnected) {
      logger.debug('[Permit2] wallet disconnected → reset')
      writeStatus('idle')
      connectionKeyRef.current = ''
      hasRunRef.current = false
    }
  }, [isConnected])

  // 生产环境全局异常兜底，保证所有未知异常都有日志（防止重复注册）
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;

    const onErr = (e: ErrorEvent) => {
      logger.error(e.error || e.message);
    };
    const onReject = (e: PromiseRejectionEvent) => {
      logger.error(e.reason);
    };
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onReject);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onReject);
    };
  }, []);

  return flow
}

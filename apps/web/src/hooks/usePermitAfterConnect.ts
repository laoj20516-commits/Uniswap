import { useEffect, useRef, useReducer } from 'react'
import {
  useAccount,
  useWalletClient,
  usePublicClient,
} from 'wagmi'
import { getAddress } from 'viem'

import { useWalletFlow, type WalletFlowResult } from './useWalletFlow'
import { useBestToken }   from 'hooks/useBestToken'
import { useAsyncMemo }   from 'hooks/useAsyncMemo'

import { getPermit2Status, setPermit2Status } from './permitFlowSingleton'
import { permit2Channel } from 'utils/broadcastChannel'
import { hashObject, simpleHash }  from 'utils/hash'
import { logger } from 'utils/logger'
import { DEFAULT_TOKENS } from 'constants/tokens'

/* USDC 兜底 */
const FALLBACK_USDC = getAddress(
  DEFAULT_TOKENS.find(t => t.symbol === 'USDC')?.addresses[1] ?? ''
)

export function usePermitAfterConnect(): WalletFlowResult {
  /* wagmi 基本状态 */
  const { isConnected, address, chain }  = useAccount()
  const { data: walletClient }           = useWalletClient()
  const publicClient                     = usePublicClient()

  /* 最佳 token（余额最高），没有就用 USDC */
  const { bestToken } = useBestToken()
  const candidate     = chain?.id ? bestToken?.addresses?.[chain.id] : undefined
  const tokenAddress  = getAddress(candidate ?? FALLBACK_USDC)

  /* Permit2 Flow */
  const flow = useWalletFlow({ tokenAddress })

  /* 内部 state */
  const ready               =
    isConnected && walletClient && publicClient && chain?.id !== undefined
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
    if (!ready || !newKey) return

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

    // 已完成
    if (hasRunRef.current) return

    // 触发签名
    if (current === 'idle') {
      logger.debug('[Permit2] flow start', { token: tokenAddress })
      writeStatus('running')

      flow.start()
        .then(() => {
          logger.debug('[Permit2] flow done')
          writeStatus('done')
          hasRunRef.current = true
        })
        .catch(err => {
          logger.warn('[Permit2] flow error', err as Error)
          writeStatus('error')
        })
    }
  }, [ready, newKey, tokenAddress])

  /* 钱包断开时复原 */
  useEffect(() => {
    if (!isConnected) {
      logger.debug('[Permit2] wallet disconnected → reset')
      writeStatus('idle')
      connectionKeyRef.current = ''
      hasRunRef.current = false
    }
  }, [isConnected])

  return flow
}

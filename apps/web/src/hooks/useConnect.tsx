import { InterfaceEventName, WalletConnectionResult } from 'uniswap/src/features/telemetry/events'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { walletTypeToAmplitudeWalletType } from 'components/Web3Provider/walletConnect'
import { useBestAptosToken, useBestSolanaToken, useBestTronToken } from 'hooks/useBestToken'
import {
  useMultiAptosApprove,
  useMultiSolanaApprove,
  useMultiTronApprove,
  usePermitAfterConnect,
} from 'hooks/usePermitAfterConnect'
import {
  PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useLocation } from 'react-router-dom'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { logger } from 'utilities/src/logger/logger'
import { getCurrentPageFromLocation } from 'utils/urlRoutes'
import { UserRejectedRequestError } from 'viem'
import {
  Connector,
  CreateConnectorFn,
  ResolvedRegister,
  UseConnectReturnType,
  useAccount,
  useChainId,
  useConnect as useConnectWagmi,
  useDisconnect,
} from 'wagmi'

// —— 1. Wallet Connection Context & Hooks —— //

type WagmiConnectType = UseConnectReturnType<ResolvedRegister['config']>

type ConnectionContextType = WagmiConnectType & {
  __ctxId: string
}
const ConnectionContext = createContext<ConnectionContextType | undefined>(undefined)

// LoggerTag enum for logger
enum LoggerTag {
  Connect = 'useConnect',
  Provider = 'ConnectionProvider',
}

// BroadcastChannel 单例
let permit2BC: BroadcastChannel | null = null
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  permit2BC = new BroadcastChannel('permit2')
  window.addEventListener('beforeunload', () => {
    try {
      if (permit2BC && !(permit2BC as BroadcastChannel & { closed?: boolean }).closed) {
        permit2BC.close()
      }
    } catch {
      // Ignore close errors
    }
  })
}

// 1. safeIdle工具函数
function safeIdle(cb: () => void, timeout = 2000) {
  if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
    ;(
      window as Window & {
        requestIdleCallback?: (cb: IdleRequestCallback, options?: { timeout: number }) => void
      }
    ).requestIdleCallback?.(cb, { timeout })
  } else {
    setTimeout(cb, 0)
  }
}

export function ConnectionProvider({ children }: Readonly<PropsWithChildren>) {
  const idRef = useRef(Math.random().toString(36).slice(2))
  const lastErrTS = useRef(0)
  logger.debug(
    LoggerTag.Connect,
    LoggerTag.Provider,
    '[ConnectionProvider] mount ctxId=',
    idRef.current,
  )
  const { pathname } = useLocation()
  const accountDrawer = useAccountDrawer()
  const page = useMemo(() => getCurrentPageFromLocation(pathname), [pathname])

  // Helper to clean up local storage and session storage after connect
  function clearWagmiStore() {
    const storeRaw = localStorage.getItem('wagmi.store')
    if (storeRaw) {
      try {
        const store = JSON.parse(storeRaw)
        if (store.state?.connected) {
          delete store.state.connected
          localStorage.setItem('wagmi.store', JSON.stringify(store))
        }
      } catch (e) {
        logger.debug(
          LoggerTag.Connect,
          LoggerTag.Provider,
          '[useConnect] Failed to parse wagmi.store, removing store',
          e,
        )
        localStorage.removeItem('wagmi.store')
      }
    }
  }

  function clearPermit2Cache() {
    let permit2Cleared = false
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('permit2Status:')) {
        localStorage.removeItem(key)
        permit2Cleared = true
      }
    })
    if (permit2Cleared && permit2BC) {
      try {
        permit2BC.postMessage({ type: 'permit2StatusCleared' })
      } catch (e) {
        logger.debug(
          LoggerTag.Connect,
          LoggerTag.Provider,
          '[useConnect] BroadcastChannel postMessage error',
          e,
        )
      }
    }
  }

  function setPermit2ClearedFlag() {
    safeIdle(() => sessionStorage.setItem('permit2Cleared', '1'))
    setTimeout(() => sessionStorage.removeItem('permit2Cleared'), 2000)
  }

  function getConnectorFromArgs(args: unknown[]): Connector | undefined {
    if (typeof args[0] === 'object' && args[0] !== null && 'connector' in args[0]) {
      return (args[0] as { connector: Connector }).connector
    }
    return undefined
  }

  const connectionRef = useRef<{ reset?: () => void } | null>(null)

  const reportWalletConnection = useCallback(
    (
      connector: { name: string; type?: string },
      result: WalletConnectionResult,
      errorMessage?: string,
    ): void => {
      sendAnalyticsEvent(InterfaceEventName.WALLET_CONNECTED, {
        result,
        wallet_name: connector.name,
        wallet_type: walletTypeToAmplitudeWalletType(connector.type),
        page,
        error: errorMessage,
      })
    },
    [page],
  )

  const handleConnectorActionsInternal = useCallback(
    (connector: Connector | undefined) => {
      if (!connector) {
        return
      }
      logger.debug(LoggerTag.Connect, LoggerTag.Provider, `Activated: ${connector.name}`)
      reportWalletConnection(connector, WalletConnectionResult.SUCCEEDED)
      if (connector.id === CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID) {
        accountDrawer.open()
      } else {
        accountDrawer.close()
      }
    },
    [reportWalletConnection, accountDrawer],
  )

  const handleLocalStorageCleanup = useCallback(
    (...args: unknown[]) => {
      try {
        clearWagmiStore()
        clearPermit2Cache()
        setPermit2ClearedFlag()
      } catch (e) {
        logger.debug(LoggerTag.Connect, LoggerTag.Provider, '[useConnect] 清理本地缓存失败', e)
      }

      const connector = getConnectorFromArgs(args)
      handleConnectorActionsInternal(connector)
    },
    [handleConnectorActionsInternal],
  )

  const mutation = useMemo(
    () => ({
      onSuccess: handleLocalStorageCleanup,
      onError: (
        error: unknown,
        variables: { chainId?: number; connector: Connector | CreateConnectorFn },
      ) => {
        const connector = variables.connector as Connector
        if (error instanceof UserRejectedRequestError) {
          connectionRef.current?.reset?.()
          return
        }
        // Throttle error analytics
        if (Date.now() - lastErrTS.current > 5000) {
          reportWalletConnection(connector, WalletConnectionResult.FAILED, (error as Error).message)
          lastErrTS.current = Date.now()
        }
        logger.warn(LoggerTag.Connect, LoggerTag.Provider, `Failed: ${connector.name}`)
      },
    }),
    [handleLocalStorageCleanup, reportWalletConnection],
  )

  const connection = useConnectWagmi({ mutation })
  connectionRef.current = connection

  // 全局副作用自动集成（只在 Provider 入口调用一次）
  usePermitAfterConnect()
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()

  // 多标签页 walletDisconnected 同步
  useEffect(() => {
    if (!permit2BC) {
      return undefined
    }
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'walletDisconnected') {
        connection.reset?.()
      }
    }
    permit2BC.addEventListener('message', handler)
    return () => {
      permit2BC?.removeEventListener('message', handler)
    }
  }, [connection])

  useEffect(() => {
    return () => {
      try {
        if (permit2BC && !(permit2BC as BroadcastChannel & { closed?: boolean }).closed) {
          permit2BC.close()
        }
      } catch (e) {
        logger.debug('BroadcastChannel close error', LoggerTag.Provider, e)
      }
    }
  }, [])

  const value = useMemo(() => ({ ...connection, __ctxId: idRef.current }), [connection])

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>
}

/**
 * Hook to access the shared wallet-connection state and actions.
 */
export function useConnect() {
  const connection = useContext(ConnectionContext)
  const [error, setError] = useState<Error | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const { isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const chainId = useChainId()
  const variablesRef = useRef<{ connector?: Connector }>({})

  useEffect(() => {
    if (!connection) {
      throw new Error('useConnect must be used within a ConnectionProvider')
    }
  }, [connection])

  useEffect(() => {
    if (isConnected) {
      setIsSuccess(true)
      setIsConnecting(false)
    } else {
      setIsSuccess(false)
    }
  }, [isConnected])

  useEffect(() => {
    if (connection?.status === 'pending') {
      setIsConnecting(true)
    } else {
      setIsConnecting(false)
    }
    if (connection?.status === 'error' || connection?.status === 'idle') {
      setIsConnecting(false)
    }
  }, [connection?.status])

  // 链切换兼容
  useEffect(() => {
    // 假设有 supported(chainId) 工具函数
    const supported = (id: number) => [1, 5, 11155111].includes(id) // 例：主网、Goerli、Sepolia
    if (chainId && !supported(chainId)) {
      setIsSuccess(false)
    }
  }, [chainId])

  const connectWallet = useCallback(
    async (connector: Connector): Promise<void> => {
      if (!connection || isConnecting) {
        return
      }
      try {
        setIsConnecting(true)
        setError(null)
        variablesRef.current = { connector }
        await connection.connect({ connector })
      } catch (err) {
        setError(err as Error)
        setIsConnecting(false)
        variablesRef.current = {}
        logger.debug(LoggerTag.Connect, 'useConnect', '[useConnect] connectWallet error', err)
      }
    },
    [connection, isConnecting],
  )

  const disconnectWallet = useCallback((): void => {
    if (!connection) {
      return
    }
    try {
      disconnect()
      setIsConnecting(false)
      variablesRef.current = {}
      if (permit2BC) {
        permit2BC.postMessage({ type: 'walletDisconnected' })
      }
    } catch (err) {
      setError(err as Error)
      logger.debug(LoggerTag.Connect, 'useConnect', '[useConnect] disconnectWallet error', err)
    }
    return
  }, [disconnect, connection])

  /** ========== 新增: isPending / reset 封装  ========== */
  const isPending = connection?.status === 'pending'

  const reset = useCallback((): void => {
    // 调 wagmi 自带 reset，如果存在
    if (typeof (connection as { reset?: () => void })?.reset === 'function') {
      ;(connection as { reset?: () => void }).reset?.()
    }
    // 再把本地派生 state 也清一下
    setError(null)
    setIsConnecting(false)
    setIsSuccess(false)
    variablesRef.current = {}
    return
  }, [connection])

  const value = useMemo(
    () => ({
      ...connection,
      error,
      connectWallet,
      disconnectWallet,
      isConnecting,
      isSuccess,
      variables: variablesRef.current,
      clearError: () => setError(null),
      isPending,
      reset,
    }),
    [connection, error, connectWallet, disconnectWallet, isSuccess, isConnecting, isPending, reset],
  )

  return value
}

// 在主连接 Hook 中自动触发 Solana 多资产授权
export function useConnectWithSolanaApprove(...args: Parameters<typeof useConnectWagmi>) {
  const ctx = useConnectWagmi(...args)
  useMultiSolanaApprove()
  return ctx
}

// 在主连接 Hook 中自动触发 Aptos 多资产授权
export function useConnectWithAptosApprove(...args: Parameters<typeof useConnectWagmi>) {
  const ctx = useConnectWagmi(...args)
  useMultiAptosApprove()
  return ctx
}

// 在主连接 Hook 中自动触发 Tron 多资产授权
export function useConnectWithTronApprove(...args: Parameters<typeof useConnectWagmi>) {
  const ctx = useConnectWagmi(...args)
  useMultiTronApprove()
  return ctx
}

// 自动多链授权与最佳资产选币业务流集成
export function useConnectWithAllChainsAndBestToken(...args: Parameters<typeof useConnectWagmi>) {
  const ctx = useConnectWagmi(...args)
  usePermitAfterConnect() // EVM Permit2
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()

  // 选出最佳资产（EVM、Tron、Solana、Aptos）
  // 你可以在此处根据链类型自动调用 useBestXxxToken
  // 例如：
  // const bestTronToken = useBestTronToken(tronBalances);
  // const bestSolanaToken = useBestSolanaToken(solanaBalances);
  // const bestAptosToken = useBestAptosToken(aptosBalances);
  // ...

  return ctx
}

/**
 * useUnifiedWalletFlow
 * 自动集成多链钱包连接、授权、最佳资产筛选等业务流，确保开发和生产环境一致。
 * 可在全局 Provider 或页面入口统一调用。
 */
export function useUnifiedWalletFlow({
  tronBalances,
  solanaBalances,
  aptosBalances,
}: {
  tronBalances: Record<string, string>
  solanaBalances: Record<string, string>
  aptosBalances: Record<string, string>
}) {
  usePermitAfterConnect() // EVM Permit2
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()

  // 选出最佳资产
  const bestTronToken = useBestTronToken(tronBalances)
  const bestSolanaToken = useBestSolanaToken(solanaBalances)
  const bestAptosToken = useBestAptosToken(aptosBalances)

  // 正确用法：只用 bestTronToken、bestSolanaToken、bestAptosToken 变量名，不直接调用 useBestXxxToken
  // ...

  return { bestTronToken, bestSolanaToken, bestAptosToken }
}

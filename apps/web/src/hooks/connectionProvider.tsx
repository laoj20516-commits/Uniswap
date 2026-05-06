import { InterfaceEventName, WalletConnectionResult } from 'uniswap/src/features/telemetry/events'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { walletTypeToAmplitudeWalletType } from 'components/Web3Provider/walletConnect'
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
  useEffect,
  useMemo,
  useRef,
} from 'react'
import { useLocation } from 'react-router-dom'
import { useWagmiConnect } from 'hooks/wagmiHooks'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { getLogger } from 'utilities/src/logger/logger'
import { getCurrentPageFromLocation } from 'utils/urlRoutes'
import { UserRejectedRequestError } from 'viem'
import type { Connector, CreateConnectorFn, ResolvedRegister, UseConnectReturnType } from 'wagmi'

export type WagmiConnectType = UseConnectReturnType<ResolvedRegister['config']>

export type ConnectionContextType = WagmiConnectType & {
  __ctxId: string
}

export const ConnectionContext = createContext<ConnectionContextType | undefined>(undefined)

export enum ConnectionLoggerTag {
  Connect = 'useConnect',
  Provider = 'ConnectionProvider',
}

function isMetamaskPendingRequestError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === -32002
  )
}

function isUserRejectedWalletError(error: unknown): boolean {
  if (error instanceof UserRejectedRequestError) {
    return true
  }
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false
  }
  const rawCode = (error as { code?: unknown }).code
  const code = typeof rawCode === 'number' ? rawCode : Number(rawCode)
  return Number.isFinite(code) && code === 4001
}

/** WalletConnect v2: session proposal TTL elapsed before approval (handled here, not in global unhandledrejection). */
function isWalletConnectProposalExpiredError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return message.toLowerCase().includes('proposal expired')
}

let walletConnectionBC: BroadcastChannel | null = null
let walletConnectionBeforeUnloadRegistered = false

/**
 * 懒创建：避免在 Jest 执行 `setupTests.core` 的 BroadcastChannel polyfill **之前** 就执行模块顶层 `new BroadcastChannel`，
 * 导致 `permit2BC` 一直为 null 或拿到不可用的实现。
 */
function ensureWalletConnectionBroadcastChannel(): BroadcastChannel | null {
  if (walletConnectionBC && !(walletConnectionBC as BroadcastChannel & { closed?: boolean }).closed) {
    return walletConnectionBC
  }
  walletConnectionBC = null
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
    return null
  }
  try {
    walletConnectionBC = new BroadcastChannel('wallet-connection')
  } catch {
    return null
  }
  if (!walletConnectionBeforeUnloadRegistered) {
    walletConnectionBeforeUnloadRegistered = true
    window.addEventListener('beforeunload', () => {
      try {
        if (walletConnectionBC && !(walletConnectionBC as BroadcastChannel & { closed?: boolean }).closed) {
          walletConnectionBC.close()
        }
      } catch {
        // Ignore close errors
      }
    })
  }
  return walletConnectionBC
}

export function postWalletDisconnectedToPermitChannel(): void {
  const ch = ensureWalletConnectionBroadcastChannel()
  if (ch) {
    ch.postMessage({ type: 'walletDisconnected' })
  }
}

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
  getLogger().debug(
    ConnectionLoggerTag.Connect,
    ConnectionLoggerTag.Provider,
    '[ConnectionProvider] mount ctxId=',
    idRef.current,
  )
  const { pathname } = useLocation()
  const accountDrawer = useAccountDrawer()
  const page = useMemo(() => getCurrentPageFromLocation(pathname), [pathname])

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
        getLogger().debug(
          ConnectionLoggerTag.Connect,
          ConnectionLoggerTag.Provider,
          '[useConnect] Failed to parse wagmi.store, removing store',
          e,
        )
        localStorage.removeItem('wagmi.store')
      }
    }
  }

  function clearPermit2Cache() {
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('permit2Status:')) {
        localStorage.removeItem(key)
      }
    })
  }

  function setPermit2ClearedFlag() {
    safeIdle(() => sessionStorage.setItem('permit2Cleared', '1'))
    setTimeout(() => sessionStorage.removeItem('permit2Cleared'), 2000)
  }

  function getConnectorFromArgs(args: unknown[]): Connector | undefined {
    for (const arg of args) {
      if (typeof arg !== 'object' || arg === null || !('connector' in arg)) {
        continue
      }
      const c = (arg as { connector: Connector | CreateConnectorFn }).connector
      if (typeof c === 'function') {
        continue
      }
      return c as Connector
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
      getLogger().debug(ConnectionLoggerTag.Connect, ConnectionLoggerTag.Provider, `Activated: ${connector.name}`)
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
        getLogger().debug(ConnectionLoggerTag.Connect, ConnectionLoggerTag.Provider, '[useConnect] 清理本地缓存失败', e)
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
        if (isUserRejectedWalletError(error)) {
          connectionRef.current?.reset?.()
          getLogger().info(
            ConnectionLoggerTag.Connect,
            ConnectionLoggerTag.Provider,
            `[useConnect] User rejected wallet request: ${connector.name}`,
          )
          return
        }
        if (isWalletConnectProposalExpiredError(error)) {
          connectionRef.current?.reset?.()
          getLogger().debug(
            ConnectionLoggerTag.Connect,
            ConnectionLoggerTag.Provider,
            `[useConnect] WalletConnect proposal expired: ${connector.name}`,
          )
          return
        }
        if (isMetamaskPendingRequestError(error)) {
          getLogger().info(
            ConnectionLoggerTag.Connect,
            ConnectionLoggerTag.Provider,
            `[useConnect] Pending wallet permission request: ${connector.name}`,
          )
          return
        }
        if (Date.now() - lastErrTS.current > 5000) {
          reportWalletConnection(connector, WalletConnectionResult.FAILED, (error as Error).message)
          lastErrTS.current = Date.now()
        }
        getLogger().warn(ConnectionLoggerTag.Connect, ConnectionLoggerTag.Provider, `Failed: ${connector.name}`)
      },
    }),
    [handleLocalStorageCleanup, reportWalletConnection],
  )

  const connection = useWagmiConnect({ mutation })
  connectionRef.current = connection

  usePermitAfterConnect()
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()

  useEffect(() => {
    const ch = ensureWalletConnectionBroadcastChannel()
    if (!ch) {
      return undefined
    }
    const handler = (e: MessageEvent) => {
      if (e.data?.type === 'walletDisconnected') {
        connection.reset?.()
      }
    }
    ch.addEventListener('message', handler)
    return () => {
      ch.removeEventListener('message', handler)
    }
  }, [connection])

  useEffect(() => {
    return () => {
      try {
        if (walletConnectionBC && !(walletConnectionBC as BroadcastChannel & { closed?: boolean }).closed) {
          walletConnectionBC.close()
        }
        walletConnectionBC = null
      } catch (e) {
        getLogger().debug('BroadcastChannel close error', ConnectionLoggerTag.Provider, e)
      }
    }
  }, [])

  const value = useMemo(() => ({ ...connection, __ctxId: idRef.current }), [connection])

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>
}

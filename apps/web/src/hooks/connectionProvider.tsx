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
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { getLogger } from 'utilities/src/logger/logger'
import { getCurrentPageFromLocation } from 'utils/urlRoutes'
import { UserRejectedRequestError } from 'viem'
import type { Connector, CreateConnectorFn, ResolvedRegister, UseConnectReturnType } from 'wagmi'
/** This module must not export `useConnect` — see `useConnect.tsx`. Named import only. */
import { useConnect as wagmiUseConnect } from 'wagmi'

export type WagmiConnectType = UseConnectReturnType<ResolvedRegister['config']>

export type ConnectionContextType = WagmiConnectType & {
  __ctxId: string
}

export const ConnectionContext = createContext<ConnectionContextType | undefined>(undefined)

export enum ConnectionLoggerTag {
  Connect = 'useConnect',
  Provider = 'ConnectionProvider',
}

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

export function postWalletDisconnectedToPermitChannel(): void {
  if (permit2BC) {
    permit2BC.postMessage({ type: 'walletDisconnected' })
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
        getLogger().debug(
          ConnectionLoggerTag.Connect,
          ConnectionLoggerTag.Provider,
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
        if (error instanceof UserRejectedRequestError) {
          connectionRef.current?.reset?.()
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

  const connection = wagmiUseConnect({ mutation })
  connectionRef.current = connection

  usePermitAfterConnect()
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()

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
        getLogger().debug('BroadcastChannel close error', ConnectionLoggerTag.Provider, e)
      }
    }
  }, [])

  const value = useMemo(() => ({ ...connection, __ctxId: idRef.current }), [connection])

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>
}

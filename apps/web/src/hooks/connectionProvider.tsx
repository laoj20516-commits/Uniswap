import { InterfaceEventName, WalletConnectionResult } from 'uniswap/src/features/telemetry/events'
import { markCoinbaseSessionHint } from 'components/Web3Provider/coinbaseSessionHint'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { walletTypeToAmplitudeWalletType } from 'components/Web3Provider/walletConnect'
import {
  clearPermit2Cache,
  clearWagmiConnectedSnapshotOnConnectSuccess,
  setPermit2ClearedFlag,
} from 'connection/walletSessionCleanup'
import {
  closeWalletConnectionBroadcastChannel,
  ensureWalletConnectionBroadcastChannel,
  postWalletDisconnectedToPermitChannel,
} from 'connection/walletConnectionChannel'
import {
  useMultiAptosApprove,
  useMultiSolanaApprove,
  useMultiTronApprove,
  usePermitAfterConnect,
} from 'hooks/usePermitAfterConnect'
import { useFundLocalAnvilWalletOnConnect } from 'hooks/useFundLocalAnvilWalletOnConnect'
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
import { isLocalAnvilForkEnabled } from 'uniswap/src/features/providers/localAnvilRpc'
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

export { postWalletDisconnectedToPermitChannel }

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

function getWalletConnectErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? '')
}

/** WalletConnect v2: session proposal TTL elapsed before approval (handled here, not in global unhandledrejection). */
function isWalletConnectProposalExpiredError(error: unknown): boolean {
  return getWalletConnectErrorMessage(error).toLowerCase().includes('proposal expired')
}

/** WalletConnect v2: stale pairing cleared mid-handshake — retry path lives in runWalletConnectUserConnect. */
function isWalletConnectConnectionResetError(error: unknown): boolean {
  return getWalletConnectErrorMessage(error).toLowerCase().includes('connection request reset')
}

/**
 * Coinbase Wallet SDK Smart Wallet: `window.open` returned null (blocked / lost user activation).
 * Handled at the connect mutation boundary so the UI can reset; do not open popups from mount reconnect.
 */
function isCoinbasePopupFailedError(error: unknown): boolean {
  return getWalletConnectErrorMessage(error).toLowerCase().includes('pop up window failed to open')
}

/** Permit / multi-chain approve side effects — isolated so ConnectionProvider render stays context-only. */
function ConnectionProviderPermitEffects(): null {
  usePermitAfterConnect()
  useMultiTronApprove()
  useMultiSolanaApprove()
  useMultiAptosApprove()
  return null
}

/** Local Anvil: fund connected EOA after connect (Portfolio eth_getBalance parity). */
function ConnectionProviderLocalAnvilEffects(): null {
  useFundLocalAnvilWalletOnConnect()
  return null
}

export function ConnectionProvider({ children }: Readonly<PropsWithChildren>) {
  const idRef = useRef(Math.random().toString(36).slice(2))
  const lastErrTS = useRef(0)
  useEffect(() => {
    getLogger().debug(
      ConnectionLoggerTag.Connect,
      ConnectionLoggerTag.Provider,
      '[ConnectionProvider] mount ctxId=',
      idRef.current,
    )
  }, [])
  const { pathname } = useLocation()
  const accountDrawer = useAccountDrawer()
  const page = useMemo(() => getCurrentPageFromLocation(pathname), [pathname])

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
      if (connector.id === CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID) {
        markCoinbaseSessionHint()
      }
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
        clearWagmiConnectedSnapshotOnConnectSuccess()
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
        if (isWalletConnectConnectionResetError(error)) {
          connectionRef.current?.reset?.()
          getLogger().info(
            ConnectionLoggerTag.Connect,
            ConnectionLoggerTag.Provider,
            `[useConnect] WalletConnect connection request reset (stale pairing): ${connector.name}`,
          )
          return
        }
        if (isCoinbasePopupFailedError(error)) {
          connectionRef.current?.reset?.()
          getLogger().warn(
            ConnectionLoggerTag.Connect,
            ConnectionLoggerTag.Provider,
            `[useConnect] Coinbase Wallet popup failed to open. Local dev: allow popups for ${typeof window !== 'undefined' ? window.location.origin : 'this origin'}, or connect via MetaMask / injected wallet / Anvil mock connector (REACT_APP_LOCAL_ANVIL_FORK). Retry from a direct click on Connect.`,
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
      closeWalletConnectionBroadcastChannel()
    }
  }, [])

  const value = useMemo(() => ({ ...connection, __ctxId: idRef.current }), [connection])

  return (
    <ConnectionContext.Provider value={value}>
      <ConnectionProviderPermitEffects />
      {isLocalAnvilForkEnabled() ? <ConnectionProviderLocalAnvilEffects /> : null}
      {children}
    </ConnectionContext.Provider>
  )
}

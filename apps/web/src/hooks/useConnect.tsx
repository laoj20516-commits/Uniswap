import {
  ConnectionContext,
  ConnectionLoggerTag,
  postWalletDisconnectedToPermitChannel,
} from 'hooks/connectionProvider'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { Connector } from 'wagmi'
import { useAccount, useDisconnect } from 'wagmi'
import { getLogger } from 'utilities/src/logger/logger'
import { runWalletConnectUserConnect } from 'connection/walletConnectConnectorInvocation'
import { isWalletConnectConnectorId } from 'connection/walletConnectLifecycleCleanup'
import { traceConnectorFlow } from 'connection/connectorTrace'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'

function isMetamaskPendingRequestError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === -32002
  )
}

function getErrorCode(error: unknown): number | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null
  }
  const rawCode = (error as { code?: unknown }).code
  const code = typeof rawCode === 'number' ? rawCode : Number(rawCode)
  return Number.isFinite(code) ? code : null
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message
    if (typeof message === 'string') {
      return message
    }
  }
  return String(error ?? '')
}

function getErrorData(error: unknown): unknown {
  if (typeof error !== 'object' || error === null || !('data' in error)) {
    return undefined
  }
  return (error as { data?: unknown }).data
}

function toWalletConnectError(error: unknown): Error {
  if (error instanceof Error) {
    return error
  }

  const message = getErrorMessage(error) || 'Wallet connection failed'
  const normalized = new Error(message)
  const code = getErrorCode(error)
  const data = getErrorData(error)

  if (code !== null) {
    ;(normalized as Error & { code?: number }).code = code
  }
  if (data !== undefined) {
    ;(normalized as Error & { data?: unknown }).data = data
  }

  return normalized
}

function isCoinbaseUnauthorizedBeforeRequest(error: unknown): boolean {
  return (
    getErrorCode(error) === 4100 &&
    getErrorMessage(error).toLowerCase().includes("must call 'eth_requestaccounts' before other methods")
  )
}

function isCoinbaseConnector(connector: Connector): boolean {
  return (
    connector.id === CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID || connector.type === 'coinbaseWallet'
  )
}

async function requestAccountsForCoinbaseConnector(connector: Connector): Promise<void> {
  traceConnectorFlow(connector.id, 'requestAccounts', 'start')
  const provider = await connector.getProvider?.()
  if (
    typeof provider === 'object' &&
    provider !== null &&
    'request' in provider &&
    typeof (provider as { request?: unknown }).request === 'function'
  ) {
    await (provider as { request: (args: { method: string }) => Promise<unknown> }).request({
      method: 'eth_requestAccounts',
    })
    traceConnectorFlow(connector.id, 'requestAccounts', 'ok')
    return
  }
  traceConnectorFlow(connector.id, 'requestAccounts', 'error', { reason: 'provider.request unavailable' })
}

export { ConnectionProvider } from 'hooks/connectionProvider'
export type { ConnectionContextType, WagmiConnectType } from 'hooks/connectionProvider'
export { ConnectionLoggerTag } from 'hooks/connectionProvider'
export {
  useConnectWithAllChainsAndBestToken,
  useConnectWithAptosApprove,
  useConnectWithSolanaApprove,
  useConnectWithTronApprove,
  useUnifiedWalletFlow,
} from 'hooks/wagmiConnectWrappers'

/**
 * Hook to access the shared wallet-connection state and actions.
 * (`wagmi`’s `useConnect` lives in `connectionProvider.tsx` / `wagmiConnectWrappers.tsx` only — this file exports the app hook of the same name; keeping them separate fixes Jest/SWC binding the wrong function.)
 */
export function useConnect() {
  const connection = useContext(ConnectionContext)
  if (connection === undefined) {
    throw new Error('useConnect must be used within a ConnectionProvider')
  }

  const [error, setError] = useState<Error | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [isSuccess, setIsSuccess] = useState(false)
  const { isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const variablesRef = useRef<{ connector?: Connector }>({})
  const connectInFlightRef = useRef(false)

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

  const connectWallet = useCallback(
    async (connector: Connector): Promise<void> => {
      if (!connection || isConnecting || connectInFlightRef.current) {
        return
      }
      connectInFlightRef.current = true
      try {
        setIsConnecting(true)
        setError(null)
        variablesRef.current = { connector }
        traceConnectorFlow(connector.id, 'connect', 'start')
        if (isWalletConnectConnectorId(connector.id)) {
          await runWalletConnectUserConnect(() => Promise.resolve(connection.connect({ connector })))
        } else {
          await connection.connect({ connector })
        }
        traceConnectorFlow(connector.id, 'connect', 'ok')
      } catch (err) {
        traceConnectorFlow(connector.id, 'connect', 'error', { message: getErrorMessage(err), code: getErrorCode(err) })
        let finalError = err
        if (isCoinbaseConnector(connector) && isCoinbaseUnauthorizedBeforeRequest(err)) {
          try {
            traceConnectorFlow(connector.id, 'connect', 'recover', { strategy: 'requestAccountsThenRetryConnect' })
            await requestAccountsForCoinbaseConnector(connector)
            traceConnectorFlow(connector.id, 'connect', 'start', { retry: true })
            if (isWalletConnectConnectorId(connector.id)) {
              await runWalletConnectUserConnect(() => Promise.resolve(connection.connect({ connector })))
            } else {
              await connection.connect({ connector })
            }
            traceConnectorFlow(connector.id, 'connect', 'ok', { retry: true })
            return
          } catch (retryError) {
            traceConnectorFlow(connector.id, 'connect', 'error', {
              retry: true,
              message: getErrorMessage(retryError),
              code: getErrorCode(retryError),
            })
            finalError = retryError
          }
        }
        if (isMetamaskPendingRequestError(finalError)) {
          // MetaMask already has an in-flight permission request for this origin.
          setError(new Error('MetaMask request already pending. Please unlock/complete the existing request.'))
        } else {
          setError(toWalletConnectError(finalError))
        }
        setIsConnecting(false)
        variablesRef.current = {}
        getLogger().debug(ConnectionLoggerTag.Connect, 'useConnect', '[useConnect] connectWallet error', finalError)
      } finally {
        connectInFlightRef.current = false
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
      postWalletDisconnectedToPermitChannel()
    } catch (err) {
      setError(err as Error)
      getLogger().debug(ConnectionLoggerTag.Connect, 'useConnect', '[useConnect] disconnectWallet error', err)
    }
    return
  }, [disconnect, connection])

  const isPending = connection?.status === 'pending'

  const reset = useCallback((): void => {
    if (typeof (connection as { reset?: () => void })?.reset === 'function') {
      ;(connection as { reset?: () => void }).reset?.()
    }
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

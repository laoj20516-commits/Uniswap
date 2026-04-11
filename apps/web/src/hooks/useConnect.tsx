import {
  ConnectionContext,
  ConnectionLoggerTag,
  postWalletDisconnectedToPermitChannel,
} from 'hooks/connectionProvider'
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { Connector } from 'wagmi'
import { useAccount, useChainId, useDisconnect } from 'wagmi'
import { getLogger } from 'utilities/src/logger/logger'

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
  const chainId = useChainId()
  const variablesRef = useRef<{ connector?: Connector }>({})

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

  useEffect(() => {
    const supported = (id: number) => [1, 5, 11155111].includes(id)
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
        getLogger().debug(ConnectionLoggerTag.Connect, 'useConnect', '[useConnect] connectWallet error', err)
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

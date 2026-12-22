import { useCallback, useMemo } from 'react'
import { useWagmiDisconnect } from 'hooks/wagmiHooks'
import { UseDisconnectReturnType } from 'wagmi'

export function useDisconnect(): UseDisconnectReturnType {
  const { connectors, disconnect, ...rest } = useWagmiDisconnect()
  const disconnectAll = useCallback(() => {
    connectors.forEach((connector) => {
      disconnect({ connector })
    })
  }, [connectors, disconnect])
  return useMemo(
    () => ({ ...rest, disconnect: disconnectAll, connectors }),
    [disconnectAll, connectors, rest],
  )
}

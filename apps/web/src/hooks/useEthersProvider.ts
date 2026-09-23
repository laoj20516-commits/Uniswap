import type { Web3Provider } from '@ethersproject/providers'
import { useAccount } from 'hooks/useAccount'
import { useMemo } from 'react'
import {
  viemClientToWeb3Provider,
  type ViemClientWithTransport,
} from 'uniswap/src/features/providers/viemClientToEthersProject'
import type { Client } from 'viem'
import { useClient, useConnectorClient } from 'wagmi'

const providerCache = new WeakMap<Client, Web3Provider>()

/** @see viemClientToWeb3Provider */
export function clientToProvider(
  client?: ViemClientWithTransport,
  chainId?: number,
): Web3Provider | undefined {
  return viemClientToWeb3Provider(client, { chainIdFallback: chainId, cache: providerCache })
}

/** Hook to convert a viem Client to an ethers.js Provider with a default disconnected Network fallback. */
export function useEthersProvider({ chainId }: { chainId?: number } = {}) {
  const account = useAccount()
  const { data: client } = useConnectorClient({ chainId })
  const disconnectedClient = useClient({ chainId })
  return useMemo(
    () =>
      clientToProvider(
        account.chainId !== chainId ? disconnectedClient : client ?? disconnectedClient,
        chainId,
      ),
    [account.chainId, chainId, client, disconnectedClient],
  )
}

/** Hook to convert a connected viem Client to an ethers.js Provider. */
export function useEthersWeb3Provider({ chainId }: { chainId?: number } = {}) {
  const { data: client } = useConnectorClient({ chainId })
  return useMemo(() => clientToProvider(client, chainId), [chainId, client])
}

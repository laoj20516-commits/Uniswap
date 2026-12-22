import type { JsonRpcSigner } from '@ethersproject/providers'
import type { GetConnectorClientReturnType } from '@wagmi/core'
import { useConnectorClient } from 'hooks/wagmiConnectorClientHook'
import { useMemo } from 'react'
import { viemClientToJsonRpcSigner } from 'uniswap/src/features/providers/viemClientToEthersProject'
import type { Config } from 'wagmi'

/** Connected connector client from app `wagmi` config (`LocalRegister` in `wagmiConfig.ts`). */
export type WagmiConnectorClient = GetConnectorClientReturnType<Config>

/** @see viemClientToJsonRpcSigner */
export function clientToSigner(client?: WagmiConnectorClient | null): JsonRpcSigner | undefined {
  return viemClientToJsonRpcSigner(client ?? undefined)
}

/** Hook to convert a connected wagmi connector client to an ethers.js Signer. */
export function useEthersSigner(): JsonRpcSigner | undefined {
  const { data: client } = useConnectorClient()
  return useMemo(() => clientToSigner(client), [client])
}

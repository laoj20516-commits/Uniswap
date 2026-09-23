/* eslint-disable local-rules/no-undefined-or */
import { useMemo } from 'react'
import { useWagmiAccount, useWagmiChainId } from 'hooks/wagmiHooks'
import { useSupportedChainIdWithConnector } from 'uniswap/src/features/chains/hooks/useSupportedChainId'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { UseAccountReturnType as UseAccountReturnTypeWagmi } from 'wagmi'

type ReplaceChainId<T> = T extends { chainId: number }
  ? Omit<T, 'chainId'> & { chainId: UniverseChainId | undefined }
  : T extends { chainId: number | undefined }
  ? Omit<T, 'chainId'> & { chainId: UniverseChainId | undefined }
  : T

/** App `useAccount()` return: wagmi account with `chainId` narrowed to `UniverseChainId | undefined`. */
export type UseAccountReturnType = ReplaceChainId<UseAccountReturnTypeWagmi>

export function useAccount(): UseAccountReturnType {
  const { chainId, ...rest } = useWagmiAccount()
  const fallbackChainId = useWagmiChainId()
  const supportedChainId = useSupportedChainIdWithConnector(
    chainId ?? fallbackChainId,
    rest.connector,
  )

  return useMemo(
    () => ({
      ...rest,
      chainId: supportedChainId,
    }),
    [rest, supportedChainId],
  )
}

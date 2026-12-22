/* eslint-disable import/no-unused-modules */
import { useAccount } from 'hooks/useAccount'
import useIsWindowVisible from 'hooks/useIsWindowVisible'
import { useAtomValue } from 'jotai'
import { multicallUpdaterSwapChainIdAtom } from 'lib/hooks/multicallUpdaterSwapChainIdAtom'
import { useCallback } from 'react'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useBlockNumber as useWagmiBlockNumber } from 'wagmi'

function blockBigIntToNumber(value: bigint | undefined): number | undefined {
  if (value === undefined) {
    return undefined
  }
  return Number(value)
}

function useMulticallTargetChainId(): UniverseChainId | undefined {
  const account = useAccount()
  const multicallUpdaterSwapChainId = useAtomValue(multicallUpdaterSwapChainIdAtom)
  return multicallUpdaterSwapChainId ?? account.chainId
}

/** Block number for the active multicall / account chain (swap context when set). Uses wagmi + viem watch. */
export default function useBlockNumber(): number | undefined {
  const multicallChainId = useMulticallTargetChainId()
  const windowVisible = useIsWindowVisible()
  const { data } = useWagmiBlockNumber({
    chainId: multicallChainId,
    watch: true,
    query: {
      enabled: Boolean(multicallChainId && windowVisible),
    },
  })
  return blockBigIntToNumber(data)
}

/** Ethereum mainnet block (chainId 1), independent of the active wallet chain. */
export function useMainnetBlockNumber(): number | undefined {
  const windowVisible = useIsWindowVisible()
  const { data } = useWagmiBlockNumber({
    chainId: UniverseChainId.Mainnet,
    watch: true,
    query: {
      enabled: windowVisible,
    },
  })
  return blockBigIntToNumber(data)
}

/**
 * Previously nudged the context block for tests / UX. Block height now comes only from wagmi;
 * kept as a stable no-op for any legacy callers.
 */
export function useFastForwardBlockNumber(): (block: number) => void {
  return useCallback((_block: number) => {
    // Intentionally empty — subscriptions own the canonical head.
  }, [])
}

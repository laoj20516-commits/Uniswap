import { atom } from 'jotai'
import type { UniverseChainId } from 'uniswap/src/features/chains/types'

type ChainSwitchErrorState =
  | { kind: 'idle' }
  | { kind: 'failed'; targetChainId: UniverseChainId; message?: string }

/** Inline navbar error when wallet_switchEthereumChain fails (complements toast popup). */
export const chainSwitchErrorAtom = atom<ChainSwitchErrorState>({ kind: 'idle' })

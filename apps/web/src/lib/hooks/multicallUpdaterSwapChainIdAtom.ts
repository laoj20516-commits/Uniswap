import { atom } from 'jotai'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/** MulticallUpdater is outside SwapAndLimitContext but swap multicalls should follow swap chain selection. */
export const multicallUpdaterSwapChainIdAtom = atom<UniverseChainId | undefined>(undefined)

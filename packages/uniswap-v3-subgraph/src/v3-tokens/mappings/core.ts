import { handleBurn as handleBurnV3 } from '../../v3/mappings/burn'
import { handleCollect as handleCollectV3 } from '../../v3/mappings/collect'
import { handleInitialize as handleInitializeLocal } from './initialize'
import { handleMint as handleMintV3 } from '../../v3/mappings/mint'
import { handleSwap as handleSwapV3 } from '../../v3/mappings/swap'

// Import event types from generated templates
import { Burn as BurnEvent, Collect as CollectEvent, Initialize, Mint as MintEvent, Swap as SwapEvent } from '../../../generated/templates/Pool/Pool'

// Forward function calls - AssemblyScript compiler requires direct exports
export function handleInitialize(event: Initialize): void {
  handleInitializeLocal(event)
}

export function handleBurn(event: BurnEvent): void {
  handleBurnV3(event)
}

export function handleCollect(event: CollectEvent): void {
  handleCollectV3(event)
}

export function handleMint(event: MintEvent): void {
  handleMintV3(event)
}

export function handleSwap(event: SwapEvent): void {
  handleSwapV3(event)
}

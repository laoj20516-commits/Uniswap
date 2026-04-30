export type DelegateImplementationAddress = string
export type DelegateImplementationAddressByChain = Record<string, DelegateImplementationAddress>

export interface DelegateImplementationState {
  // chainId -> delegateImplementationAddress mapping
  delegations: DelegateImplementationAddressByChain
  // The currently active chain ID
  activeChainId?: number
}

export type DelegationRootState = { delegation: DelegateImplementationState }

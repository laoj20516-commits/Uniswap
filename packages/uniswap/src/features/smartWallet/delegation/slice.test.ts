import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  delegationReducer,
  selectDelegateImplementationAddressForChain,
  setActiveChainId,
  updateDelegateImplementationState,
} from 'uniswap/src/features/smartWallet/delegation/slice'
import type {
  DelegateImplementationState,
  DelegationRootState,
} from 'uniswap/src/features/smartWallet/delegation/types'

function root(state: DelegateImplementationState): DelegationRootState {
  return { delegation: state }
}

describe('delegationReducer', () => {
  it('should record EIP-7702 delegate implementation address keyed by chain id string', () => {
    const impl = '0x0000000000000000000000000000000000000abc' as const
    const state = delegationReducer(
      undefined,
      updateDelegateImplementationState({ chainId: '42161', delegateImplementationAddress: impl }),
    )
    expect(state.delegations['42161']).toBe(impl)
    expect(
      selectDelegateImplementationAddressForChain(root(state), UniverseChainId.ArbitrumOne),
    ).toBe(impl)
  })

  it('should merge delegate implementations across chains', () => {
    let state = delegationReducer(
      undefined,
      updateDelegateImplementationState({
        chainId: '1',
        delegateImplementationAddress: '0x0000000000000000000000000000000000000001',
      }),
    )
    state = delegationReducer(
      state,
      updateDelegateImplementationState({
        chainId: '8453',
        delegateImplementationAddress: '0x0000000000000000000000000000000000000002',
      }),
    )
    expect(selectDelegateImplementationAddressForChain(root(state), UniverseChainId.Mainnet)).toBe(
      '0x0000000000000000000000000000000000000001',
    )
    expect(selectDelegateImplementationAddressForChain(root(state), UniverseChainId.Base)).toBe(
      '0x0000000000000000000000000000000000000002',
    )
  })

  it('should update activeChainId for swap / listener alignment', () => {
    let state = delegationReducer(
      undefined,
      setActiveChainId({ chainId: UniverseChainId.Optimism }),
    )
    expect(state.activeChainId).toBe(UniverseChainId.Optimism)
    state = delegationReducer(state, setActiveChainId({ chainId: undefined }))
    expect(state.activeChainId).toBeUndefined()
  })
})

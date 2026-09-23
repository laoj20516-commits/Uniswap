import type { PayloadAction } from '@reduxjs/toolkit'
import type {
  DelegateImplementationAddressByChain,
  DelegationRootState,
} from 'uniswap/src/features/smartWallet/delegation/types'
import type { Logger } from 'utilities/src/logger/logger'

type StateGetter = () => DelegationRootState

export function getHandleOnUpdateDelegateImplementationState(ctx: {
  getOriginalState: StateGetter
  getState: StateGetter
  onDelegationDetected: (input: {
    chainId: number
    delegateImplementationAddress: string
    isActiveChain: boolean
  }) => void
  onNewDelegateState: (input: { delegations: DelegateImplementationAddressByChain }) => void
  logger?: Logger
}): (input: {
  action: PayloadAction<{ chainId: string | number; delegateImplementationAddress: string }>
}) => void {
  const { getOriginalState, getState, logger } = ctx
  function handleOnUpdateDelegateImplementationState(input: {
    action: PayloadAction<{ chainId: string | number; delegateImplementationAddress: string }>
  }): void {
    const { action } = input
    logger?.debug(
      'effects.ts',
      'handleOnUpdateDelegateImplementationState',
      `Updating delegate implementation state for chain id ${action.payload.chainId}`,
    )
    const originalState = getOriginalState()
    const currentState = getState()
    // we compare the original state to the current state
    const delegateImplementationByChain = originalState.delegation.delegations
    const chainKey = String(action.payload.chainId)
    const isNewDelegateImplementationState =
      !delegateImplementationByChain[chainKey] ||
      delegateImplementationByChain[chainKey] !== action.payload.delegateImplementationAddress
    // we want the latest state (not the original state) for activeChainId
    const activeChainId = currentState.delegation.activeChainId?.toString()
    const isActiveChain = (chainId: string): boolean => activeChainId === chainId
    if (isNewDelegateImplementationState) {
      logger?.info(
        'effects.ts',
        'handleOnUpdateDelegateImplementationState',
        `New delegate implementation state detected for chain id ${JSON.stringify(action.payload)}`,
      )
      ctx.onNewDelegateState({
        delegations: currentState.delegation.delegations,
      })
      // track delegate implementation detected event
      logger?.info(
        'effects.ts',
        'handleOnUpdateDelegateImplementationState',
        `Tracking delegation detected event for chain id ${JSON.stringify(action.payload)}`,
      )
      ctx.onDelegationDetected({
        chainId: Number(action.payload.chainId),
        delegateImplementationAddress: action.payload.delegateImplementationAddress,
        isActiveChain: isActiveChain(chainKey),
      })
    }
  }
  return handleOnUpdateDelegateImplementationState
}

export function getHandleOnSetActiveChainId(ctx: {
  getState: StateGetter
  onDelegationDetected: (input: {
    chainId: number
    delegateImplementationAddress: string
    isActiveChain: boolean
  }) => void
  logger?: Logger
}): (input: { action: PayloadAction<{ chainId?: number }> }) => void {
  const { getState, logger } = ctx
  function handleOnSetActiveChainId(input: { action: PayloadAction<{ chainId?: number }> }): void {
    const { action } = input
    if (action.payload.chainId) {
      logger?.info(
        'effects.ts',
        'handleOnSetActiveChainId',
        `Setting active chain id to ${action.payload.chainId}`,
      )
      const chainId = action.payload.chainId.toString()
      const state = getState()
      const delegateImplementationAddress = state.delegation.delegations[chainId]

      if (delegateImplementationAddress) {
        logger?.info(
          'effects.ts',
          'handleOnSetActiveChainId',
          `Delegate implementation address found for chain id ${chainId}`,
        )
        ctx.onDelegationDetected({
          chainId: parseInt(chainId, 10),
          delegateImplementationAddress,
          isActiveChain: true,
        })
      }
    }
  }
  return handleOnSetActiveChainId
}

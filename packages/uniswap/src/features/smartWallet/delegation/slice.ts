import { createListenerMiddleware, createSlice, PayloadAction } from '@reduxjs/toolkit'
import {
  getHandleOnSetActiveChainId,
  getHandleOnUpdateDelegateImplementationState,
} from 'uniswap/src/features/smartWallet/delegation/effects'
import type {
  DelegateImplementationAddress,
  DelegateImplementationAddressByChain,
  DelegateImplementationState,
  DelegationRootState,
} from 'uniswap/src/features/smartWallet/delegation/types'
import { UniswapEventName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { setUserProperty, UniswapUserPropertyName } from 'uniswap/src/features/telemetry/user'
import { getDevLogger } from 'utilities/src/logger/logger'

const initialState: DelegateImplementationState = {
  delegations: {},
  activeChainId: undefined,
}

export const delegationSlice = createSlice({
  name: 'delegation',
  initialState,
  reducers: {
    /**
     * `payload.delegateImplementationAddress` is the EIP-7702 delegate **implementation** for this chain
     * (same as `createDelegationService`'s `onDelegationDetected` payload), not the user EOA.
     */
    updateDelegateImplementationState(
      state,
      {
        payload,
      }: PayloadAction<{ chainId: string | number; delegateImplementationAddress: string }>,
    ) {
      state.delegations = {
        ...state.delegations,
        [String(payload.chainId)]: payload.delegateImplementationAddress,
      }
    },
    setActiveChainId(state, { payload }: PayloadAction<{ chainId?: number }>) {
      state.activeChainId = payload.chainId
    },
    clearDelegateImplementationForChain(
      state,
      { payload }: PayloadAction<{ chainId: string | number }>,
    ) {
      delete state.delegations[String(payload.chainId)]
    },
    resetDelegationState(state) {
      state.delegations = {}
      state.activeChainId = undefined
    },
  },
})

export const {
  updateDelegateImplementationState,
  setActiveChainId,
  clearDelegateImplementationForChain,
  resetDelegationState,
} = delegationSlice.actions

/** EIP-7702 delegate implementation address for the chain, keyed by chain id string. */
export function selectDelegateImplementationAddressForChain(
  state: DelegationRootState,
  chainId: number,
): DelegateImplementationAddress | undefined {
  return state.delegation.delegations[String(chainId)]
}
export const delegationReducer = delegationSlice.reducer

// Create a listener middleware for delegation events
export const delegationListenerMiddleware = createListenerMiddleware<DelegationRootState>()

// Track changes to delegate implementation state and update the user property
delegationListenerMiddleware.startListening({
  actionCreator: updateDelegateImplementationState,
  effect: (action, { getOriginalState, getState }) => {
    getHandleOnUpdateDelegateImplementationState({
      getOriginalState,
      getState,
      onDelegationDetected: handleDelegationDetected,
      onNewDelegateState: handleNewDelegateState,
      logger: getDevLogger(),
    })({ action })
  },
})

// Listen for active chain changes to check for delegate implementations on that chain
delegationListenerMiddleware.startListening({
  actionCreator: setActiveChainId,
  effect: (action, { getState }) => {
    getHandleOnSetActiveChainId({
      getState,
      onDelegationDetected: handleDelegationDetected,
      logger: getDevLogger(),
    })({ action })
  },
})

function handleNewDelegateState(input: {
  delegations: DelegateImplementationAddressByChain
}): void {
  getDevLogger().info(
    'slice.ts',
    'handleNewDelegateState',
    `Updating user property for delegate implementation chains: ${JSON.stringify(
      Object.keys(input.delegations),
    )}`,
  )

  setUserProperty(UniswapUserPropertyName.IsDelegatedEOA, Object.keys(input.delegations))
}

function handleDelegationDetected(input: {
  chainId: number
  delegateImplementationAddress: string
  isActiveChain: boolean
}): void {
  getDevLogger().info(
    'slice.ts',
    'handleDelegationDetected',
    `Sending analytics event for delegation detected: ${JSON.stringify(input)}`,
  )

  // NOTE: `delegationAddress` is telemetry schema field name (external contract).
  // Keep key stable unless analytics contract migration is coordinated.
  sendAnalyticsEvent(UniswapEventName.DelegationDetected, {
    chainId: input.chainId,
    delegationAddress: input.delegateImplementationAddress,
    isActiveChain: input.isActiveChain,
  })
}

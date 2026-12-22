import { DEFAULT_POSITION_STATE, type PositionState } from 'pages/Pool/Positions/create/types'

function addressesEqual(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase()
}

/** Chain switch: drop hook, approval, fee, and registry entry. */
export function clearHookLifecycle(state: PositionState): PositionState {
  if (!state.hook && !state.userApprovedHook) {
    return state
  }
  return {
    ...state,
    hook: undefined,
    userApprovedHook: undefined,
    fee: DEFAULT_POSITION_STATE.fee,
  }
}

/** Selecting a hook (registry or raw address) clears fee when the address changes; does not approve. */
export function applySelectedHookAddress(
  state: PositionState,
  address: string,
): PositionState {
  const sameHook = addressesEqual(state.hook, address)
  return {
    ...state,
    hook: address,
    fee: sameHook ? state.fee : DEFAULT_POSITION_STATE.fee,
  }
}

export function shouldClearHookOnTokenChainChange(
  previousChainId: number | undefined,
  nextChainId: number | undefined,
): boolean {
  return (
    previousChainId !== undefined && nextChainId !== undefined && previousChainId !== nextChainId
  )
}

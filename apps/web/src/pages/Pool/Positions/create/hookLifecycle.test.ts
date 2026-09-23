import { ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { FeeAmount, TICK_SPACINGS } from '@laotl5342/v3-sdk'
import {
  applySelectedHookAddress,
  clearHookLifecycle,
  shouldClearHookOnTokenChainChange,
} from 'pages/Pool/Positions/create/hookLifecycle'
import { DEFAULT_POSITION_STATE, type PositionState } from 'pages/Pool/Positions/create/types'

const HOOK_A = '0x1111111111111111111111111111111111111111'
const HOOK_B = '0x2222222222222222222222222222222222222222'

function baseState(overrides: Partial<PositionState> = {}): PositionState {
  return {
    ...DEFAULT_POSITION_STATE,
    protocolVersion: ProtocolVersion.V4,
    fee: { feeAmount: FeeAmount.LOW, tickSpacing: TICK_SPACINGS[FeeAmount.LOW] },
    ...overrides,
  }
}

describe('shouldClearHookOnTokenChainChange', () => {
  it('should clear when the token chain changes', () => {
    expect(shouldClearHookOnTokenChainChange(1, 8453)).toBe(true)
  })

  it('should keep the hook when the chain is unchanged', () => {
    expect(shouldClearHookOnTokenChainChange(1, 1)).toBe(false)
  })

  it('should not clear while a chain id is still settling', () => {
    expect(shouldClearHookOnTokenChainChange(undefined, 1)).toBe(false)
    expect(shouldClearHookOnTokenChainChange(1, undefined)).toBe(false)
  })
})

describe('clearHookLifecycle', () => {
  it('should clear hook, approval, and fee', () => {
    const next = clearHookLifecycle(
      baseState({ hook: HOOK_A, userApprovedHook: HOOK_A }),
    )
    expect(next.hook).toBeUndefined()
    expect(next.userApprovedHook).toBeUndefined()
    expect(next.fee).toEqual(DEFAULT_POSITION_STATE.fee)
  })

  it('should return the same state when no hook is set', () => {
    const state = baseState()
    expect(clearHookLifecycle(state)).toBe(state)
  })
})

describe('applySelectedHookAddress', () => {
  it('should set the hook without approving and reset fee when the address changes', () => {
    const next = applySelectedHookAddress(
      baseState({ hook: HOOK_A, userApprovedHook: HOOK_A }),
      HOOK_B,
    )
    expect(next.hook).toBe(HOOK_B)
    expect(next.userApprovedHook).toBe(HOOK_A)
    expect(next.fee).toEqual(DEFAULT_POSITION_STATE.fee)
  })

  it('should keep fee when selecting the same hook address', () => {
    const state = baseState({ hook: HOOK_A })
    const next = applySelectedHookAddress(state, HOOK_A.toUpperCase())
    expect(next.fee).toEqual(state.fee)
    expect(next.userApprovedHook).toBeUndefined()
  })
})

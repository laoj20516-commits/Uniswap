import { concat, decodeFunctionData, getAddress, parseAbi, type Address, type Hex } from 'viem'
import { describe, expect, it } from 'vitest'
import type { CanonicalCall } from '../src/level3/accountAdapter.js'
import { encodeAmbireExecuteBySender } from '../src/level3/eoa7702/ambireAccount7702.js'
import {
  assertEoa7702Plan,
  compareEoa7702CallData,
  createEoa7702Plan,
  type Eoa7702Plan,
  type Eoa7702Terms,
} from '../src/level3/eoa7702/eoa7702Plan.js'
import { OWNER, PERMIT2, SPENDER, TOKEN, eoa7702Terms as terms, pin } from './eoa7702Fixtures.js'

const activateAbi = parseAbi(['function activateByOwner(bytes32 expectedPolicyHash)'])
const approveAbi = parseAbi(['function approve(address spender,uint256 amount) returns (bool)'])

describe('createEoa7702Plan', () => {
  it('builds the three-call batch wrapped in executeBySender with the EOA as Policy owner', () => {
    const plan = createEoa7702Plan(terms())
    expect(plan.calls).toHaveLength(3)
    expect(plan.callData).toBe(encodeAmbireExecuteBySender(plan.calls))
    expect(plan.callData.slice(0, 10)).toBe('0xabc5345e')
    expect(plan.policy.owner).toBe(OWNER)
    const activation = plan.calls[2]
    if (activation === undefined) throw new Error('missing activation')
    expect(activation.to).toBe(SPENDER)
    expect(decodeFunctionData({ abi: activateAbi, data: activation.data }).args[0]).toBe(plan.policyHash)
    expect(plan.calls.every((call) => call.value === 0n)).toBe(true)
  })

  it('prepends approve(Permit2, 0) when the EOA already has an allowance', () => {
    const plan = createEoa7702Plan(terms({ currentErc20Allowance: 7n }))
    expect(plan.calls).toHaveLength(4)
    const reset = plan.calls[0]
    if (reset === undefined) throw new Error('missing reset')
    expect(reset.to).toBe(TOKEN)
    expect(decodeFunctionData({ abi: approveAbi, data: reset.data }).args).toEqual([PERMIT2, 0n])
  })

  it.each<[string, Partial<Eoa7702Terms> | ((t: Eoa7702Terms) => Eoa7702Terms), string]>([
    ['a Policy owned by another address', (t) => ({ ...t, policy: { ...t.policy, owner: SPENDER } }), 'OWNER_MISMATCH'],
    ['an EntryPoint other than v0.7', (t) => ({ ...t, binding: { ...t.binding, entryPoint: SPENDER } }), 'ENTRYPOINT_MISMATCH'],
    ['an approval other than the lifetime budget', { approvedAmount: 4_000_000n }, 'INVALID_BOUNDS'],
    ['a Permit2 expiration after the Policy', { permit2Expiration: 1_802_592_001n }, 'INVALID_EXPIRATION'],
    ['a Permit2 expiration inside the active window', { permit2Expiration: 1_800_000_900n + 3_600n }, 'INVALID_EXPIRATION'],
    ['an unpinned delegate code hash', (t) => ({ ...t, binding: { ...t.binding, delegateCodeHash: `0x${'00'.repeat(32)}` } }), 'MISSING_CODE_PIN'],
    ['the spender equal to the owner', { spender: OWNER }, 'ROLE_COLLISION'],
    ['a binding for another chain', (t) => ({ ...t, binding: { ...t.binding, chainId: 1 } }), 'CHAIN_MISMATCH'],
  ])('refuses %s', (_name, change, code) => {
    const base = terms()
    const input = typeof change === 'function' ? change(base) : { ...base, ...change }
    expect(() => createEoa7702Plan(input)).toThrow(code)
  })

  it('binds the delegate implementation and its code hash into the plan hash', () => {
    const plan = createEoa7702Plan(terms())
    const otherImplementation = createEoa7702Plan(
      terms({ binding: { ...terms().binding, delegateImplementation: getAddress('0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B') } }),
    )
    const otherCode = createEoa7702Plan(terms({ binding: { ...terms().binding, delegateCodeHash: pin('other') } }))
    expect(new Set([plan.planHash, otherImplementation.planHash, otherCode.planHash]).size).toBe(3)
  })
})

describe('assertEoa7702Plan', () => {
  it('accepts an unmodified plan', () => {
    expect(() => assertEoa7702Plan(createEoa7702Plan(terms()))).not.toThrow()
  })

  it.each<[string, (plan: Eoa7702Plan) => Eoa7702Plan]>([
    ['stored calls', (p) => ({ ...p, calls: [...p.calls].reverse() })],
    ['stored callData', (p) => ({ ...p, callData: concat([p.callData, '0x00']) })],
    ['the plan hash', (p) => ({ ...p, planHash: pin('forged') })],
    ['the Policy treasury', (p) => ({ ...p, policy: { ...p.policy, treasury: SPENDER } })],
  ])('detects tampered %s', (_name, tamper) => {
    expect(() => assertEoa7702Plan(tamper(createEoa7702Plan(terms())))).toThrow()
  })
})

describe('compareEoa7702CallData', () => {
  const plan = createEoa7702Plan(terms())
  const withCalls = (calls: readonly CanonicalCall[]): Hex => encodeAmbireExecuteBySender(calls)
  const at = (index: number): CanonicalCall => {
    const call = plan.calls[index]
    if (call === undefined) throw new Error('fixture')
    return call
  }

  it('accepts the plan callData', () => {
    expect(compareEoa7702CallData(plan, plan.callData)).toBeNull()
  })

  it.each<[string, Hex, { code: string; index?: number }]>([
    ['reordered calls', withCalls([at(1), at(0), at(2)]), { code: 'CALL_TARGET', index: 0 }],
    ['a call that sends ETH', withCalls([at(0), { ...at(1), value: 1n }, at(2)]), { code: 'ETH_VALUE', index: 1 }],
    ['a call to the zero address (skipped by Ambire)', withCalls([at(0), at(1), { ...at(2), to: '0x0000000000000000000000000000000000000000' as Address }]), { code: 'CALL_TO_ZERO', index: 2 }],
    ['an extra call', withCalls([...plan.calls, at(0)]), { code: 'CALL_COUNT' }],
    ['changed arguments', withCalls([{ ...at(0), data: at(0).data.replace(/.$/, '2') as Hex }, at(1), at(2)]), { code: 'CALL_DATA', index: 0 }],
    ['trailing bytes', concat([plan.callData, '0x00']), { code: 'CALLDATA_NOT_EXECUTE_BY_SENDER' }],
    ['another account call', `0x34fcd5be${plan.callData.slice(10)}`, { code: 'CALLDATA_NOT_EXECUTE_BY_SENDER' }],
  ])('refuses %s', (_name, callData, expected) => {
    expect(compareEoa7702CallData(plan, callData)).toEqual(expected)
  })
})
